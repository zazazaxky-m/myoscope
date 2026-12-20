package id.myoscope.detection;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/**
 * One in-process HTTP server standing in for auth-service (JWKS + patient directory) and ml-service.
 * Tests switch the ML behaviour to simulate an outage, a rejection or a new model.
 */
public final class FakeUpstreams {

    public enum MlMode { OK, DOWN, REJECT, NEW_LABEL }

    private static final FakeUpstreams INSTANCE = new FakeUpstreams();

    private final HttpServer server;
    private final RSAKey key;
    final AtomicReference<MlMode> mlMode = new AtomicReference<>(MlMode.OK);
    final AtomicInteger predictCalls = new AtomicInteger();
    final AtomicReference<String> lastPredictFilename = new AtomicReference<>();
    final AtomicReference<String> lastPredictUpgradeHeader = new AtomicReference<>();
    final Set<UUID> knownPatients = ConcurrentHashMap.newKeySet();

    private FakeUpstreams() {
        try {
            key = new RSAKeyGenerator(2048).keyID("test-key").generate();
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (IOException | JOSEException e) {
            throw new IllegalStateException(e);
        }
        server.createContext("/jwks.json", ex -> send(ex, 200, new JWKSet(key.toPublicJWK()).toString()));
        server.createContext("/api/v1/auth/patients/", this::patient);
        server.createContext("/v1/predict", this::predict);
        server.createContext("/v1/models", ex -> send(ex, 200, """
                {"active_model":"fake-v1","deployment_purpose":"research","models":[{"name":"fake-v1","version":"9.9.9",
                 "labels":["normal","abnormal","poor_quality","murmur_suspected"],"license":"MIT",
                 "commercial_use_allowed":true,"sample_rate":16000,"active":true,"state":"ready"}]}"""));
        server.start();
    }

    public static FakeUpstreams get() {
        return INSTANCE;
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    public String token(UUID userId, String role) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("myoscope-auth")
                .audience(List.of("myoscope-api"))
                .subject(userId.toString())
                .issuedAt(now)
                .notBefore(now)
                .expiresAt(now.plusSeconds(900))
                .claim("role", role)
                .build();
        return new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(key)))
                .encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).keyId(key.getKeyID()).build(),
                        claims))
                .getTokenValue();
    }

    private void patient(HttpExchange ex) throws IOException {
        String auth = ex.getRequestHeaders().getFirst("Authorization");
        if (auth == null || !auth.startsWith("Bearer ")) {
            send(ex, 401, "{}");
            return;
        }
        String id = ex.getRequestURI().getPath().substring("/api/v1/auth/patients/".length());
        boolean known = knownPatients.stream().anyMatch(u -> u.toString().equals(id));
        send(ex, known ? 200 : 404, known ? "{\"id\":\"" + id + "\",\"role\":\"patient\"}" : "{\"code\":\"not_found\"}");
    }

    private void predict(HttpExchange ex) throws IOException {
        predictCalls.incrementAndGet();
        byte[] body = ex.getRequestBody().readAllBytes();
        String head = new String(body, 0, Math.min(body.length, 400), StandardCharsets.ISO_8859_1);
        int i = head.indexOf("filename=\"");
        lastPredictFilename.set(i < 0 ? null : head.substring(i + 10, head.indexOf('"', i + 10)));
        lastPredictUpgradeHeader.set(ex.getRequestHeaders().getFirst("Upgrade"));
        // Behave like the real ml-service: a multipart part named "file" holding the audio is required.
        String all = new String(body, StandardCharsets.ISO_8859_1);
        String contentType = String.valueOf(ex.getRequestHeaders().getFirst("Content-Type"));
        if (!contentType.startsWith("multipart/form-data") || !all.contains("name=\"file\"") || !all.contains("RIFF")) {
            send(ex, 422, "{\"code\":\"validation_error\"}");
            return;
        }
        switch (mlMode.get()) {
            case DOWN -> send(ex, 503, "{\"code\":\"model_not_ready\"}");
            case REJECT -> send(ex, 422, """
                    {"type":"urn:myoscope:problem:audio_not_decodable","status":422,"code":"audio_not_decodable"}""");
            case NEW_LABEL -> send(ex, 200, """
                    {"label":"murmur_suspected","probabilities":{"normal":0.1,"murmur_suspected":0.9},
                     "windows":[{"index":0,"start_sec":0.0,"end_sec":5.0,"label":"murmur_suspected",
                                 "probabilities":{"normal":0.1,"murmur_suspected":0.9}}],
                     "model_name":"murmur-v2","model_version":"2.0.0","model_revision":null,"inference_ms":12,
                     "audio":{"duration_sec":5.0,"sample_rate_hz":8000,"channels":1,"container":"wav","codec":"PCM_16"}}""");
            case OK -> send(ex, 200, """
                    {"label":"abnormal","probabilities":{"normal":0.2,"abnormal":0.7,"poor_quality":0.1},
                     "windows":[{"index":0,"start_sec":0.0,"end_sec":5.0,"label":"abnormal",
                                 "probabilities":{"normal":0.2,"abnormal":0.7,"poor_quality":0.1}}],
                     "model_name":"fake-v1","model_version":"9.9.9","model_revision":"abc123","inference_ms":42,
                     "audio":{"duration_sec":5.0,"sample_rate_hz":8000,"channels":1,"container":"wav","codec":"PCM_16"}}""");
        }
    }

    private static void send(HttpExchange ex, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", status >= 400 ? "application/problem+json" : "application/json");
        ex.sendResponseHeaders(status, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }
}
