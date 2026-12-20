package id.myoscope.detection.prediction;

import id.myoscope.detection.audit.AuditService;
import id.myoscope.detection.config.MyoscopeProperties;
import id.myoscope.detection.ml.MlClient;
import id.myoscope.detection.storage.AudioStorage;
import id.myoscope.detection.store.DetectionStore;
import id.myoscope.detection.store.Rows;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import software.amazon.awssdk.core.exception.SdkException;

/**
 * Runs one claimed prediction job: load the audio, call ml-service, store the result. No database
 * transaction is held while ml-service works. Temporary failures are rescheduled with exponential
 * backoff; audio that ml-service rejects fails the job for good.
 */
@Component
public class PredictionRunner {

    private static final Logger log = LoggerFactory.getLogger(PredictionRunner.class);

    private final DetectionStore store;
    private final AudioStorage storage;
    private final MlClient ml;
    private final AuditService audit;
    private final TransactionTemplate tx;
    private final MyoscopeProperties.Worker config;

    public PredictionRunner(DetectionStore store, AudioStorage storage, MlClient ml, AuditService audit,
                            TransactionTemplate tx, MyoscopeProperties properties) {
        this.store = store;
        this.storage = storage;
        this.ml = ml;
        this.audit = audit;
        this.tx = tx;
        this.config = properties.worker();
    }

    public enum Outcome { SUCCEEDED, RESCHEDULED, FAILED }

    /** Runs a job that the caller has already claimed (status 'running'). */
    public Outcome run(UUID jobId) {
        Rows.Job job = store.findJob(jobId).orElseThrow();
        Optional<Rows.Detection> found = store.findDetection(job.detectionId());
        if (found.isEmpty()) {
            store.jobFailed(jobId, "detection_deleted");
            return Outcome.FAILED;
        }
        Rows.Detection detection = found.get();
        MlClient.MlPrediction result;
        try {
            byte[] audio = storage.get(detection.audioObjectKey());
            result = ml.predict(audio);
        } catch (MlClient.Transient e) {
            return retryLater(job, detection, e.code());
        } catch (SdkException e) {
            return retryLater(job, detection, "storage_error");
        } catch (MlClient.Rejected e) {
            tx.executeWithoutResult(s -> {
                store.jobFailed(jobId, e.code());
                store.markFailedIfNoPrediction(detection.id(), e.code());
                audit.record(null, "detection.prediction_failed", detection.id(), detection.patientId(),
                        Map.of("job_id", jobId.toString(), "code", e.code()));
            });
            log.atInfo().addKeyValue("detection_id", detection.id()).addKeyValue("code", e.code())
                    .log("prediction_rejected");
            return Outcome.FAILED;
        }

        String trigger = "repredict".equals(job.trigger()) ? "repredict" : job.attempts() > 1 ? "retry" : "upload";
        Rows.Prediction prediction = new Rows.Prediction(UUID.randomUUID(), detection.id(), result.label(),
                result.probabilities(), result.windows(), result.modelName(), result.modelVersion(),
                result.modelRevision(), trigger, job.requestedBy(),
                result.inferenceMs() == null ? 0 : result.inferenceMs(), null);
        tx.executeWithoutResult(s -> {
            store.ensureLabels(result.probabilities().keySet());
            store.insertPrediction(prediction);
            store.markCompleted(detection.id(), prediction.id());
            store.jobSucceeded(jobId);
            audit.record(null, "detection.prediction_completed", detection.id(), detection.patientId(),
                    Map.of("job_id", jobId.toString(), "prediction_id", prediction.id().toString(),
                            "trigger", trigger, "model", result.modelName() + "@" + result.modelVersion()));
        });
        log.atInfo().addKeyValue("detection_id", detection.id()).addKeyValue("label", result.label())
                .addKeyValue("trigger", trigger).log("prediction_stored");
        return Outcome.SUCCEEDED;
    }

    private Outcome retryLater(Rows.Job job, Rows.Detection detection, String code) {
        if (job.attempts() >= job.maxAttempts()) {
            tx.executeWithoutResult(s -> {
                store.jobFailed(job.id(), code);
                store.markFailedIfNoPrediction(detection.id(), "max_attempts_exceeded");
                audit.record(null, "detection.prediction_failed", detection.id(), detection.patientId(),
                        Map.of("job_id", job.id().toString(), "code", code, "attempts", job.attempts()));
            });
            return Outcome.FAILED;
        }
        Duration delay = backoff(job.attempts(), config.baseBackoff(), config.maxBackoff());
        store.jobRescheduled(job.id(), OffsetDateTime.now(ZoneOffset.UTC).plus(delay), code);
        log.atInfo().addKeyValue("detection_id", detection.id()).addKeyValue("code", code)
                .addKeyValue("attempt", job.attempts()).addKeyValue("retry_in_s", delay.toSeconds())
                .log("prediction_rescheduled");
        return Outcome.RESCHEDULED;
    }

    /** base * 2^(attempt-1), capped at max. */
    public static Duration backoff(int attempt, Duration base, Duration max) {
        int exponent = Math.max(0, Math.min(attempt - 1, 20));
        Duration d = base.multipliedBy(1L << exponent);
        return d.compareTo(max) > 0 ? max : d;
    }
}
