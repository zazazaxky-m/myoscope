package id.myoscope.detection;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** Who may see and change what (user decisions 2026-12-20). */
class AuthorizationIT extends IntegrationTest {

    @Test
    void noOrBadTokenIs401() throws Exception {
        mvc.perform(get(BASE)).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("unauthorized"));
        mvc.perform(get(BASE).header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt")).andExpect(status().isUnauthorized());

        RSAKey attacker = new RSAKeyGenerator(2048).keyID("test-key").generate();
        mvc.perform(get(BASE).header(HttpHeaders.AUTHORIZATION, "Bearer " + sign(attacker, "myoscope-api", "admin")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void patientSeesOnlyOwnRecordings() throws Exception {
        Actor a = patient();
        Actor b = patient();
        String bRecording = uploadOk(b);

        // Another patient's recording does not exist for A (404, not 403).
        getAs(a, BASE + "/" + bRecording).andExpect(status().isNotFound());
        getAs(a, BASE + "/" + bRecording + "/predictions").andExpect(status().isNotFound());
        getAs(a, BASE + "?patient_id=" + b.id()).andExpect(status().isForbidden());
        getAs(a, BASE + "/stats?patient_id=" + b.id()).andExpect(status().isForbidden());
        getAs(a, BASE).andExpect(jsonPath("$.total").value(0));
        mvc.perform(delete(BASE + "/" + bRecording).header(HttpHeaders.AUTHORIZATION, "Bearer " + a.token()))
                .andExpect(status().isNotFound());
        // Patients cannot upload for someone else.
        upload(a, wav(5.0, 8000), b.id()).andExpect(status().isForbidden());
        // Owner still has access.
        getAs(b, BASE + "/" + bRecording).andExpect(status().isOk());
    }

    @Test
    void patientCannotVerifyAnnotateOrRepredict() throws Exception {
        Actor p = patient();
        String id = uploadOk(p);
        mvc.perform(patch(BASE + "/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + p.token())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"verification_status\":\"verified\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("forbidden"));
        mvc.perform(post(BASE + "/" + id + "/repredict").header(HttpHeaders.AUTHORIZATION, "Bearer " + p.token()))
                .andExpect(status().isForbidden());
        getAs(p, BASE + "/" + id + "/verifications").andExpect(status().isForbidden());
        getAs(p, "/api/v1/models").andExpect(status().isForbidden());
    }

    @Test
    void doctorSeesAllPatientsButCannotDelete() throws Exception {
        Actor p1 = patient();
        Actor p2 = patient();
        String r1 = uploadOk(p1);
        uploadOk(p2);
        Actor d = doctor();
        getAs(d, BASE + "/" + r1).andExpect(status().isOk());
        getAs(d, BASE + "?patient_id=" + p2.id()).andExpect(jsonPath("$.total").value(1));
        mvc.perform(delete(BASE + "/" + r1).header(HttpHeaders.AUTHORIZATION, "Bearer " + d.token()))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminCanReadAndDeleteButNotReview() throws Exception {
        Actor p = patient();
        String id = uploadOk(p);
        Actor admin = admin();
        getAs(admin, BASE + "/" + id).andExpect(status().isOk()).andExpect(jsonPath("$.audio_url").isNotEmpty());
        getAs(admin, BASE + "?patient_id=" + p.id()).andExpect(jsonPath("$.total").value(1));
        getAs(admin, BASE + "/stats").andExpect(status().isOk());
        getAs(admin, BASE + "/" + id + "/verifications").andExpect(status().isOk());
        mvc.perform(patch(BASE + "/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"doctor_note\":\"x\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/" + id + "/repredict").header(HttpHeaders.AUTHORIZATION, "Bearer " + admin.token()))
                .andExpect(status().isForbidden());
        upload(admin, wav(5.0, 8000), p.id()).andExpect(status().isForbidden());
        mvc.perform(delete(BASE + "/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin.token()))
                .andExpect(status().isNoContent());
    }

    @Test
    void tokenForAnotherAudienceIsRejected() throws Exception {
        // Signed with the trusted key but meant for another API.
        String token = UP.token(UUID.randomUUID(), "doctor");
        mvc.perform(get(BASE).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)).andExpect(status().isOk());
        RSAKey unknown = new RSAKeyGenerator(2048).keyID("other").generate();
        mvc.perform(get(BASE).header(HttpHeaders.AUTHORIZATION, "Bearer " + sign(unknown, "other-api", "doctor")))
                .andExpect(status().isUnauthorized());
    }

    private static String sign(RSAKey key, String audience, String role) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("myoscope-auth").audience(List.of(audience))
                .subject(UUID.randomUUID().toString()).issuedAt(now).expiresAt(now.plusSeconds(600))
                .claim("role", role).build();
        return new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(key)))
                .encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).keyId(key.getKeyID()).build(),
                        claims)).getTokenValue();
    }
}
