package id.myoscope.detection.api;

import id.myoscope.detection.api.Dtos.LabelOut;
import id.myoscope.detection.ml.MlClient;
import id.myoscope.detection.store.DetectionStore;
import id.myoscope.detection.web.ApiException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "catalog", description = "Label codes and AI models")
public class CatalogController {

    private final DetectionStore store;
    private final MlClient ml;

    public CatalogController(DetectionStore store, MlClient ml) {
        this.store = store;
        this.ml = ml;
    }

    @GetMapping("/labels")
    @ApiResponse(responseCode = "200", description = "Label codes")
    @Operation(summary = "Known label codes",
            description = "Codes the AI can return. The list grows when a model with new labels is installed; clients "
                    + "should show a generic text for codes they do not know.")
    @ApiDocs.Unauthorized
    public List<LabelOut> labels() {
        return store.labels().stream().map(LabelOut::new).toList();
    }

    @GetMapping("/models")
    @Operation(summary = "AI models (doctor, admin)", description = "Name, version, license and labels of the "
            + "registered models, as reported by the AI service.")
    @ApiResponse(responseCode = "200", description = "Models", content = @Content(mediaType = "application/json",
            examples = @ExampleObject(value = """
                    {"active_model":"ast-heart-sounds-v1","deployment_purpose":"research","models":[{"name":
                    "ast-heart-sounds-v1","version":"1.0.0","labels":["normal","abnormal","poor_quality"],
                    "license":"BSD-3-Clause","commercial_use_allowed":true,"sample_rate":16000,"active":true,
                    "state":"ready","window_sec":10.255}]}""")))
    @ApiResponse(responseCode = "503", description = "ml_unavailable")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    public Map<String, Object> models() {
        try {
            return ml.models();
        } catch (MlClient.Transient e) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "ml_unavailable", "The AI service is not available.");
        }
    }
}
