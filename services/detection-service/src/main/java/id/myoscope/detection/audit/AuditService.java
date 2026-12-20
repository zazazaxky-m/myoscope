package id.myoscope.detection.audit;

import id.myoscope.detection.security.Principal;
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
 * Records who viewed or changed health data. Rows are written in the caller's transaction and
 * hold ids, filters and field names only: never note text, audio or personal fields.
 */
@Service
public class AuditService {

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public AuditService(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** {@code actor} is null for system actions (the prediction worker). */
    public void record(Principal actor, String action, UUID detectionId, UUID patientId, Map<String, ?> metadata) {
        jdbc.sql("""
                        insert into audit_logs (actor_id, actor_role, action, detection_id, patient_id, request_id, ip, metadata)
                        values (:actorId, :actorRole, :action, :detectionId, :patientId, :requestId, cast(:ip as inet),
                                cast(:metadata as jsonb))""")
                .param("actorId", actor == null ? null : actor.id())
                .param("actorRole", actor == null ? "system" : actor.role())
                .param("action", action)
                .param("detectionId", detectionId)
                .param("patientId", patientId)
                .param("requestId", MDC.get("request_id"))
                .param("ip", clientIp())
                .param("metadata", json.writeValueAsString(metadata == null ? Map.of() : metadata))
                .update();
    }

    private static String clientIp() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            HttpServletRequest request = attrs.getRequest();
            return request.getRemoteAddr();
        }
        return null;
    }
}
