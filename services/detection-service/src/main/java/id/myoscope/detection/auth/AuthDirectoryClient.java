package id.myoscope.detection.auth;

import id.myoscope.detection.config.MyoscopeProperties;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Asks auth-service whether a patient exists, with the caller's own token (doctors may read the
 * patient directory). Used when a doctor uploads on behalf of a patient.
 */
@Component
public class AuthDirectoryClient {

    private final RestClient http;

    public AuthDirectoryClient(MyoscopeProperties properties, RestClient.Builder builder) {
        // HTTP/1.1 only: the JDK client otherwise sends 'Upgrade: h2c', which uvicorn does not handle
        // for requests with a body (the multipart file never arrives).
        HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(2)).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(5));
        this.http = builder.clone().baseUrl(properties.auth().baseUrl().toString()).requestFactory(factory).build();
    }

    /** @throws Unavailable when auth-service cannot answer */
    public boolean patientExists(UUID patientId, String bearerToken) {
        try {
            http.get().uri("/api/v1/auth/patients/{id}", patientId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + bearerToken)
                    .header("X-Request-ID", MDC.get("request_id") == null ? UUID.randomUUID().toString()
                            : MDC.get("request_id"))
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 404) {
                return false;
            }
            throw new Unavailable();
        } catch (RestClientException e) {
            throw new Unavailable();
        }
    }

    public static class Unavailable extends RuntimeException {
        public Unavailable() {
            super("auth-service unavailable");
        }
    }
}
