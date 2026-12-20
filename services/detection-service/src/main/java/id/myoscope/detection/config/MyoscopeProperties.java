package id.myoscope.detection.config;

import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Configuration under {@code myoscope.*}; every value comes from an environment variable. */
@ConfigurationProperties(prefix = "myoscope")
public record MyoscopeProperties(Jwt jwt, Auth auth, Ml ml, Storage storage, Audio audio, Worker worker) {

    public record Jwt(String issuer, String audience, String jwksUri) {}

    public record Auth(URI baseUrl) {}

    public record Ml(URI baseUrl, Duration connectTimeout, Duration readTimeout) {}

    /** S3-compatible object storage (SeaweedFS by default). */
    public record Storage(
            URI endpoint,
            // Base URL clients use to fetch presigned audio (the gateway).
            URI publicEndpoint,
            String region,
            String accessKey,
            String secretKey,
            String bucket,
            Duration presignTtl) {}

    public record Audio(long maxBytes, double minDurationSec, double maxDurationSec, Duration ffmpegTimeout) {}

    public record Worker(
            boolean enabled,
            Duration pollInterval,
            int batchSize,
            int maxAttempts,
            Duration baseBackoff,
            Duration maxBackoff,
            Duration staleAfter) {}
}
