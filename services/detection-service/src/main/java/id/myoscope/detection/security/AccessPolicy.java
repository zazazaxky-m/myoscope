package id.myoscope.detection.security;

import id.myoscope.detection.store.Rows;
import id.myoscope.detection.web.ApiException;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Every data-access rule of detection-service lives here (user decisions 2026-12-20):
 * patients see only their own recordings; doctors see all patients; admins can read everything
 * but cannot verify, annotate or re-predict. Changing to "doctors see assigned patients only"
 * means changing {@link #canView} and {@link #listScope}.
 */
@Component
public class AccessPolicy {

    public boolean canView(Principal p, Rows.Detection d) {
        return switch (p.role()) {
            case Principal.PATIENT -> d.patientId().equals(p.id());
            case Principal.DOCTOR, Principal.ADMIN -> true;
            default -> false;
        };
    }

    /** Returns the detection if visible; otherwise 404, so others' records are not revealed. */
    public Rows.Detection requireView(Principal p, Rows.Detection d) {
        if (d == null || !canView(p, d)) {
            throw ApiException.notFound("Detection");
        }
        return d;
    }

    /**
     * The patient filter a list/stats request is allowed to use. Patients are always limited to
     * themselves and may not ask for someone else.
     */
    public UUID listScope(Principal p, UUID requestedPatientId) {
        if (p.isPatient()) {
            if (requestedPatientId != null && !requestedPatientId.equals(p.id())) {
                throw ApiException.forbidden("Patients can only list their own recordings.");
            }
            return p.id();
        }
        return requestedPatientId;
    }

    public void requireDoctor(Principal p) {
        if (!p.isDoctor()) {
            throw ApiException.forbidden("Only doctors can do this.");
        }
    }

    public void requireCanDelete(Principal p, Rows.Detection d) {
        boolean ownPatient = p.isPatient() && d.patientId().equals(p.id());
        if (!ownPatient && !p.isAdmin()) {
            throw ApiException.forbidden("Only the patient or an admin can delete a recording.");
        }
    }

    public boolean canSeeVerificationHistory(Principal p) {
        return p.isDoctor() || p.isAdmin();
    }
}
