package id.myoscope.detection.api;

import id.myoscope.detection.api.Dtos.DetectionOut;
import id.myoscope.detection.api.Dtos.PageOut;
import id.myoscope.detection.api.Dtos.PatchRequest;
import id.myoscope.detection.api.Dtos.PredictionOut;
import id.myoscope.detection.api.Dtos.StatsOut;
import id.myoscope.detection.api.Dtos.VerificationOut;
import id.myoscope.detection.security.Principal;
import id.myoscope.detection.service.DetectionService;
import id.myoscope.detection.web.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/detections")
@Tag(name = "detections", description = "Heart-sound recordings, AI results and doctor review")
public class DetectionController {

    private final DetectionService service;

    public DetectionController(DetectionService service) {
        this.service = service;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Upload a recording and analyse it",
            description = """
                    Patients upload their own recordings; doctors upload on behalf of a patient (`patient_id` \
                    required). Accepted: any common audio format and sample rate, 3–120 s, at most 20 MB. \
                    The server stores the file, then asks the AI. If the AI is unavailable the response still is \
                    201 with `status: pending`; the server retries automatically and the result appears later \
                    (poll GET /detections/{id}). The client never sends a prediction.""")
    @ApiResponse(responseCode = "201", description = "Stored (status completed, pending or failed)")
    @ApiResponse(responseCode = "413", description = "file_too_large", content = @Content(
            mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ApiDocs.ProblemDoc.class),
            examples = @ExampleObject(value = """
                    {"type":"urn:myoscope:problem:file_too_large","title":"Content Too Large","status":413,
                     "detail":"The file is larger than the 20 MB limit.","code":"file_too_large"}""")))
    @ApiResponse(responseCode = "422", description = "Audio rejected: audio_empty, audio_not_decodable, "
            + "audio_too_short, audio_too_long, audio_unsupported, patient_not_found, validation_error",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ApiDocs.ProblemDoc.class),
                    examples = @ExampleObject(value = """
                            {"type":"urn:myoscope:problem:audio_too_short","title":"Unprocessable Content","status":422,
                             "detail":"The recording is 1.5 s long; at least 3 s is required.","code":"audio_too_short"}""")))
    @ApiResponse(responseCode = "503", description = "storage_unavailable or auth_unavailable (retry)",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ApiDocs.ProblemDoc.class)))
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    public DetectionOut upload(
            @AuthenticationPrincipal Jwt jwt,
            @Parameter(description = "The recording (WAV, FLAC, MP3, M4A, OGG, WebM, ...)")
            @RequestPart("file") MultipartFile file,
            @Parameter(description = "Doctors: the patient this recording belongs to. Patients: omit.")
            @RequestParam(name = "patient_id", required = false) UUID patientId,
            @Parameter(description = "Where the stethoscope was placed",
                    schema = @Schema(allowableValues = {"aortic", "pulmonic", "tricuspid", "mitral", "other"}))
            @RequestParam(name = "auscultation_site", required = false) String auscultationSite) throws IOException {
        if (file.isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "audio_empty", "The uploaded file is empty.");
        }
        return service.upload(Principal.of(jwt), file.getBytes(), patientId, auscultationSite);
    }

    @GetMapping
    @ApiResponse(responseCode = "200", description = "Page of recordings")
    @Operation(summary = "List recordings",
            description = "Patients see only their own. Doctors and admins see all patients and can filter. "
                    + "`label` filters on the latest AI result. Newest first.")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.Invalid
    public PageOut<DetectionOut> list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(name = "patient_id", required = false) UUID patientId,
            @Parameter(schema = @Schema(allowableValues = {"unverified", "verified"}))
            @RequestParam(name = "verification_status", required = false)
            @Pattern(regexp = "^(verified|unverified)$") String verificationStatus,
            @Parameter(schema = @Schema(allowableValues = {"pending", "completed", "failed"}))
            @RequestParam(name = "status", required = false) @Pattern(regexp = "^(pending|completed|failed)$")
            String status,
            @Parameter(description = "Label code, e.g. abnormal")
            @RequestParam(name = "label", required = false) @Pattern(regexp = Dtos.LABEL_CODE) String label,
            @Parameter(description = "ISO 8601, inclusive", example = "2026-12-01T00:00:00Z")
            @RequestParam(name = "created_from", required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime createdFrom,
            @Parameter(description = "ISO 8601, exclusive", example = "2027-01-01T00:00:00Z")
            @RequestParam(name = "created_to", required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime createdTo,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int limit,
            @RequestParam(defaultValue = "0") @Min(0) int offset) {
        return service.list(Principal.of(jwt), patientId, verificationStatus, status, label, createdFrom, createdTo,
                limit, offset);
    }

    @GetMapping("/stats")
    @ApiResponse(responseCode = "200", description = "Statistics")
    @Operation(summary = "Statistics",
            description = "Counts over non-deleted recordings: total, per label of the latest result, verified, "
                    + "unverified, pending, failed, and the latest recording. Patients get their own numbers.")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    public StatsOut stats(@AuthenticationPrincipal Jwt jwt,
                          @RequestParam(name = "patient_id", required = false) UUID patientId) {
        return service.stats(Principal.of(jwt), patientId);
    }

    @GetMapping("/{id}")
    @ApiResponse(responseCode = "200", description = "Recording detail")
    @Operation(summary = "Recording detail with a short-lived audio URL",
            description = "Includes the latest AI result with per-window probabilities, verification, the doctor's "
                    + "note and a presigned `audio_url` (expires in minutes; fetch the detail again for a new one). "
                    + "Recordings of other patients answer 404.")
    @ApiDocs.Unauthorized
    @ApiDocs.NotFound
    public DetectionOut get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.get(Principal.of(jwt), id);
    }

    @GetMapping("/{id}/predictions")
    @ApiResponse(responseCode = "200", description = "Prediction history")
    @Operation(summary = "All AI results of a recording (newest first)")
    @ApiDocs.Unauthorized
    @ApiDocs.NotFound
    public List<PredictionOut> predictions(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.predictions(Principal.of(jwt), id);
    }

    @GetMapping("/{id}/verifications")
    @ApiResponse(responseCode = "200", description = "Verification history")
    @Operation(summary = "Verification history (doctor, admin)")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public List<VerificationOut> verifications(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.verifications(Principal.of(jwt), id);
    }

    @PatchMapping("/{id}")
    @ApiResponse(responseCode = "200", description = "Updated recording")
    @Operation(summary = "Verify and annotate (doctor)",
            description = "Verifying records which AI result was reviewed and, optionally, the doctor's own label. "
                    + "A later re-prediction sets the status back to unverified (the new result has not been "
                    + "reviewed); the history is kept.")
    @ApiResponse(responseCode = "409", description = "no_prediction: nothing to verify yet",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ApiDocs.ProblemDoc.class)))
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    @ApiDocs.Invalid
    public DetectionOut review(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                               @Valid @RequestBody PatchRequest request) {
        return service.review(Principal.of(jwt), id, request);
    }

    @PostMapping("/{id}/repredict")
    @ApiResponse(responseCode = "200", description = "Recording with the new result, or with a queued job")
    @Operation(summary = "Run the active model again (doctor)",
            description = "Stores a new result; earlier results stay in the history. If the AI is unavailable the "
                    + "job is queued (`prediction_job.status: queued`) and retried automatically.")
    @ApiResponse(responseCode = "409", description = "prediction_in_progress",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ApiDocs.ProblemDoc.class)))
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public DetectionOut repredict(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.repredict(Principal.of(jwt), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a recording (soft delete; the patient or an admin)")
    @ApiResponse(responseCode = "204", description = "Deleted")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        service.delete(Principal.of(jwt), id);
    }
}
