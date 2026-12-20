package id.myoscope.auth.config;

import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Configuration under {@code myoscope.*}; every value comes from an environment variable. */
@ConfigurationProperties(prefix = "myoscope")
public record MyoscopeProperties(
        Jwt jwt, RefreshCookie refreshCookie, Lockout lockout, Consent consent, InitialAdmin initialAdmin) {

    public record Jwt(
            String issuer,
            String audience,
            Duration accessTokenTtl,
            Duration refreshTokenTtl,
            Path privateKeyPath,
            boolean generateIfMissing,
            List<Path> previousPublicKeyPaths) {

        public Jwt {
            previousPublicKeyPaths = previousPublicKeyPaths == null ? List.of() : previousPublicKeyPaths;
        }
    }

    public record RefreshCookie(String name, boolean secure) {}

    public record Lockout(int maxFailedAttempts, Duration duration) {}

    public record Consent(String policyVersion) {}

    public record InitialAdmin(String email, String password, String fullName) {}
}
