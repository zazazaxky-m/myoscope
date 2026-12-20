package id.myoscope.auth.token;

import id.myoscope.auth.config.MyoscopeProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Opaque refresh tokens with rotation and reuse detection: every refresh revokes the presented
 * token and issues a new one in the same family; presenting an already-rotated token revokes
 * the whole family (the token was probably stolen).
 */
@Service
public class RefreshTokenService {

    public static final String LOGOUT = "logout";
    public static final String ROTATED = "rotated";
    public static final String REUSE_DETECTED = "reuse_detected";
    public static final String DEACTIVATED = "deactivated";
    public static final String PASSWORD_CHANGED = "password_changed";

    private static final SecureRandom RANDOM = new SecureRandom();

    private final RefreshTokenRepository repository;
    private final MyoscopeProperties.Jwt config;

    public RefreshTokenService(RefreshTokenRepository repository, MyoscopeProperties properties) {
        this.repository = repository;
        this.config = properties.jwt();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Issued issue(UUID userId, UUID familyId) {
        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        String value = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        Instant now = Instant.now();
        RefreshToken token = new RefreshToken(
                userId, familyId == null ? UUID.randomUUID() : familyId, hash(value), now,
                now.plus(config.refreshTokenTtl()));
        repository.save(token);
        return new Issued(token, value, config.refreshTokenTtl().toSeconds());
    }

    /** Looks up a presented token under a row lock. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<RefreshToken> findForUpdate(String value) {
        if (value == null || value.isBlank() || value.length() > 200) {
            return Optional.empty();
        }
        return repository.findByHashForUpdate(hash(value));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void revokeFamily(UUID familyId, String reason) {
        repository.revokeFamily(familyId, reason, Instant.now());
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void revokeAllForUser(UUID userId, String reason) {
        repository.revokeAllForUser(userId, reason, Instant.now());
    }

    static byte[] hash(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public record Issued(RefreshToken token, String value, long expiresInSeconds) {}
}
