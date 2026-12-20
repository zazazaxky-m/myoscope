package id.myoscope.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import id.myoscope.auth.account.PasswordPolicy;
import id.myoscope.auth.config.MyoscopeProperties;
import id.myoscope.auth.security.JwtKeyManager;
import id.myoscope.auth.web.ApiException;
import id.myoscope.auth.web.Naming;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Pure unit tests (no Spring context, no database). */
class UnitTests {

    @Test
    void passwordPolicy() {
        assertThatCode(() -> PasswordPolicy.check("password", "Jantung-Sehat-2026", "budi@example.com"))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> PasswordPolicy.check("password", "short", null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> PasswordPolicy.check("password", "1234567890", null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> PasswordPolicy.check("password", "aaaaaaaaaaaa", null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> PasswordPolicy.check("password", "budisantoso-99", "budisantoso@example.com"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> PasswordPolicy.check("password", "x".repeat(129), null)).isInstanceOf(ApiException.class);
    }

    @Test
    void snakeCase() {
        assertThat(Naming.snake("fullName")).isEqualTo("full_name");
        assertThat(Naming.snake("consents.healthDataProcessing")).isEqualTo("consents.health_data_processing");
        assertThat(Naming.snake("email")).isEqualTo("email");
    }

    @Test
    void keyIsGeneratedOnceWithPrivatePermissionsAndReloaded(@TempDir Path dir) throws Exception {
        Path keyPath = dir.resolve("keys/jwt.pem");
        MyoscopeProperties props = props(keyPath, true);
        JwtKeyManager first = new JwtKeyManager(props);
        assertThat(Files.readString(keyPath)).startsWith("-----BEGIN PRIVATE KEY-----");
        assertThat(Files.getPosixFilePermissions(keyPath))
                .containsExactlyInAnyOrder(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE);
        JwtKeyManager second = new JwtKeyManager(props);
        assertThat(second.signingKey().getKeyID()).isEqualTo(first.signingKey().getKeyID());
        assertThat(first.publicKey().getModulus().bitLength()).isEqualTo(3072);
        assertThat(first.publicJwkSet().getKeys()).hasSize(1);
        assertThat(first.publicJwkSet().getKeys().getFirst().isPrivate()).isFalse();
    }

    @Test
    void missingKeyFailsWhenGenerationDisabled(@TempDir Path dir) {
        assertThatThrownBy(() -> new JwtKeyManager(props(dir.resolve("none.pem"), false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_GENERATE_KEY_IF_MISSING");
    }

    private static MyoscopeProperties props(Path keyPath, boolean generate) {
        return new MyoscopeProperties(
                new MyoscopeProperties.Jwt("iss", "aud", Duration.ofMinutes(15), Duration.ofDays(7), keyPath,
                        generate, List.of()),
                new MyoscopeProperties.RefreshCookie("c", true),
                new MyoscopeProperties.Lockout(5, Duration.ofMinutes(15)),
                new MyoscopeProperties.Consent("v"),
                new MyoscopeProperties.InitialAdmin(null, null, null));
    }
}
