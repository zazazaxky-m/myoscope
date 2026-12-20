package id.myoscope.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AuditAndDocsIT extends IntegrationTest {

    @Test
    void authEventsAreAuditedWithoutPersonalData() throws Exception {
        String email = uniqueEmail("audit");
        String id = registerPatient(email);
        loginResult(email, "Salah-Password-2026");
        login(email, PASSWORD);

        List<Map<String, Object>> rows = jdbc.sql("""
                        select action, actor_id::text as actor, metadata::text as metadata
                        from auth_audit_logs where target_user_id = cast(? as uuid) order by id""")
                .param(id).query().listOfRows();
        assertThat(rows).extracting(r -> r.get("action"))
                .containsExactly("user.registered", "auth.login_failed", "auth.login_succeeded");
        assertThat(rows).allSatisfy(r -> assertThat((String) r.get("metadata")).doesNotContain(email));
        assertThat(rows.get(2).get("actor")).isEqualTo(id);
    }

    @Test
    void auditLogIsAppendOnly() {
        assertThatThrownBy(() -> jdbc.sql("update auth_audit_logs set action = 'x'").update())
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.sql("delete from auth_audit_logs").update())
                .hasMessageContaining("append-only");
    }

    @Test
    void passwordsAreStoredAsArgon2() throws Exception {
        String email = uniqueEmail("hash");
        registerPatient(email);
        String hash = jdbc.sql("select password_hash from users where email = ?").param(email)
                .query(String.class).single();
        assertThat(hash).startsWith("$argon2id$").doesNotContain(PASSWORD);
    }

    /** Also exports the document for the mobile team (copied to docs/openapi by `make openapi`). */
    @Test
    void openApiDocumentIsCompleteAndSnakeCase() throws Exception {
        String doc = mvc.perform(get(BASE + "/docs/openapi.json"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        Path out = Path.of("target", "openapi", "auth-service.json");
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
                .contains("\"/api/v1/auth/register\"", "\"/api/v1/auth/login\"", "\"/api/v1/auth/refresh\"",
                        "\"/api/v1/auth/logout\"", "\"/api/v1/auth/me\"", "\"/api/v1/auth/.well-known/jwks.json\"",
                        "\"/api/v1/auth/patients\"", "\"/api/v1/auth/admin/doctors/{id}\"",
                        "\"/api/v1/auth/admin/patients/{id}\"")
                .contains("\"full_name\"", "\"refresh_token_transport\"", "\"health_data_processing\"",
                        "\"access_token\"", "\"is_active\"")
                .doesNotContain("\"fullName\"", "\"accessToken\"")
                .contains("bearerAuth", "application/problem+json", "invalid_credentials")
                .contains("\"operationId\"", "\"requestBody\"", "\"securitySchemes\"");
    }
}
