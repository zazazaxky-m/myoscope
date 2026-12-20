package id.myoscope.auth.api;

import id.myoscope.auth.audit.AuditService.Actor;
import id.myoscope.auth.security.AccessTokenService;
import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;

final class CurrentUser {

    private CurrentUser() {}

    static UUID id(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }

    static Actor actor(Jwt jwt) {
        return new Actor(id(jwt), jwt.getClaimAsString(AccessTokenService.ROLE_CLAIM));
    }
}
