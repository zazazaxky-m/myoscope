package id.myoscope.detection.security;

import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;

/** The authenticated caller, taken from the verified access token. */
public record Principal(UUID id, String role, String bearerToken) {

    public static final String PATIENT = "patient";
    public static final String DOCTOR = "doctor";
    public static final String ADMIN = "admin";

    public static Principal of(Jwt jwt) {
        return new Principal(UUID.fromString(jwt.getSubject()), jwt.getClaimAsString("role"), jwt.getTokenValue());
    }

    public boolean isPatient() {
        return PATIENT.equals(role);
    }

    public boolean isDoctor() {
        return DOCTOR.equals(role);
    }

    public boolean isAdmin() {
        return ADMIN.equals(role);
    }
}
