package id.myoscope.auth.account;

import id.myoscope.auth.api.Dtos.ConsentsIn;
import id.myoscope.auth.api.Dtos.CreateDoctorRequest;
import id.myoscope.auth.api.Dtos.CreatePatientRequest;
import id.myoscope.auth.api.Dtos.PageOut;
import id.myoscope.auth.api.Dtos.RegisterRequest;
import id.myoscope.auth.api.Dtos.UpdateDoctorRequest;
import id.myoscope.auth.api.Dtos.UpdateMeRequest;
import id.myoscope.auth.api.Dtos.UpdatePatientRequest;
import id.myoscope.auth.api.Dtos.UserOut;
import id.myoscope.auth.audit.AuditService;
import id.myoscope.auth.audit.AuditService.Actor;
import id.myoscope.auth.config.MyoscopeProperties;
import id.myoscope.auth.consent.Consent;
import id.myoscope.auth.consent.ConsentRepository;
import id.myoscope.auth.token.RefreshTokenService;
import id.myoscope.auth.user.DoctorProfile;
import id.myoscope.auth.user.PatientProfile;
import id.myoscope.auth.user.Role;
import id.myoscope.auth.user.User;
import id.myoscope.auth.user.UserRepository;
import id.myoscope.auth.user.UserSpecs;
import id.myoscope.auth.web.ApiException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Account lifecycle: registration, admin management of doctors and patients, own profile. */
@Service
public class AccountService {

    private final UserRepository users;
    private final ConsentRepository consents;
    private final PasswordEncoder passwordEncoder;
    private final RefreshTokenService refreshTokens;
    private final AuditService audit;
    private final String policyVersion;

    public AccountService(UserRepository users, ConsentRepository consents, PasswordEncoder passwordEncoder,
                          RefreshTokenService refreshTokens, AuditService audit, MyoscopeProperties properties) {
        this.users = users;
        this.consents = consents;
        this.passwordEncoder = passwordEncoder;
        this.refreshTokens = refreshTokens;
        this.audit = audit;
        this.policyVersion = properties.consent().policyVersion();
    }

    // ------------------------------------------------------------------ registration / creation

    @Transactional
    public UserOut registerPatient(RegisterRequest req) {
        User user = createPatient(req.email(), req.password(), req.fullName(), req.phone(),
                req.dateOfBirth(), req.sex(), req.consents());
        audit.record(new Actor(user.getId(), Role.PATIENT.code()), "user.registered", user.getId(),
                Map.of("role", "patient", "consents", consentPurposes(req.consents())));
        return UserMapper.toOut(user);
    }

    @Transactional
    public UserOut adminCreatePatient(Actor admin, CreatePatientRequest req) {
        User user = createPatient(req.email(), req.password(), req.fullName(), req.phone(),
                req.dateOfBirth(), req.sex(), req.consents());
        audit.record(admin, "user.created", user.getId(),
                Map.of("role", "patient", "consents", consentPurposes(req.consents())));
        return UserMapper.toOut(user);
    }

    @Transactional
    public UserOut adminCreateDoctor(Actor admin, CreateDoctorRequest req) {
        String email = User.normalizeEmail(req.email());
        ensureEmailFree(email);
        PasswordPolicy.check("password", req.password(), email);
        User user = new User(email, passwordEncoder.encode(req.password()), Role.DOCTOR, req.fullName(),
                blankToNull(req.phone()));
        user.attachDoctorProfile(new DoctorProfile(user, blankToNull(req.strNumber()),
                blankToNull(req.specialization()), blankToNull(req.institution())));
        saveUnique(user);
        audit.record(admin, "user.created", user.getId(), Map.of("role", "doctor"));
        return UserMapper.toOut(user);
    }

    /** Creates the first admin from configuration; returns false if an active admin already exists. */
    @Transactional
    public boolean createInitialAdmin(String email, String password, String fullName) {
        if (users.existsByRoleAndActiveTrue(Role.ADMIN)) {
            return false;
        }
        String normalized = User.normalizeEmail(email);
        ensureEmailFree(normalized);
        PasswordPolicy.check("INITIAL_ADMIN_PASSWORD", password, normalized);
        User admin = new User(normalized, passwordEncoder.encode(password), Role.ADMIN, fullName, null);
        saveUnique(admin);
        audit.record(null, "user.created", admin.getId(), Map.of("role", "admin", "source", "initial_admin"));
        return true;
    }

    private User createPatient(String rawEmail, String password, String fullName, String phone,
                               java.time.LocalDate dob, String sex, ConsentsIn consentsIn) {
        if (!Boolean.TRUE.equals(consentsIn.healthDataProcessing())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "consent_required",
                    "Consent to health data processing is required.",
                    List.of(new ApiException.FieldError("consents.health_data_processing", "must be true")));
        }
        String email = User.normalizeEmail(rawEmail);
        ensureEmailFree(email);
        PasswordPolicy.check("password", password, email);
        User user = new User(email, passwordEncoder.encode(password), Role.PATIENT, fullName, blankToNull(phone));
        user.attachPatientProfile(new PatientProfile(user, dob, sex));
        saveUnique(user);
        Instant now = Instant.now();
        consents.save(new Consent(user.getId(), Consent.HEALTH_DATA_PROCESSING, policyVersion, now));
        if (Boolean.TRUE.equals(consentsIn.researchParticipation())) {
            consents.save(new Consent(user.getId(), Consent.RESEARCH_PARTICIPATION, policyVersion, now));
        }
        return user;
    }

    // ------------------------------------------------------------------ own profile

    @Transactional(readOnly = true)
    public UserOut me(UUID userId) {
        User user = users.findById(userId).filter(User::isActive)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized", "Account not available."));
        return UserMapper.toOut(user, consents.findByUserIdOrderByGrantedAtAsc(userId));
    }

    @Transactional
    public UserOut updateMe(UUID userId, UpdateMeRequest req) {
        User user = users.findById(userId).filter(User::isActive)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized", "Account not available."));
        List<String> changed = new ArrayList<>();
        if (req.fullName() != null) {
            user.setFullName(req.fullName());
            changed.add("full_name");
        }
        if (req.phone() != null) {
            user.setPhone(blankToNull(req.phone()));
            changed.add("phone");
        }
        if (req.dateOfBirth() != null || req.sex() != null) {
            PatientProfile p = requirePatient(user);
            if (req.dateOfBirth() != null) {
                p.setDateOfBirth(req.dateOfBirth());
                changed.add("date_of_birth");
            }
            if (req.sex() != null) {
                p.setSex(req.sex());
                changed.add("sex");
            }
        }
        if (req.specialization() != null || req.institution() != null) {
            DoctorProfile d = user.getDoctorProfile();
            if (d == null) {
                throw ApiException.validation("specialization", "only doctors have this field");
            }
            if (req.specialization() != null) {
                d.setSpecialization(blankToNull(req.specialization()));
                changed.add("specialization");
            }
            if (req.institution() != null) {
                d.setInstitution(blankToNull(req.institution()));
                changed.add("institution");
            }
        }
        if (req.newPassword() != null) {
            if (req.currentPassword() == null || !passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "current_password_invalid",
                        "The current password is incorrect.",
                        List.of(new ApiException.FieldError("current_password", "is incorrect")));
            }
            PasswordPolicy.check("new_password", req.newPassword(), user.getEmail());
            user.changePassword(passwordEncoder.encode(req.newPassword()));
            refreshTokens.revokeAllForUser(user.getId(), RefreshTokenService.PASSWORD_CHANGED);
            changed.add("password");
        }
        users.save(user);
        audit.record(new Actor(user.getId(), user.getRole().code()), "user.updated", user.getId(),
                Map.of("fields", changed, "by", "self"));
        return UserMapper.toOut(user);
    }

    // ------------------------------------------------------------------ admin updates

    @Transactional
    public UserOut adminUpdateDoctor(Actor admin, UUID id, UpdateDoctorRequest req) {
        User user = find(Role.DOCTOR, id);
        List<String> changed = new ArrayList<>();
        applyCommon(user, req.fullName(), req.phone(), changed);
        DoctorProfile d = user.getDoctorProfile();
        if (req.strNumber() != null) {
            d.setStrNumber(blankToNull(req.strNumber()));
            changed.add("str_number");
        }
        if (req.specialization() != null) {
            d.setSpecialization(blankToNull(req.specialization()));
            changed.add("specialization");
        }
        if (req.institution() != null) {
            d.setInstitution(blankToNull(req.institution()));
            changed.add("institution");
        }
        applyAdminSecurity(admin, user, req.isActive(), req.password(), changed);
        saveUnique(user);
        audit.record(admin, "user.updated", user.getId(), Map.of("fields", changed, "by", "admin"));
        return UserMapper.toOut(user);
    }

    @Transactional
    public UserOut adminUpdatePatient(Actor admin, UUID id, UpdatePatientRequest req) {
        User user = find(Role.PATIENT, id);
        List<String> changed = new ArrayList<>();
        applyCommon(user, req.fullName(), req.phone(), changed);
        PatientProfile p = requirePatient(user);
        if (req.dateOfBirth() != null) {
            p.setDateOfBirth(req.dateOfBirth());
            changed.add("date_of_birth");
        }
        if (req.sex() != null) {
            p.setSex(req.sex());
            changed.add("sex");
        }
        applyAdminSecurity(admin, user, req.isActive(), req.password(), changed);
        users.save(user);
        audit.record(admin, "user.updated", user.getId(), Map.of("fields", changed, "by", "admin"));
        return UserMapper.toOut(user);
    }

    @Transactional
    public void deactivate(Actor admin, Role role, UUID id) {
        User user = find(role, id);
        if (user.isActive()) {
            user.deactivate();
            users.save(user);
            refreshTokens.revokeAllForUser(user.getId(), RefreshTokenService.DEACTIVATED);
            audit.record(admin, "user.deactivated", user.getId(), Map.of("role", role.code()));
        }
    }

    private void applyCommon(User user, String fullName, String phone, List<String> changed) {
        if (fullName != null) {
            user.setFullName(fullName);
            changed.add("full_name");
        }
        if (phone != null) {
            user.setPhone(blankToNull(phone));
            changed.add("phone");
        }
    }

    private void applyAdminSecurity(Actor admin, User user, Boolean isActive, String password, List<String> changed) {
        if (password != null) {
            PasswordPolicy.check("password", password, user.getEmail());
            user.changePassword(passwordEncoder.encode(password));
            refreshTokens.revokeAllForUser(user.getId(), RefreshTokenService.PASSWORD_CHANGED);
            changed.add("password");
        }
        if (isActive != null && isActive != user.isActive()) {
            if (isActive) {
                user.reactivate();
                audit.record(admin, "user.reactivated", user.getId(), Map.of());
            } else {
                user.deactivate();
                refreshTokens.revokeAllForUser(user.getId(), RefreshTokenService.DEACTIVATED);
                audit.record(admin, "user.deactivated", user.getId(), Map.of());
            }
            changed.add("is_active");
        }
    }

    // ------------------------------------------------------------------ queries

    @Transactional(readOnly = true)
    public PageOut<UserOut> list(Role role, String query, Boolean active, Collection<UUID> ids, int limit, int offset) {
        Page<User> page = users.findAll(UserSpecs.filter(role, query, active, ids),
                new OffsetPage(offset, limit, Sort.by(Sort.Order.asc("fullName"), Sort.Order.asc("id"))));
        return new PageOut<>(page.getContent().stream().map(UserMapper::toOut).toList(),
                page.getTotalElements(), limit, offset);
    }

    @Transactional(readOnly = true)
    public UserOut get(Role role, UUID id) {
        return UserMapper.toOut(find(role, id));
    }

    private User find(Role role, UUID id) {
        return users.findById(id).filter(u -> u.getRole() == role)
                .orElseThrow(() -> ApiException.notFound(role == Role.DOCTOR ? "Doctor" : "Patient"));
    }

    // ------------------------------------------------------------------ helpers

    private static PatientProfile requirePatient(User user) {
        if (user.getPatientProfile() == null) {
            throw ApiException.validation("date_of_birth", "only patients have this field");
        }
        return user.getPatientProfile();
    }

    private void ensureEmailFree(String email) {
        if (users.existsByEmail(email)) {
            throw emailTaken();
        }
    }

    private void saveUnique(User user) {
        try {
            users.saveAndFlush(user);
        } catch (DataIntegrityViolationException e) {
            // Concurrent registration with the same e-mail, or a duplicate STR number.
            String message = String.valueOf(e.getMostSpecificCause().getMessage());
            if (message.contains("str_number")) {
                throw new ApiException(HttpStatus.CONFLICT, "str_number_taken", "This STR number is already registered.");
            }
            throw emailTaken();
        }
    }

    private static ApiException emailTaken() {
        return new ApiException(HttpStatus.CONFLICT, "email_taken", "An account with this e-mail already exists.");
    }

    private static List<String> consentPurposes(ConsentsIn c) {
        List<String> out = new ArrayList<>(List.of(Consent.HEALTH_DATA_PROCESSING));
        if (Boolean.TRUE.equals(c.researchParticipation())) {
            out.add(Consent.RESEARCH_PARTICIPATION);
        }
        return out;
    }

    static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
