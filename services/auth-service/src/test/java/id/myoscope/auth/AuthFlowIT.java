package id.myoscope.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.nimbusds.jwt.SignedJWT;
import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

class AuthFlowIT extends IntegrationTest {

    // ------------------------------------------------------------------ register

    @Test
    void registerCreatesPatientWithConsent() throws Exception {
        String email = uniqueEmail("Reg");
        postJson(BASE + "/register", registerBody(email, PASSWORD, true))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value(email.toLowerCase()))
                .andExpect(jsonPath("$.role").value("patient"))
                .andExpect(jsonPath("$.full_name").value("Pasien Uji"))
                .andExpect(jsonPath("$.is_active").value(true))
                .andExpect(jsonPath("$.patient.date_of_birth").value("1980-05-17"))
                .andExpect(jsonPath("$.doctor").doesNotExist())
                .andExpect(content().string(not(containsString("password"))));
    }

    @Test
    void registerRejectsDuplicateEmailCaseInsensitive() throws Exception {
        String email = uniqueEmail("dup");
        registerPatient(email);
        postJson(BASE + "/register", registerBody(email.toUpperCase(), PASSWORD, true))
                .andExpect(status().isConflict())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, containsString("application/problem+json")))
                .andExpect(jsonPath("$.code").value("email_taken"));
    }

    @Test
    void registerRequiresHealthDataConsent() throws Exception {
        postJson(BASE + "/register", registerBody(uniqueEmail("noconsent"), PASSWORD, false))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("consent_required"));
    }

    @Test
    void registerValidatesFields() throws Exception {
        postJson(BASE + "/register", registerBody("not-an-email", "short", true))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("validation_error"))
                .andExpect(jsonPath("$.errors[*].field").value(org.hamcrest.Matchers.hasItems("email", "password")));
    }

    @Test
    void registerRejectsGuessablePassword() throws Exception {
        postJson(BASE + "/register", registerBody(uniqueEmail("weak"), "1234567890", true))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors[0].field").value("password"));
    }

    @Test
    void malformedJsonIsProblem() throws Exception {
        postJson(BASE + "/register", "{not json")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("malformed_request"));
    }

    // ------------------------------------------------------------------ login

    @Test
    void loginReturnsTokensWithoutPersonalDataInJwt() throws Exception {
        String email = uniqueEmail("login");
        String id = registerPatient(email);
        MvcResult r = loginResult(email, PASSWORD);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        String body = r.getResponse().getContentAsString();
        assertThat(r.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
        assertThat((String) JsonPath.read(body, "$.token_type")).isEqualTo("Bearer");
        assertThat((Integer) JsonPath.read(body, "$.expires_in")).isEqualTo(900);
        assertThat((String) JsonPath.read(body, "$.refresh_token")).isNotBlank();
        assertThat((Integer) JsonPath.read(body, "$.refresh_expires_in")).isEqualTo(604800);

        SignedJWT jwt = SignedJWT.parse(JsonPath.read(body, "$.access_token"));
        assertThat(jwt.getHeader().getAlgorithm().getName()).isEqualTo("RS256");
        assertThat(jwt.getJWTClaimsSet().getSubject()).isEqualTo(id);
        assertThat(jwt.getJWTClaimsSet().getStringClaim("role")).isEqualTo("patient");
        assertThat(jwt.getJWTClaimsSet().getIssuer()).isEqualTo("myoscope-auth");
        assertThat(jwt.getJWTClaimsSet().getAudience()).containsExactly("myoscope-api");
        String claims = jwt.getJWTClaimsSet().toString();
        assertThat(claims).doesNotContain(email).doesNotContain("Pasien");
    }

    @Test
    void jwksPublishesTheSigningKey() throws Exception {
        String email = uniqueEmail("jwks");
        registerPatient(email);
        String token = login(email, PASSWORD);
        String kid = SignedJWT.parse(token).getHeader().getKeyID();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                        BASE + "/.well-known/jwks.json"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.keys[0].kid").value(kid))
                .andExpect(jsonPath("$.keys[0].kty").value("RSA"))
                .andExpect(jsonPath("$.keys[0].alg").value("RS256"))
                .andExpect(jsonPath("$.keys[0].d").doesNotExist())
                .andExpect(jsonPath("$.keys[0].p").doesNotExist());
    }

    @Test
    void wrongPasswordAndUnknownEmailLookTheSame() throws Exception {
        String email = uniqueEmail("wrong");
        registerPatient(email);
        MvcResult wrong = loginResult(email, "Salah-Password-2026");
        MvcResult unknown = loginResult(uniqueEmail("nobody"), "Salah-Password-2026");
        assertThat(wrong.getResponse().getStatus()).isEqualTo(401);
        assertThat(unknown.getResponse().getStatus()).isEqualTo(401);
        assertThat((String) JsonPath.read(wrong.getResponse().getContentAsString(), "$.code"))
                .isEqualTo("invalid_credentials");
        assertThat((String) JsonPath.read(wrong.getResponse().getContentAsString(), "$.detail"))
                .isEqualTo(JsonPath.read(unknown.getResponse().getContentAsString(), "$.detail"));
    }

    @Test
    void accountLocksAfterFiveFailures() throws Exception {
        String email = uniqueEmail("lock");
        registerPatient(email);
        for (int i = 0; i < 5; i++) {
            assertThat(loginResult(email, "Salah-Password-2026").getResponse().getStatus()).isEqualTo(401);
        }
        // Correct password is refused while locked.
        assertThat(loginResult(email, PASSWORD).getResponse().getStatus()).isEqualTo(401);
        Integer lockedRows = jdbc.sql("select count(*) from users where email = ? and locked_until > now()")
                .param(email).query(Integer.class).single();
        assertThat(lockedRows).isEqualTo(1);
    }

    // ------------------------------------------------------------------ refresh / logout

    @Test
    void refreshRotatesAndDetectsReuse() throws Exception {
        String email = uniqueEmail("rot");
        registerPatient(email);
        String first = JsonPath.read(loginResult(email, PASSWORD).getResponse().getContentAsString(), "$.refresh_token");

        MvcResult r1 = postJson(BASE + "/refresh", "{\"refresh_token\":\"" + first + "\"}").andReturn();
        assertThat(r1.getResponse().getStatus()).isEqualTo(200);
        String second = JsonPath.read(r1.getResponse().getContentAsString(), "$.refresh_token");
        assertThat(second).isNotEqualTo(first);

        // Reusing the rotated token is refused and revokes the whole family...
        postJson(BASE + "/refresh", "{\"refresh_token\":\"" + first + "\"}")
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("refresh_token_invalid"));
        // ...including the token issued by the legitimate rotation.
        postJson(BASE + "/refresh", "{\"refresh_token\":\"" + second + "\"}")
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshWithGarbageToken() throws Exception {
        postJson(BASE + "/refresh", "{\"refresh_token\":\"not-a-token\"}").andExpect(status().isUnauthorized());
        postJson(BASE + "/refresh", "{}").andExpect(status().isUnauthorized());
    }

    @Test
    void cookieTransportForWebClients() throws Exception {
        String email = uniqueEmail("cookie");
        registerPatient(email);
        MvcResult r = postJson(BASE + "/login", """
                {"email":"%s","password":"%s","refresh_token_transport":"cookie"}""".formatted(email, PASSWORD))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refresh_token").isEmpty())
                .andReturn();
        String setCookie = r.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(setCookie).contains("myoscope_refresh=").contains("HttpOnly").contains("Secure")
                .contains("SameSite=Strict").contains("Path=/api/v1/auth");
        Cookie cookie = r.getResponse().getCookie("myoscope_refresh");

        MvcResult refreshed = mvc.perform(post(BASE + "/refresh").cookie(cookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refresh_token").isEmpty())
                .andExpect(jsonPath("$.access_token").isNotEmpty())
                .andReturn();
        Cookie rotated = refreshed.getResponse().getCookie("myoscope_refresh");
        assertThat(rotated.getValue()).isNotEqualTo(cookie.getValue());

        mvc.perform(post(BASE + "/logout").cookie(rotated))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
        mvc.perform(post(BASE + "/refresh").cookie(rotated)).andExpect(status().isUnauthorized());
    }

    @Test
    void logoutRevokesRefreshToken() throws Exception {
        String email = uniqueEmail("logout");
        registerPatient(email);
        String refresh = JsonPath.read(loginResult(email, PASSWORD).getResponse().getContentAsString(), "$.refresh_token");
        postJson(BASE + "/logout", "{\"refresh_token\":\"" + refresh + "\"}").andExpect(status().isNoContent());
        postJson(BASE + "/refresh", "{\"refresh_token\":\"" + refresh + "\"}").andExpect(status().isUnauthorized());
        // Unknown tokens also get 204 (no information leak).
        postJson(BASE + "/logout", "{\"refresh_token\":\"unknown\"}").andExpect(status().isNoContent());
    }

    // ------------------------------------------------------------------ me

    @Test
    void meShowsProfileAndConsents() throws Exception {
        String email = uniqueEmail("me");
        registerPatient(email);
        getWith(BASE + "/me", login(email, PASSWORD))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.consents", hasSize(1)))
                .andExpect(jsonPath("$.consents[0].purpose").value("health_data_processing"))
                .andExpect(jsonPath("$.consents[0].policy_version").value("2026-12-20"));
    }

    @Test
    void updateMeAndChangePassword() throws Exception {
        String email = uniqueEmail("upd");
        registerPatient(email);
        MvcResult login = loginResult(email, PASSWORD);
        String token = JsonPath.read(login.getResponse().getContentAsString(), "$.access_token");
        String refresh = JsonPath.read(login.getResponse().getContentAsString(), "$.refresh_token");

        mvc.perform(patch(BASE + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"full_name\":\"Nama Baru\",\"phone\":\"\",\"sex\":\"female\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.full_name").value("Nama Baru"))
                .andExpect(jsonPath("$.phone").isEmpty())
                .andExpect(jsonPath("$.patient.sex").value("female"));

        // A patient cannot set doctor-only fields.
        mvc.perform(patch(BASE + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"specialization\":\"x\"}"))
                .andExpect(status().isUnprocessableContent());

        // Wrong current password.
        mvc.perform(patch(BASE + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"current_password\":\"Salah-Password-2026\",\"new_password\":\"Baru-Sekali-2026x\"}"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("current_password_invalid"));

        mvc.perform(patch(BASE + "/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"current_password\":\"%s\",\"new_password\":\"Baru-Sekali-2026x\"}".formatted(PASSWORD)))
                .andExpect(status().isOk());
        // Password change revokes existing refresh tokens; the new password works.
        postJson(BASE + "/refresh", "{\"refresh_token\":\"" + refresh + "\"}").andExpect(status().isUnauthorized());
        assertThat(loginResult(email, "Baru-Sekali-2026x").getResponse().getStatus()).isEqualTo(200);
        assertThat(loginResult(email, PASSWORD).getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void initialAdminExistsAndCanLogIn() throws Exception {
        getWith(BASE + "/me", adminToken())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("admin"));
        List<String> admins = jdbc.sql("select email from users where role = 'admin'").query(String.class).list();
        assertThat(admins).containsExactly(ADMIN_EMAIL);
    }
}
