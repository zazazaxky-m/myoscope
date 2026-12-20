package id.myoscope.detection.store;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** SQL access to detection_db. All statements are parameterised; dynamic parts are fixed fragments. */
@Repository
public class DetectionStore {

    private static final TypeReference<Map<String, Double>> PROBS = new TypeReference<>() {};
    private static final TypeReference<List<Map<String, Object>>> WINDOWS = new TypeReference<>() {};

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public DetectionStore(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ------------------------------------------------------------------ detections

    public void insertDetection(Rows.Detection d) {
        jdbc.sql("""
                        insert into detections (id, patient_id, uploaded_by, uploaded_by_role, status, audio_object_key,
                            audio_content_type, audio_size_bytes, audio_sha256, audio_duration_sec, audio_sample_rate_hz,
                            audio_channels, audio_container, audio_codec, auscultation_site, created_at, updated_at)
                        values (:id, :patientId, :uploadedBy, :role, :status, :key, :contentType, :size, :sha256,
                            :duration, :sampleRate, :channels, :container, :codec, :site, now(), now())""")
                .param("id", d.id()).param("patientId", d.patientId()).param("uploadedBy", d.uploadedBy())
                .param("role", d.uploadedByRole()).param("status", d.status()).param("key", d.audioObjectKey())
                .param("contentType", d.audioContentType()).param("size", d.audioSizeBytes())
                .param("sha256", d.audioSha256()).param("duration", d.audioDurationSec())
                .param("sampleRate", d.audioSampleRateHz()).param("channels", d.audioChannels())
                .param("container", d.audioContainer()).param("codec", d.audioCodec())
                .param("site", d.auscultationSite())
                .update();
    }

    public Optional<Rows.Detection> findDetection(UUID id) {
        return jdbc.sql("select * from detections where id = :id and deleted_at is null")
                .param("id", id).query(this::detection).optional();
    }

    /** Filtered page of detections, newest first. {@code label} filters on the latest prediction. */
    public Page list(Filter f, int limit, int offset) {
        StringBuilder where = new StringBuilder(" where d.deleted_at is null");
        Map<String, Object> params = new LinkedHashMap<>();
        if (f.patientId() != null) {
            where.append(" and d.patient_id = :patientId");
            params.put("patientId", f.patientId());
        }
        if (f.verificationStatus() != null) {
            where.append(" and d.verification_status = :verification");
            params.put("verification", f.verificationStatus());
        }
        if (f.status() != null) {
            where.append(" and d.status = :status");
            params.put("status", f.status());
        }
        if (f.label() != null) {
            where.append(" and p.label = :label");
            params.put("label", f.label());
        }
        if (f.createdFrom() != null) {
            where.append(" and d.created_at >= :from");
            params.put("from", f.createdFrom());
        }
        if (f.createdTo() != null) {
            where.append(" and d.created_at < :to");
            params.put("to", f.createdTo());
        }
        String from = " from detections d left join predictions p on p.id = d.latest_prediction_id";
        long total = jdbc.sql("select count(*)" + from + where).params(params).query(Long.class).single();
        List<Rows.Detection> items = jdbc.sql("select d.*" + from + where
                        + " order by d.created_at desc, d.id desc limit :limit offset :offset")
                .params(params).param("limit", limit).param("offset", offset)
                .query(this::detection).list();
        return new Page(items, total);
    }

    public void markCompleted(UUID detectionId, UUID predictionId) {
        jdbc.sql("""
                        update detections set status = 'completed', failure_code = null, latest_prediction_id = :p,
                            verification_status = 'unverified', current_verification_id = null, updated_at = now()
                        where id = :id""")
                .param("id", detectionId).param("p", predictionId).update();
    }

    /** Only a detection without any prediction becomes 'failed'; earlier results stay visible. */
    public void markFailedIfNoPrediction(UUID detectionId, String code) {
        jdbc.sql("""
                        update detections set status = 'failed', failure_code = :code, updated_at = now()
                        where id = :id and latest_prediction_id is null""")
                .param("id", detectionId).param("code", code).update();
    }

    public void setVerification(UUID detectionId, String status, UUID verificationId) {
        jdbc.sql("""
                        update detections set verification_status = :status, current_verification_id = :v, updated_at = now()
                        where id = :id""")
                .param("id", detectionId).param("status", status).param("v", verificationId).update();
    }

    public void setNote(UUID detectionId, String note, UUID doctorId) {
        jdbc.sql("""
                        update detections set doctor_note = :note, note_updated_by = :by, note_updated_at = now(),
                            updated_at = now()
                        where id = :id""")
                .param("id", detectionId).param("note", note).param("by", doctorId).update();
    }

    public void softDelete(UUID detectionId, UUID by) {
        jdbc.sql("update detections set deleted_at = now(), deleted_by = :by, updated_at = now() where id = :id")
                .param("id", detectionId).param("by", by).update();
    }

    public Stats stats(UUID patientId) {
        String scope = patientId == null ? "" : " and d.patient_id = :patientId";
        Map<String, Object> params = patientId == null ? Map.of() : Map.of("patientId", patientId);
        Map<String, Object> totals = jdbc.sql("""
                        select count(*) as total,
                               count(*) filter (where d.verification_status = 'verified') as verified,
                               count(*) filter (where d.verification_status = 'unverified') as unverified,
                               count(*) filter (where d.status = 'pending') as pending,
                               count(*) filter (where d.status = 'failed') as failed
                        from detections d where d.deleted_at is null""" + scope)
                .params(params).query().singleRow();
        Map<String, Long> byLabel = new LinkedHashMap<>();
        for (String code : labels()) {
            byLabel.put(code, 0L);
        }
        jdbc.sql("""
                        select p.label, count(*) as n from detections d join predictions p on p.id = d.latest_prediction_id
                        where d.deleted_at is null""" + scope + " group by p.label")
                .params(params)
                .query((rs, i) -> Map.entry(rs.getString("label"), rs.getLong("n")))
                .list()
                .forEach(e -> byLabel.put(e.getKey(), e.getValue()));
        Optional<Rows.Detection> latest = jdbc.sql("select d.* from detections d where d.deleted_at is null" + scope
                        + " order by d.created_at desc, d.id desc limit 1")
                .params(params).query(this::detection).optional();
        return new Stats(((Number) totals.get("total")).longValue(), byLabel,
                ((Number) totals.get("verified")).longValue(), ((Number) totals.get("unverified")).longValue(),
                ((Number) totals.get("pending")).longValue(), ((Number) totals.get("failed")).longValue(),
                latest.orElse(null));
    }

    // ------------------------------------------------------------------ predictions

    public void insertPrediction(Rows.Prediction p) {
        jdbc.sql("""
                        insert into predictions (id, detection_id, label, probabilities, windows, model_name, model_version,
                            model_revision, trigger, requested_by, inference_ms, created_at)
                        values (:id, :detectionId, :label, cast(:probs as jsonb), cast(:windows as jsonb), :modelName,
                            :modelVersion, :modelRevision, :trigger, :requestedBy, :inferenceMs, now())""")
                .param("id", p.id()).param("detectionId", p.detectionId()).param("label", p.label())
                .param("probs", json.writeValueAsString(p.probabilities()))
                .param("windows", json.writeValueAsString(p.windows()))
                .param("modelName", p.modelName()).param("modelVersion", p.modelVersion())
                .param("modelRevision", p.modelRevision()).param("trigger", p.trigger())
                .param("requestedBy", p.requestedBy()).param("inferenceMs", p.inferenceMs())
                .update();
    }

    public Optional<Rows.Prediction> findPrediction(UUID id) {
        return jdbc.sql("select * from predictions where id = :id").param("id", id).query(this::prediction).optional();
    }

    public Map<UUID, Rows.Prediction> predictionsByIds(Collection<UUID> ids) {
        Map<UUID, Rows.Prediction> out = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        jdbc.sql("select * from predictions where id in (:ids)").param("ids", new ArrayList<>(ids))
                .query(this::prediction).list().forEach(p -> out.put(p.id(), p));
        return out;
    }

    public List<Rows.Prediction> predictionsOf(UUID detectionId) {
        return jdbc.sql("select * from predictions where detection_id = :id order by created_at desc, id desc")
                .param("id", detectionId).query(this::prediction).list();
    }

    // ------------------------------------------------------------------ verifications

    public void insertVerification(Rows.Verification v) {
        jdbc.sql("""
                        insert into verifications (id, detection_id, prediction_id, doctor_id, doctor_label, created_at)
                        values (:id, :detectionId, :predictionId, :doctorId, :label, now())""")
                .param("id", v.id()).param("detectionId", v.detectionId()).param("predictionId", v.predictionId())
                .param("doctorId", v.doctorId()).param("label", v.doctorLabel())
                .update();
    }

    public Optional<Rows.Verification> findVerification(UUID id) {
        return jdbc.sql("select * from verifications where id = :id").param("id", id)
                .query(this::verification).optional();
    }

    public Map<UUID, Rows.Verification> verificationsByIds(Collection<UUID> ids) {
        Map<UUID, Rows.Verification> out = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        jdbc.sql("select * from verifications where id in (:ids)").param("ids", new ArrayList<>(ids))
                .query(this::verification).list().forEach(v -> out.put(v.id(), v));
        return out;
    }

    public List<Rows.Verification> verificationsOf(UUID detectionId) {
        return jdbc.sql("select * from verifications where detection_id = :id order by created_at desc, id desc")
                .param("id", detectionId).query(this::verification).list();
    }

    // ------------------------------------------------------------------ jobs

    public void insertJob(UUID id, UUID detectionId, String trigger, UUID requestedBy, int maxAttempts) {
        jdbc.sql("""
                        insert into prediction_jobs (id, detection_id, trigger, requested_by, status, attempts, max_attempts,
                            next_attempt_at, created_at, updated_at)
                        values (:id, :detectionId, :trigger, :requestedBy, 'queued', 0, :max, now(), now(), now())""")
                .param("id", id).param("detectionId", detectionId).param("trigger", trigger)
                .param("requestedBy", requestedBy).param("max", maxAttempts)
                .update();
    }

    /** Claims one specific queued job (used right after upload / re-predict). */
    public boolean claim(UUID jobId) {
        return jdbc.sql("""
                        update prediction_jobs set status = 'running', locked_at = now(), attempts = attempts + 1,
                            updated_at = now()
                        where id = :id and status = 'queued'""")
                .param("id", jobId).update() == 1;
    }

    /** Claims up to {@code limit} due jobs; concurrent workers never get the same job. */
    public List<UUID> claimDue(int limit) {
        return jdbc.sql("""
                        update prediction_jobs set status = 'running', locked_at = now(), attempts = attempts + 1,
                            updated_at = now()
                        where id in (select id from prediction_jobs
                                     where status = 'queued' and next_attempt_at <= now()
                                     order by next_attempt_at limit :limit
                                     for update skip locked)
                        returning id""")
                .param("limit", limit).query(UUID.class).list();
    }

    /** Puts jobs whose worker died back in the queue. */
    public int requeueStale(Duration staleAfter) {
        return jdbc.sql("""
                        update prediction_jobs set status = 'queued', locked_at = null, next_attempt_at = now(),
                            updated_at = now()
                        where status = 'running' and locked_at < now() - cast(:stale as interval)""")
                .param("stale", staleAfter.toSeconds() + " seconds").update();
    }

    public Optional<Rows.Job> findJob(UUID id) {
        return jdbc.sql("select * from prediction_jobs where id = :id").param("id", id).query(this::job).optional();
    }

    public Optional<Rows.Job> latestJob(UUID detectionId) {
        return jdbc.sql("""
                        select * from prediction_jobs where detection_id = :id order by created_at desc, id desc limit 1""")
                .param("id", detectionId).query(this::job).optional();
    }

    public Map<UUID, Rows.Job> latestJobs(Collection<UUID> detectionIds) {
        Map<UUID, Rows.Job> out = new LinkedHashMap<>();
        if (detectionIds.isEmpty()) {
            return out;
        }
        jdbc.sql("""
                        select distinct on (detection_id) * from prediction_jobs where detection_id in (:ids)
                        order by detection_id, created_at desc, id desc""")
                .param("ids", new ArrayList<>(detectionIds)).query(this::job).list()
                .forEach(j -> out.put(j.detectionId(), j));
        return out;
    }

    public boolean hasActiveJob(UUID detectionId) {
        return jdbc.sql("select exists(select 1 from prediction_jobs where detection_id = :id and status in ('queued','running'))")
                .param("id", detectionId).query(Boolean.class).single();
    }

    public void jobSucceeded(UUID jobId) {
        jdbc.sql("""
                        update prediction_jobs set status = 'succeeded', locked_at = null, last_error_code = null,
                            updated_at = now()
                        where id = :id""")
                .param("id", jobId).update();
    }

    public void jobRescheduled(UUID jobId, OffsetDateTime next, String code) {
        jdbc.sql("""
                        update prediction_jobs set status = 'queued', locked_at = null, next_attempt_at = :next,
                            last_error_code = :code, updated_at = now()
                        where id = :id""")
                .param("id", jobId).param("next", next).param("code", code).update();
    }

    public void jobFailed(UUID jobId, String code) {
        jdbc.sql("""
                        update prediction_jobs set status = 'failed', locked_at = null, last_error_code = :code,
                            updated_at = now()
                        where id = :id""")
                .param("id", jobId).param("code", code).update();
    }

    // ------------------------------------------------------------------ labels

    public List<String> labels() {
        return jdbc.sql("select code from prediction_labels order by created_at, code").query(String.class).list();
    }

    public boolean labelExists(String code) {
        return jdbc.sql("select exists(select 1 from prediction_labels where code = :c)").param("c", code)
                .query(Boolean.class).single();
    }

    public void ensureLabels(Collection<String> codes) {
        for (String code : codes) {
            jdbc.sql("insert into prediction_labels (code) values (:c) on conflict (code) do nothing")
                    .param("c", code).update();
        }
    }

    // ------------------------------------------------------------------ mapping

    private Rows.Detection detection(ResultSet rs, int i) throws SQLException {
        return new Rows.Detection(
                rs.getObject("id", UUID.class),
                rs.getObject("patient_id", UUID.class),
                rs.getObject("uploaded_by", UUID.class),
                rs.getString("uploaded_by_role"),
                rs.getString("status"),
                rs.getString("failure_code"),
                rs.getString("audio_object_key"),
                rs.getString("audio_content_type"),
                rs.getInt("audio_size_bytes"),
                rs.getString("audio_sha256"),
                rs.getBigDecimal("audio_duration_sec").doubleValue(),
                rs.getInt("audio_sample_rate_hz"),
                rs.getInt("audio_channels"),
                rs.getString("audio_container"),
                rs.getString("audio_codec"),
                rs.getString("auscultation_site"),
                rs.getObject("latest_prediction_id", UUID.class),
                rs.getString("verification_status"),
                rs.getObject("current_verification_id", UUID.class),
                rs.getString("doctor_note"),
                rs.getObject("note_updated_by", UUID.class),
                rs.getObject("note_updated_at", OffsetDateTime.class),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("updated_at", OffsetDateTime.class));
    }

    private Rows.Prediction prediction(ResultSet rs, int i) throws SQLException {
        return new Rows.Prediction(
                rs.getObject("id", UUID.class),
                rs.getObject("detection_id", UUID.class),
                rs.getString("label"),
                json.readValue(rs.getString("probabilities"), PROBS),
                json.readValue(rs.getString("windows"), WINDOWS),
                rs.getString("model_name"),
                rs.getString("model_version"),
                rs.getString("model_revision"),
                rs.getString("trigger"),
                rs.getObject("requested_by", UUID.class),
                rs.getInt("inference_ms"),
                rs.getObject("created_at", OffsetDateTime.class));
    }

    private Rows.Verification verification(ResultSet rs, int i) throws SQLException {
        return new Rows.Verification(
                rs.getObject("id", UUID.class),
                rs.getObject("detection_id", UUID.class),
                rs.getObject("prediction_id", UUID.class),
                rs.getObject("doctor_id", UUID.class),
                rs.getString("doctor_label"),
                rs.getObject("created_at", OffsetDateTime.class));
    }

    private Rows.Job job(ResultSet rs, int i) throws SQLException {
        return new Rows.Job(
                rs.getObject("id", UUID.class),
                rs.getObject("detection_id", UUID.class),
                rs.getString("trigger"),
                rs.getObject("requested_by", UUID.class),
                rs.getString("status"),
                rs.getInt("attempts"),
                rs.getInt("max_attempts"),
                rs.getObject("next_attempt_at", OffsetDateTime.class),
                rs.getString("last_error_code"),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("updated_at", OffsetDateTime.class));
    }

    public record Filter(UUID patientId, String verificationStatus, String status, String label,
                         OffsetDateTime createdFrom, OffsetDateTime createdTo) {}

    public record Page(List<Rows.Detection> items, long total) {}

    public record Stats(long total, Map<String, Long> byLabel, long verified, long unverified, long pending,
                        long failed, Rows.Detection latest) {}
}
