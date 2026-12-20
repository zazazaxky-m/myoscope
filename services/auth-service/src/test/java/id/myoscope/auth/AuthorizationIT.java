package id.myoscope.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import id.myoscope.auth.security.JwtKeyManager;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** Role checks and token validation. */
class AuthorizationIT extends IntegrationTest {

    @Autowired
    JwtKeyManager keys;

    @Test
    void noTokenIs401() throws Exception {
        mvc.perform(get(BASE + "/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("unauthorized"));
        mvc.perform(get(BASE + "/patients")).andExpect(status().isUnauthorized());
        mvc.perform(get(BASE + "/admin/doctors")).andExpect(status().isUnauthorized());
    }

    @Test
    void patientCannotUseDirectoryOrAdmin() throws Exception {
        String email = uniqueEmail("p");
        registerPatient(email);
        String token = login(email, PASSWORD);
        getWith(BASE + "/patients", token)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("forbidden"));
        getWith(BASE + "/admin/patients", token).andExpect(status().isForbidden());
        postJson(BASE + "/admin/doctors", """
                {"email":"x@example.test","password":"%s","full_name":"x"}""".formatted(PASSWORD), token)
                .andExpect(status().isForbidden());
    }

    @Test
    void doctorCanReadPatientDirectoryButNotAdmin() throws Exception {
        String patientId = registerPatient(uniqueEmail("dirp"));
        String doctorEmail = uniqueEmail("dird");
        createDoctor(doctorEmail);
        String token = login(doctorEmail, PASSWORD);
        getWith(BASE + "/patients/" + patientId, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("patient"));
        getWith(BASE + "/patients?ids=" + patientId, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1));
        getWith(BASE + "/admin/doctors", token).andExpect(status().isForbidden());
    }

    @Test
    void directoryDoesNotReturnDoctorsAsPatients() throws Exception {
        String doctorEmail = uniqueEmail("notpatient");
        String doctorId = createDoctor(doctorEmail);
        getWith(BASE + "/patients/" + doctorId, adminToken()).andExpect(status().isNotFound());
    }

    @Test
    void tamperedOrForeignTokensAreRejected() throws Exception {
        String email = uniqueEmail("tamper");
        registerPatient(email);
        String token = login(email, PASSWORD);
        // Flip the role claim without re-signing.
        String[] parts = token.split("\\.");
        String payload = new String(java.util.Base64.getUrlDecoder().decode(parts[1]))
                .replace("\"patient\"", "\"admin\"");
        String forged = parts[0] + "." + java.util.Base64.getUrlEncoder().withoutPadding()
                .encodeToString(payload.getBytes()) + "." + parts[2];
        getWith(BASE + "/admin/doctors", forged).andExpect(status().isUnauthorized());

        // Valid signature from a different key.
        RSAKey other = new RSAKeyGenerator(2048).keyID("attacker").generate();
        getWith(BASE + "/me", sign(other, claims("myoscope-auth", "myoscope-api", Instant.now().plusSeconds(60))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void wrongIssuerAudienceOrExpiryAreRejected() throws Exception {
        RSAKey ours = keys.signingKey();
        getWith(BASE + "/me", sign(ours, claims("someone-else", "myoscope-api", Instant.now().plusSeconds(60))))
                .andExpect(status().isUnauthorized());
        getWith(BASE + "/me", sign(ours, claims("myoscope-auth", "other-api", Instant.now().plusSeconds(60))))
                .andExpect(status().isUnauthorized());
        getWith(BASE + "/me", sign(ours, claims("myoscope-auth", "myoscope-api", Instant.now().minusSeconds(300))))
                .andExpect(status().isUnauthorized());
        // Control: correct claims are accepted (user must exist for /me, so use the admin).
        getWith(BASE + "/me", adminToken()).andExpect(status().isOk());
    }

    @Test
    void unknownRouteIsDenied() throws Exception {
        mvc.perform(get(BASE + "/does-not-exist").header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken()))
                .andExpect(status().isForbidden());
    }

    private static JwtClaimsSet claims(String issuer, String audience, Instant expiresAt) {
        Instant issued = expiresAt.minusSeconds(900);
        return JwtClaimsSet.builder()
                .issuer(issuer)
                .audience(List.of(audience))
                .subject(UUID.randomUUID().toString())
                .issuedAt(issued)
                .notBefore(issued)
                .expiresAt(expiresAt)
                .claim("role", "admin")
                .build();
    }

    private static String sign(RSAKey key, JwtClaimsSet claims) {
        NimbusJwtEncoder encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(key)));
        JwsHeader header = JwsHeader.with(SignatureAlgorithm.RS256).keyId(key.getKeyID()).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }
}
