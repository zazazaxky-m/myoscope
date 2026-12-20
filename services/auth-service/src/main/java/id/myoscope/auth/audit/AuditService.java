package id.myoscope.auth.audit;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.databind.json.JsonMapper;

/**
 * Appends rows to {@code auth_audit_logs} inside the caller's transaction. Metadata holds ids
 * and field names only, never passwords, tokens or the values of personal fields.
 */
@Service
public class AuditService {

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public AuditService(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public void record(Actor actor, String action, UUID targetUserId, Map<String, ?> metadata) {
        jdbc.sql("""
                        insert into auth_audit_logs
                            (actor_id, actor_role, action, target_user_id, request_id, ip, metadata)
                        values (:actorId, :actorRole, :action, :target, :requestId, cast(:ip as inet), cast(:metadata as jsonb))
                        """)
                .param("actorId", actor == null ? null : actor.id())
                .param("actorRole", actor == null ? null : actor.role())
                .param("action", action)
                .param("target", targetUserId)
                .param("requestId", MDC.get("request_id"))
                .param("ip", clientIp())
                .param("metadata", json.writeValueAsString(metadata == null ? Map.of() : metadata))
                .update();
    }

    private static String clientIp() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            HttpServletRequest request = attrs.getRequest();
            // With server.forward-headers-strategy=native, Tomcat resolves X-Forwarded-For from
            // trusted internal proxies (the gateway) into the remote address.
            return request.getRemoteAddr();
        }
        return null;
    }

    public record Actor(UUID id, String role) {}
}
