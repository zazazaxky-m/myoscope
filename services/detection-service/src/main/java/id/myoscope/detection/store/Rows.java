package id.myoscope.detection.store;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Database rows of detection_db (see V1__init.sql). */
public final class Rows {

    private Rows() {}

    public record Detection(
            UUID id,
            UUID patientId,
            UUID uploadedBy,
            String uploadedByRole,
            String status,
            String failureCode,
            String audioObjectKey,
            String audioContentType,
            int audioSizeBytes,
            String audioSha256,
            double audioDurationSec,
            int audioSampleRateHz,
            int audioChannels,
            String audioContainer,
            String audioCodec,
            String auscultationSite,
            UUID latestPredictionId,
            String verificationStatus,
            UUID currentVerificationId,
            String doctorNote,
            UUID noteUpdatedBy,
            OffsetDateTime noteUpdatedAt,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt) {}

    public record Prediction(
            UUID id,
            UUID detectionId,
            String label,
            Map<String, Double> probabilities,
            List<Map<String, Object>> windows,
            String modelName,
            String modelVersion,
            String modelRevision,
            String trigger,
            UUID requestedBy,
            int inferenceMs,
            OffsetDateTime createdAt) {}

    public record Verification(
            UUID id, UUID detectionId, UUID predictionId, UUID doctorId, String doctorLabel, OffsetDateTime createdAt) {}

    public record Job(
            UUID id,
            UUID detectionId,
            String trigger,
            UUID requestedBy,
            String status,
            int attempts,
            int maxAttempts,
            OffsetDateTime nextAttemptAt,
            String lastErrorCode,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt) {}
}
