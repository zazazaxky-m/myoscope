package id.myoscope.auth.account;

import id.myoscope.auth.api.Dtos.ConsentOut;
import id.myoscope.auth.api.Dtos.DoctorOut;
import id.myoscope.auth.api.Dtos.PatientOut;
import id.myoscope.auth.api.Dtos.UserOut;
import id.myoscope.auth.consent.Consent;
import id.myoscope.auth.user.DoctorProfile;
import id.myoscope.auth.user.PatientProfile;
import id.myoscope.auth.user.User;
import java.util.List;

final class UserMapper {

    private UserMapper() {}

    static UserOut toOut(User u) {
        return toOut(u, null);
    }

    static UserOut toOut(User u, List<Consent> consents) {
        PatientProfile p = u.getPatientProfile();
        DoctorProfile d = u.getDoctorProfile();
        return new UserOut(
                u.getId(),
                u.getEmail(),
                u.getRole().code(),
                u.getFullName(),
                u.getPhone(),
                u.isActive(),
                u.getCreatedAt(),
                u.getLastLoginAt(),
                p == null ? null : new PatientOut(p.getDateOfBirth(), p.getSex()),
                d == null ? null : new DoctorOut(d.getStrNumber(), d.getSpecialization(), d.getInstitution()),
                consents == null ? null : consents.stream()
                        .map(c -> new ConsentOut(c.getPurpose(), c.getPolicyVersion(), c.getGrantedAt(), c.getWithdrawnAt()))
                        .toList());
    }
}
