package id.myoscope.detection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

class OpenApiIT extends IntegrationTest {

    /** Also exports the document for the mobile team (copied to docs/openapi by `make openapi`). */
    @Test
    void openApiDocumentIsCompleteAndSnakeCase() throws Exception {
        String doc = mvc.perform(get("/api/v1/docs/openapi.json"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Path out = Path.of("target", "openapi", "detection-service.json");
        Files.createDirectories(out.getParent());
        Files.writeString(out, doc);

        // Every operation documents its success response, with a schema unless it is 204.
        tools.jackson.databind.JsonNode root = tools.jackson.databind.json.JsonMapper.builder().build().readTree(doc);
        root.path("paths").properties().forEach(path -> path.getValue().properties().forEach(op -> {
            tools.jackson.databind.JsonNode responses = op.getValue().path("responses");
            String ok = responses.has("200") ? "200" : responses.has("201") ? "201" : responses.has("204") ? "204" : null;
            assertThat(ok).as(op.getKey() + " " + path.getKey() + " has a 2xx response").isNotNull();
            if (!"204".equals(ok)) {
                assertThat(responses.path(ok).has("content")).as(op.getKey() + " " + path.getKey() + " has content").isTrue();
            }
        }));
        assertThat(doc)
                .contains("\"/api/v1/detections\"", "\"/api/v1/detections/{id}\"", "\"/api/v1/detections/stats\"",
                        "\"/api/v1/detections/{id}/repredict\"", "\"/api/v1/detections/{id}/predictions\"",
                        "\"/api/v1/detections/{id}/verifications\"", "\"/api/v1/labels\"", "\"/api/v1/models\"")
                .contains("\"patient_id\"", "\"verification_status\"", "\"audio_url\"", "\"model_name\"",
                        "\"doctor_label\"", "\"by_label\"")
                .doesNotContain("\"patientId\"", "\"audioUrl\"", "\"modelName\"")
                .contains("multipart/form-data", "application/problem+json", "bearerAuth", "audio_too_short")
                .contains("bukan diagnosis medis")
                .contains("\"operationId\"", "\"requestBody\"", "\"securitySchemes\"");
    }
}
