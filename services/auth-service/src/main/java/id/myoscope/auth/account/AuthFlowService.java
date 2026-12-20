package id.myoscope.auth.account;

import id.myoscope.auth.api.Dtos.TokenResponse;
import id.myoscope.auth.audit.AuditService;
import id.myoscope.auth.audit.AuditService.Actor;
import id.myoscope.auth.config.MyoscopeProperties;
import id.myoscope.auth.security.AccessTokenService;
import id.myoscope.auth.token.RefreshToken;
import id.myoscope.auth.token.RefreshTokenService;
import id.myoscope.auth.user.User;
import id.myoscope.auth.user.UserRepository;
import id.myoscope.auth.web.ApiException;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Login, token refresh (rotation + reuse detection) and logout. */
@Service
public class AuthFlowService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AccessTokenService accessTokens;
    private final RefreshTokenService refreshTokens;
    private final AuditService audit;
    private final MyoscopeProperties.Lockout lockout;
    /** Verified against when the e-mail is unknown, so response time does not reveal accounts. */
    private final String dummyHash;

    public AuthFlowService(UserRepository users, PasswordEncoder passwordEncoder, AccessTokenService accessTokens,
                           RefreshTokenService refreshTokens, AuditService audit, MyoscopeProperties properties) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.accessTokens = accessTokens;
        this.refreshTokens = refreshTokens;
        this.audit = audit;
        this.lockout = properties.lockout();
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    /** Failed attempts must be committed even though the call ends in an error. */
    @Transactional(noRollbackFor = ApiException.class)
    public Session login(String email, String password, boolean cookieTransport) {
        Instant now = Instant.now();
        Optional<User> found = users.findByEmail(User.normalizeEmail(email));
        if (found.isEmpty()) {
            passwordEncoder.matches(password, dummyHash);
            audit.record(null, "auth.login_failed", null, Map.of("reason", "unknown_account"));
            throw invalidCredentials();
        }
        User user = found.get();
        if (!user.isActive()) {
            passwordEncoder.matches(password, dummyHash);
            audit.record(null, "auth.login_failed", user.getId(), Map.of("reason", "inactive"));
            throw invalidCredentials();
        }
        if (user.isLocked(now)) {
            passwordEncoder.matches(password, dummyHash);
            audit.record(null, "auth.login_failed", user.getId(), Map.of("reason", "locked"));
            throw invalidCredentials();
        }
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            user.recordFailedLogin(lockout.maxFailedAttempts(), now.plus(lockout.duration()));
            users.save(user);
            boolean lockedNow = user.isLocked(now);
            audit.record(null, lockedNow ? "auth.account_locked" : "auth.login_failed", user.getId(),
                    Map.of("reason", "bad_password"));
            throw invalidCredentials();
        }
        user.recordSuccessfulLogin(now);
        users.save(user);
        audit.record(new Actor(user.getId(), user.getRole().code()), "auth.login_succeeded", user.getId(),
                Map.of("refresh_transport", cookieTransport ? "cookie" : "body"));
        return tokens(user, refreshTokens.issue(user.getId(), null), cookieTransport);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public Session refresh(String presented, boolean cookieTransport) {
        Instant now = Instant.now();
        RefreshToken token = refreshTokens.findForUpdate(presented).orElseThrow(AuthFlowService::invalidRefresh);
        if (token.isRevoked()) {
            if (RefreshTokenService.ROTATED.equals(token.getRevokedReason())) {
                refreshTokens.revokeFamily(token.getFamilyId(), RefreshTokenService.REUSE_DETECTED);
                audit.record(null, "auth.refresh_token_reuse_detected", token.getUserId(),
                        Map.of("family_id", token.getFamilyId().toString()));
            }
            throw invalidRefresh();
        }
        if (token.isExpired(now)) {
            throw invalidRefresh();
        }
        User user = users.findById(token.getUserId()).filter(User::isActive).orElseThrow(AuthFlowService::invalidRefresh);
        RefreshTokenService.Issued next = refreshTokens.issue(user.getId(), token.getFamilyId());
        token.revoke(RefreshTokenService.ROTATED, now);
        token.setReplacedById(next.token().getId());
        return tokens(user, next, cookieTransport);
    }

    @Transactional
    public void logout(String presented) {
        refreshTokens.findForUpdate(presented).ifPresent(token -> {
            if (!token.isRevoked()) {
                token.revoke(RefreshTokenService.LOGOUT, Instant.now());
                audit.record(null, "auth.logout", token.getUserId(), Map.of());
            }
        });
    }

    private Session tokens(User user, RefreshTokenService.Issued refresh, boolean cookieTransport) {
        AccessTokenService.IssuedToken access = accessTokens.issue(user);
        TokenResponse body = new TokenResponse(access.value(), "Bearer", access.expiresInSeconds(),
                cookieTransport ? null : refresh.value(), refresh.expiresInSeconds(), UserMapper.toOut(user));
        return new Session(body, cookieTransport ? refresh.value() : null, refresh.expiresInSeconds());
    }

    /** Response body plus, for cookie transport, the refresh token to put in the Set-Cookie header. */
    public record Session(TokenResponse body, String cookieValue, long cookieMaxAgeSeconds) {}

    private static ApiException invalidCredentials() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "invalid_credentials",
                "E-mail or password is incorrect, or the account is temporarily locked.");
    }

    private static ApiException invalidRefresh() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "refresh_token_invalid",
                "The refresh token is invalid, expired or revoked. Log in again.");
    }
}
