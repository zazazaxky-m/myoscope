package id.myoscope.detection.ml;

import id.myoscope.detection.config.MyoscopeProperties;
import java.net.http.HttpClient;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.slf4j.MDC;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Client for the internal ml-service. Errors are split into {@link Transient} (retry later: service
 * down, loading, timeout) and {@link Rejected} (the audio can never be processed).
 */
@Component
public class MlClient {

    private static final Pattern LABEL = Pattern.compile("^[a-z][a-z0-9_]{1,63}$");

    private final RestClient http;

    /** Uses Boot's builder so JSON is read with the application's snake_case mapper. */
    public MlClient(MyoscopeProperties properties, RestClient.Builder builder) {
        MyoscopeProperties.Ml config = properties.ml();
        // HTTP/1.1 only: the JDK client otherwise sends 'Upgrade: h2c', which uvicorn does not handle
        // for requests with a body (the multipart file never arrives).
        HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(config.connectTimeout()).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(config.readTimeout());
        this.http = builder.clone().baseUrl(config.baseUrl().toString()).requestFactory(factory).build();
    }

    public MlPrediction predict(byte[] audio) {
        LinkedMultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
        // The file name is irrelevant to ml-service and must not carry personal data.
        form.add("file", new ByteArrayResource(audio) {
            @Override
            public String getFilename() {
                return "recording";
            }
        });
        MlPrediction result;
        try {
            result = http.post().uri("/v1/predict")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .header("X-Request-ID", requestId())
                    .body(form)
                    .retrieve()
                    .body(MlPrediction.class);
        } catch (RestClientResponseException e) {
            int status = e.getStatusCode().value();
            if (status == 422 || status == 413) {
                throw new Rejected(codeFrom(e));
            }
            throw new Transient(status == 503 ? "ml_not_ready" : "ml_error_" + status);
        } catch (ResourceAccessException e) {
            String message = String.valueOf(e.getMessage()).toLowerCase();
            throw new Transient(message.contains("timed out") || message.contains("timeout") ? "ml_timeout"
                    : "ml_unavailable");
        } catch (RestClientException e) {
            throw new Transient("ml_bad_response");
        }
        validate(result);
        return result;
    }

    public Map<String, Object> models() {
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> body = http.get().uri("/v1/models").header("X-Request-ID", requestId())
                    .retrieve().body(Map.class);
            return body;
        } catch (RestClientException e) {
            throw new Transient("ml_unavailable");
        }
    }

    private static void validate(MlPrediction p) {
        if (p == null || p.label() == null || p.probabilities() == null || p.probabilities().isEmpty()
                || !p.probabilities().containsKey(p.label()) || p.modelName() == null || p.modelVersion() == null
                || p.windows() == null) {
            throw new Transient("ml_bad_response");
        }
        for (Map.Entry<String, Double> e : p.probabilities().entrySet()) {
            if (!LABEL.matcher(e.getKey()).matches() || e.getValue() == null || e.getValue() < 0 || e.getValue() > 1) {
                throw new Transient("ml_bad_response");
            }
        }
    }

    private static String codeFrom(RestClientResponseException e) {
        String body = e.getResponseBodyAsString();
        java.util.regex.Matcher m = Pattern.compile("\"code\"\\s*:\\s*\"([a-z_]{1,64})\"").matcher(body);
        return m.find() ? m.group(1) : "audio_rejected";
    }

    private static String requestId() {
        String id = MDC.get("request_id");
        return id == null ? java.util.UUID.randomUUID().toString() : id;
    }

    /** ml-service response (snake_case JSON). */
    public record MlPrediction(
            String label,
            Map<String, Double> probabilities,
            List<Map<String, Object>> windows,
            String modelName,
            String modelVersion,
            String modelRevision,
            Integer inferenceMs) {}

    /** Try again later. */
    public static class Transient extends RuntimeException {
        private final String code;

        public Transient(String code) {
            super(code);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }

    /** The audio will never be accepted; do not retry. */
    public static class Rejected extends RuntimeException {
        private final String code;

        public Rejected(String code) {
            super(code);
            this.code = code;
        }

        public String code() {
            return code;
        }
    }
}
