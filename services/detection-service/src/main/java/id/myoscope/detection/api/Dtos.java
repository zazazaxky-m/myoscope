package id.myoscope.detection.api;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Response and request bodies. JSON field names are snake_case. Labels are codes; display text is the client's job. */
public final class Dtos {

    private Dtos() {}

    public static final String LABEL_CODE = "^[a-z][a-z0-9_]{1,63}$";

    @Schema(description = "Facts measured from the uploaded file (the file name is not stored).")
    public record AudioOut(
            @Schema(example = "12.0") double durationSec,
            @Schema(description = "Sample rate of the uploaded file.", example = "4000") int sampleRateHz,
            @Schema(example = "1") int channels,
            @Schema(example = "96044") int sizeBytes,
            @Schema(example = "audio/wav") String contentType,
            @Schema(description = "FFmpeg container name.", example = "wav") String container,
            @Schema(example = "pcm_s16le") String codec,
            @Schema(example = "05be0ec5d07e14d931a2d3e1ac8b13bcf40f3c07d71aef7ad48182cc0046a433") String sha256) {}

    @Schema(description = "One AI result. `label` and the keys of `probabilities` are label codes "
            + "(normal, abnormal, poor_quality, or labels of newer models).")
    public record PredictionOut(
            UUID id,
            @Schema(example = "normal") String label,
            @Schema(example = "{\"normal\":0.912345,\"abnormal\":0.061234,\"poor_quality\":0.026421}")
            Map<String, Double> probabilities,
            @Schema(description = "Per-window results (detail and history only; null in lists).",
                    example = "[{\"index\":0,\"start_sec\":0.0,\"end_sec\":10.255,\"label\":\"normal\","
                            + "\"probabilities\":{\"normal\":0.93,\"abnormal\":0.05,\"poor_quality\":0.02}}]",
                    nullable = true)
            List<Map<String, Object>> windows,
            @Schema(example = "ast-heart-sounds-v1") String modelName,
            @Schema(example = "1.0.0") String modelVersion,
            @Schema(example = "0c01accfde3dc2423b50cec89a9480e93c40c030", nullable = true) String modelRevision,
            @Schema(allowableValues = {"upload", "retry", "repredict"}, example = "upload") String trigger,
            @Schema(description = "Doctor who asked for a re-prediction.", nullable = true) UUID requestedBy,
            @Schema(example = "814") int inferenceMs,
            OffsetDateTime createdAt) {}

    public record VerificationOut(
            @Schema(allowableValues = {"unverified", "verified"}, example = "verified") String status,
            @Schema(nullable = true) UUID verificationId,
            @Schema(description = "Doctor id.", nullable = true) UUID verifiedBy,
            @Schema(nullable = true) OffsetDateTime verifiedAt,
            @Schema(description = "The doctor's own assessment, if given.", example = "abnormal", nullable = true)
            String doctorLabel,
            @Schema(description = "The prediction that was reviewed.", nullable = true) UUID predictionId) {}

    public record NoteOut(
            @Schema(example = "Terdengar murmur sistolik. Disarankan ekokardiografi.") String text,
            UUID updatedBy,
            OffsetDateTime updatedAt) {}

    @Schema(description = "The latest prediction job. While status is queued, ml-service was unavailable and the "
            + "server retries automatically.")
    public record JobOut(
            @Schema(allowableValues = {"queued", "running", "succeeded", "failed"}, example = "queued") String status,
            @Schema(allowableValues = {"upload", "repredict"}, example = "upload") String trigger,
            @Schema(example = "1") int attempts,
            @Schema(example = "50") int maxAttempts,
            @Schema(nullable = true) OffsetDateTime nextAttemptAt,
            @Schema(example = "ml_unavailable", nullable = true) String lastErrorCode) {}

    public record DetectionOut(
            UUID id,
            UUID patientId,
            UUID uploadedBy,
            @Schema(allowableValues = {"patient", "doctor"}) String uploadedByRole,
            @Schema(description = "pending: waiting for the AI; completed: has a result; failed: the audio could "
                    + "not be analysed.", allowableValues = {"pending", "completed", "failed"}, example = "completed")
            String status,
            @Schema(example = "audio_not_decodable", nullable = true) String failureCode,
            @Schema(allowableValues = {"aortic", "pulmonic", "tricuspid", "mitral", "other"}, nullable = true)
            String auscultationSite,
            AudioOut audio,
            @Schema(description = "Latest prediction, or null while pending.", nullable = true) PredictionOut prediction,
            VerificationOut verification,
            @Schema(nullable = true) NoteOut doctorNote,
            @Schema(nullable = true) JobOut predictionJob,
            @Schema(description = "Presigned GET URL for the recording (detail only). Expires quickly.",
                    example = "https://myoscope.example/myoscope-audio/recordings/…?X-Amz-Signature=…", nullable = true)
            String audioUrl,
            @Schema(nullable = true) OffsetDateTime audioUrlExpiresAt,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt) {}

    public record PageOut<T>(List<T> items, @Schema(example = "42") long total, @Schema(example = "20") int limit,
                             @Schema(example = "0") int offset) {}

    public record LatestOut(UUID id, String status, @Schema(nullable = true) String label, OffsetDateTime createdAt) {}

    public record StatsOut(
            @Schema(example = "12") long total,
            @Schema(description = "Detections per label of their latest prediction (every known label is listed).",
                    example = "{\"normal\":7,\"abnormal\":3,\"poor_quality\":1}") Map<String, Long> byLabel,
            @Schema(example = "7") long normal,
            @Schema(example = "3") long abnormal,
            @Schema(example = "5") long verified,
            @Schema(example = "7") long unverified,
            @Schema(example = "1") long pending,
            @Schema(example = "0") long failed,
            @Schema(nullable = true) LatestOut latest) {}

    @Schema(description = "Doctor review. Omitted fields are unchanged. `doctor_label` requires "
            + "verification_status=verified. Send doctor_note=\"\" to clear the note.")
    public record PatchRequest(
            @Schema(allowableValues = {"verified", "unverified"}, example = "verified")
            @Pattern(regexp = "^(verified|unverified)$") String verificationStatus,
            @Schema(example = "abnormal") @Pattern(regexp = LABEL_CODE) String doctorLabel,
            @Schema(example = "Terdengar murmur sistolik. Disarankan ekokardiografi.") @Size(max = 5000) String doctorNote) {}

    public record LabelOut(@Schema(example = "normal") String code) {}
}
