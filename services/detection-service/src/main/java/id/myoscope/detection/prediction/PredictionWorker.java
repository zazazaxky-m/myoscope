package id.myoscope.detection.prediction;

import id.myoscope.detection.config.MyoscopeProperties;
import id.myoscope.detection.store.DetectionStore;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Background worker: picks due jobs (uploads made while ml-service was down, retries) with
 * {@code FOR UPDATE SKIP LOCKED}, so several replicas can run it safely.
 */
@Component
public class PredictionWorker {

    private static final Logger log = LoggerFactory.getLogger(PredictionWorker.class);

    private final DetectionStore store;
    private final PredictionRunner runner;
    private final MyoscopeProperties.Worker config;

    public PredictionWorker(DetectionStore store, PredictionRunner runner, MyoscopeProperties properties) {
        this.store = store;
        this.runner = runner;
        this.config = properties.worker();
    }

    @Scheduled(fixedDelayString = "${myoscope.worker.poll-interval}", initialDelayString = "${myoscope.worker.poll-interval}")
    public void tick() {
        if (!config.enabled()) {
            return;
        }
        try {
            int requeued = store.requeueStale(config.staleAfter());
            if (requeued > 0) {
                log.atWarn().addKeyValue("count", requeued).log("prediction_jobs_requeued");
            }
            List<UUID> jobs = store.claimDue(config.batchSize());
            for (UUID job : jobs) {
                runner.run(job);
            }
        } catch (RuntimeException e) {
            log.error("prediction_worker_error", e);
        }
    }
}
