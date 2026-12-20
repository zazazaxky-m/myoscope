package id.myoscope.detection.service;

import id.myoscope.detection.api.Dtos.AudioOut;
import id.myoscope.detection.api.Dtos.DetectionOut;
import id.myoscope.detection.api.Dtos.JobOut;
import id.myoscope.detection.api.Dtos.LatestOut;
import id.myoscope.detection.api.Dtos.NoteOut;
import id.myoscope.detection.api.Dtos.PageOut;
import id.myoscope.detection.api.Dtos.PatchRequest;
import id.myoscope.detection.api.Dtos.PredictionOut;
import id.myoscope.detection.api.Dtos.StatsOut;
import id.myoscope.detection.api.Dtos.VerificationOut;
import id.myoscope.detection.audio.AudioProbe;
import id.myoscope.detection.audit.AuditService;
import id.myoscope.detection.auth.AuthDirectoryClient;
import id.myoscope.detection.config.MyoscopeProperties;
import id.myoscope.detection.prediction.PredictionRunner;
import id.myoscope.detection.security.AccessPolicy;
import id.myoscope.detection.security.Principal;
import id.myoscope.detection.storage.AudioStorage;
import id.myoscope.detection.store.DetectionStore;
import id.myoscope.detection.store.Rows;
import id.myoscope.detection.web.ApiException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;

@Service
public class DetectionService {

    private static final Set<String> SITES = Set.of("aortic", "pulmonic", "tricuspid", "mitral", "other");

    private final DetectionStore store;
    private final AudioProbe probe;
    private final AudioStorage storage;
    private final PredictionRunner runner;
    private final AuthDirectoryClient authDirectory;
    private final AccessPolicy policy;
    private final AuditService audit;
    private final TransactionTemplate tx;
    private final MyoscopeProperties.Worker worker;

    public DetectionService(DetectionStore store, AudioProbe probe, AudioStorage storage, PredictionRunner runner,
                            AuthDirectoryClient authDirectory, AccessPolicy policy, AuditService audit,
                            TransactionTemplate tx, MyoscopeProperties properties) {
        this.store = store;
        this.probe = probe;
        this.storage = storage;
        this.runner = runner;
        this.authDirectory = authDirectory;
        this.policy = policy;
        this.audit = audit;
        this.tx = tx;
        this.worker = properties.worker();
    }

    // ------------------------------------------------------------------ upload

    /**
     * Validates and stores the recording, records it as pending and queues a prediction, then tries
     * the prediction right away. If ml-service is down the detection stays pending and the worker
     * retries; the upload itself still succeeds.
     */
    public DetectionOut upload(Principal p, byte[] audio, UUID requestedPatientId, String site) {
        UUID patientId = resolvePatient(p, requestedPatientId);
        if (site != null && !SITES.contains(site)) {
            throw ApiException.validation("auscultation_site", "must be one of " + SITES);
        }
        AudioProbe.AudioInfo info = probe.probe(audio);

        UUID id = UUID.randomUUID();
        String key = "recordings/" + id;
        putObject(key, audio, info.contentType());

        UUID jobId = UUID.randomUUID();
        Rows.Detection row = new Rows.Detection(id, patientId, p.id(), p.role(), "pending", null, key,
                info.contentType(), audio.length, sha256(audio), round3(info.durationSec()), info.sampleRate(),
                info.channels(), info.container(), info.codec(), site, null, "unverified", null, null, null, null,
                null, null);
        tx.executeWithoutResult(s -> {
            store.insertDetection(row);
            store.insertJob(jobId, id, "upload", null, worker.maxAttempts());
            audit.record(p, "detection.created", id, patientId,
                    Map.of("duration_sec", round3(info.durationSec()), "size_bytes", audio.length,
                            "container", info.container()));
        });
        if (store.claim(jobId)) {
            runner.run(jobId);
        }
        return view(store.findDetection(id).orElseThrow(), false, true);
    }

    private UUID resolvePatient(Principal p, UUID requested) {
        if (p.isPatient()) {
            if (requested != null && !requested.equals(p.id())) {
                throw ApiException.forbidden("Patients can only upload their own recordings.");
            }
            return p.id();
        }
        if (p.isDoctor()) {
            if (requested == null) {
                throw ApiException.validation("patient_id", "is required when a doctor uploads");
            }
            boolean exists;
            try {
                exists = authDirectory.patientExists(requested, p.bearerToken());
            } catch (AuthDirectoryClient.Unavailable e) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "auth_unavailable",
                        "Could not check the patient right now. Try again.");
            }
            if (!exists) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "patient_not_found",
                        "No patient with this id.", List.of(new ApiException.FieldError("patient_id", "not found")));
            }
            return requested;
        }
        throw ApiException.forbidden("This role cannot upload recordings.");
    }

    private void putObject(String key, byte[] audio, String contentType) {
        try {
            try {
                storage.put(key, audio, contentType);
            } catch (NoSuchBucketException e) {
                storage.ensureBucket();
                storage.put(key, audio, contentType);
            }
        } catch (SdkException e) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable",
                    "The recording could not be stored right now. Try again.");
        }
    }

    // ------------------------------------------------------------------ read

    public PageOut<DetectionOut> list(Principal p, UUID patientId, String verificationStatus, String status,
                                      String label, java.time.OffsetDateTime from, java.time.OffsetDateTime to,
                                      int limit, int offset) {
        UUID scope = policy.listScope(p, patientId);
        DetectionStore.Page page = store.list(
                new DetectionStore.Filter(scope, verificationStatus, status, label, from, to), limit, offset);
        List<DetectionOut> items = views(page.items());
        Map<String, Object> filters = new LinkedHashMap<>();
        filters.put("patient_id", scope == null ? null : scope.toString());
        filters.put("verification_status", verificationStatus);
        filters.put("status", status);
        filters.put("label", label);
        filters.put("returned", items.size());
        audit.record(p, "detection.listed", null, scope, filters);
        return new PageOut<>(items, page.total(), limit, offset);
    }

    public DetectionOut get(Principal p, UUID id) {
        Rows.Detection d = policy.requireView(p, store.findDetection(id).orElse(null));
        audit.record(p, "detection.viewed", d.id(), d.patientId(), Map.of("audio_url_issued", true));
        return view(d, true, true);
    }

    public List<PredictionOut> predictions(Principal p, UUID id) {
        Rows.Detection d = policy.requireView(p, store.findDetection(id).orElse(null));
        audit.record(p, "detection.predictions_viewed", d.id(), d.patientId(), Map.of());
        return store.predictionsOf(d.id()).stream().map(pr -> prediction(pr, true)).toList();
    }

    public List<VerificationOut> verifications(Principal p, UUID id) {
        Rows.Detection d = policy.requireView(p, store.findDetection(id).orElse(null));
        if (!policy.canSeeVerificationHistory(p)) {
            throw ApiException.forbidden("Only doctors and admins can see the verification history.");
        }
        audit.record(p, "detection.verifications_viewed", d.id(), d.patientId(), Map.of());
        return store.verificationsOf(d.id()).stream()
                .map(v -> new VerificationOut("verified", v.id(), v.doctorId(), v.createdAt(), v.doctorLabel(),
                        v.predictionId()))
                .toList();
    }

    public StatsOut stats(Principal p, UUID patientId) {
        UUID scope = policy.listScope(p, patientId);
        DetectionStore.Stats s = store.stats(scope);
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("patient_id", scope == null ? null : scope.toString());
        audit.record(p, "detection.stats_viewed", null, scope, meta);
        LatestOut latest = null;
        if (s.latest() != null) {
            String label = s.latest().latestPredictionId() == null ? null
                    : store.findPrediction(s.latest().latestPredictionId()).map(Rows.Prediction::label).orElse(null);
            latest = new LatestOut(s.latest().id(), s.latest().status(), label, s.latest().createdAt());
        }
        return new StatsOut(s.total(), s.byLabel(), s.byLabel().getOrDefault("normal", 0L),
                s.byLabel().getOrDefault("abnormal", 0L), s.verified(), s.unverified(), s.pending(), s.failed(), latest);
    }

    // ------------------------------------------------------------------ doctor actions

    public DetectionOut review(Principal p, UUID id, PatchRequest req) {
        policy.requireDoctor(p);
        if (req.verificationStatus() == null && req.doctorLabel() == null && req.doctorNote() == null) {
            throw ApiException.validation("body", "nothing to change");
        }
        if (req.doctorLabel() != null && !"verified".equals(req.verificationStatus())) {
            throw ApiException.validation("doctor_label", "can only be sent with verification_status=verified");
        }
        tx.executeWithoutResult(s -> {
            Rows.Detection d = policy.requireView(p, store.findDetection(id).orElse(null));
            if ("verified".equals(req.verificationStatus())) {
                if (d.latestPredictionId() == null) {
                    throw new ApiException(HttpStatus.CONFLICT, "no_prediction",
                            "There is no AI result to verify yet.");
                }
                if (req.doctorLabel() != null && !store.labelExists(req.doctorLabel())) {
                    throw ApiException.validation("doctor_label", "unknown label code");
                }
                UUID verificationId = UUID.randomUUID();
                store.insertVerification(new Rows.Verification(verificationId, d.id(), d.latestPredictionId(), p.id(),
                        req.doctorLabel(), null));
                store.setVerification(d.id(), "verified", verificationId);
                Map<String, Object> meta = new LinkedHashMap<>();
                meta.put("prediction_id", d.latestPredictionId().toString());
                meta.put("doctor_label", req.doctorLabel());
                audit.record(p, "detection.verified", d.id(), d.patientId(), meta);
            } else if ("unverified".equals(req.verificationStatus())) {
                store.setVerification(d.id(), "unverified", null);
                audit.record(p, "detection.unverified", d.id(), d.patientId(), Map.of());
            }
            if (req.doctorNote() != null) {
                String note = req.doctorNote().isBlank() ? null : req.doctorNote().strip();
                store.setNote(d.id(), note, p.id());
                // The note text itself is never written to the audit log.
                audit.record(p, "detection.note_updated", d.id(), d.patientId(),
                        Map.of("cleared", note == null, "length", note == null ? 0 : note.length()));
            }
        });
        return view(store.findDetection(id).orElseThrow(), false, true);
    }

    public DetectionOut repredict(Principal p, UUID id) {
        policy.requireDoctor(p);
        UUID jobId = UUID.randomUUID();
        Rows.Detection d = tx.execute(s -> {
            Rows.Detection found = policy.requireView(p, store.findDetection(id).orElse(null));
            if (store.hasActiveJob(found.id())) {
                throw new ApiException(HttpStatus.CONFLICT, "prediction_in_progress",
                        "A prediction for this recording is already queued or running.");
            }
            try {
                store.insertJob(jobId, found.id(), "repredict", p.id(), worker.maxAttempts());
            } catch (DuplicateKeyException e) {
                throw new ApiException(HttpStatus.CONFLICT, "prediction_in_progress",
                        "A prediction for this recording is already queued or running.");
            }
            audit.record(p, "detection.repredict_requested", found.id(), found.patientId(),
                    Map.of("job_id", jobId.toString()));
            return found;
        });
        if (store.claim(jobId)) {
            runner.run(jobId);
        }
        return view(store.findDetection(Objects.requireNonNull(d).id()).orElseThrow(), false, true);
    }

    public void delete(Principal p, UUID id) {
        tx.executeWithoutResult(s -> {
            Rows.Detection d = policy.requireView(p, store.findDetection(id).orElse(null));
            policy.requireCanDelete(p, d);
            store.softDelete(d.id(), p.id());
            audit.record(p, "detection.deleted", d.id(), d.patientId(), Map.of("soft", true));
        });
    }

    // ------------------------------------------------------------------ mapping

    private List<DetectionOut> views(List<Rows.Detection> rows) {
        List<UUID> predictionIds = rows.stream().map(Rows.Detection::latestPredictionId).filter(Objects::nonNull).toList();
        List<UUID> verificationIds = rows.stream().map(Rows.Detection::currentVerificationId).filter(Objects::nonNull)
                .toList();
        Map<UUID, Rows.Prediction> predictions = store.predictionsByIds(predictionIds);
        Map<UUID, Rows.Verification> verifications = store.verificationsByIds(verificationIds);
        Map<UUID, Rows.Job> jobs = store.latestJobs(rows.stream().map(Rows.Detection::id).toList());
        List<DetectionOut> out = new ArrayList<>(rows.size());
        for (Rows.Detection d : rows) {
            out.add(assemble(d, predictions.get(d.latestPredictionId()), verifications.get(d.currentVerificationId()),
                    jobs.get(d.id()), false, false));
        }
        return out;
    }

    private DetectionOut view(Rows.Detection d, boolean withAudioUrl, boolean withWindows) {
        Rows.Prediction pr = d.latestPredictionId() == null ? null : store.findPrediction(d.latestPredictionId()).orElse(null);
        Rows.Verification v = d.currentVerificationId() == null ? null
                : store.findVerification(d.currentVerificationId()).orElse(null);
        Rows.Job job = store.latestJob(d.id()).orElse(null);
        DetectionOut out = assemble(d, pr, v, job, withWindows, withAudioUrl);
        return out;
    }

    private DetectionOut assemble(Rows.Detection d, Rows.Prediction pr, Rows.Verification v, Rows.Job job,
                                  boolean withWindows, boolean withAudioUrl) {
        String url = null;
        java.time.OffsetDateTime expires = null;
        if (withAudioUrl) {
            AudioStorage.PresignedUrl presigned = storage.presignGet(d.audioObjectKey());
            url = presigned.url().toString();
            expires = presigned.expiresAt().atOffset(java.time.ZoneOffset.UTC);
        }
        return new DetectionOut(
                d.id(), d.patientId(), d.uploadedBy(), d.uploadedByRole(), d.status(), d.failureCode(),
                d.auscultationSite(),
                new AudioOut(d.audioDurationSec(), d.audioSampleRateHz(), d.audioChannels(), d.audioSizeBytes(),
                        d.audioContentType(), d.audioContainer(), d.audioCodec(), d.audioSha256()),
                pr == null ? null : prediction(pr, withWindows),
                v == null ? new VerificationOut(d.verificationStatus(), null, null, null, null, null)
                        : new VerificationOut(d.verificationStatus(), v.id(), v.doctorId(), v.createdAt(),
                                v.doctorLabel(), v.predictionId()),
                d.doctorNote() == null ? null : new NoteOut(d.doctorNote(), d.noteUpdatedBy(), d.noteUpdatedAt()),
                job == null ? null : new JobOut(job.status(), job.trigger(), job.attempts(), job.maxAttempts(),
                        "queued".equals(job.status()) ? job.nextAttemptAt() : null, job.lastErrorCode()),
                url, expires, d.createdAt(), d.updatedAt());
    }

    private static PredictionOut prediction(Rows.Prediction p, boolean withWindows) {
        return new PredictionOut(p.id(), p.label(), p.probabilities(), withWindows ? p.windows() : null,
                p.modelName(), p.modelVersion(), p.modelRevision(), p.trigger(), p.requestedBy(), p.inferenceMs(),
                p.createdAt());
    }

    private static String sha256(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static double round3(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }
}
