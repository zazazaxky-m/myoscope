package id.myoscope.auth.api;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Past;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Request and response bodies. JSON field names are snake_case (global Jackson setting). */
public final class Dtos {

    private Dtos() {}

    static final String PHONE = "^\\+?[0-9][0-9 ()-]{5,19}$";
    static final String SEX = "^(male|female)$";

    // ------------------------------------------------------------------ requests

    @Schema(description = "Consents given by the patient (UU PDP).")
    public record ConsentsIn(
            @Schema(description = "Required: processing of health data for this service.", example = "true")
            @NotNull Boolean healthDataProcessing,
            @Schema(description = "Optional: use of de-identified recordings for research.", example = "false")
            Boolean researchParticipation) {}

    @Schema(description = "Patient self-registration.")
    public record RegisterRequest(
            @Schema(example = "pasien@example.com") @NotBlank @Email @Size(max = 254) String email,
            @Schema(example = "Rahasia-Sekali-123", minLength = 10, maxLength = 128)
            @NotBlank @Size(min = 10, max = 128) String password,
            @Schema(example = "Budi Santoso") @NotBlank @Size(max = 200) String fullName,
            @Schema(example = "+6281234567890", nullable = true) @Pattern(regexp = PHONE) String phone,
            @Schema(example = "1980-05-17", nullable = true) @Past LocalDate dateOfBirth,
            @Schema(example = "male", allowableValues = {"male", "female"}, nullable = true)
            @Pattern(regexp = SEX) String sex,
            @NotNull @Valid ConsentsIn consents) {}

    public record LoginRequest(
            @Schema(example = "pasien@example.com") @NotBlank @Size(max = 254) String email,
            @Schema(example = "Rahasia-Sekali-123") @NotBlank @Size(max = 128) String password,
            @Schema(description = "Where to return the refresh token: 'body' for mobile apps, 'cookie' for the "
                    + "web app (HttpOnly, SameSite=Strict, path /api/v1/auth).",
                    allowableValues = {"body", "cookie"}, defaultValue = "body", example = "body")
            @Pattern(regexp = "^(body|cookie)$") String refreshTokenTransport) {

        public boolean useCookie() {
            return "cookie".equals(refreshTokenTransport);
        }
    }

    @Schema(description = "Refresh token in the body (mobile). Web clients send no body; the cookie is used.")
    public record RefreshRequest(
            @Schema(example = "q3Vx8bT2mN0...", nullable = true) @Size(max = 200) String refreshToken) {}

    @Schema(description = "Fields to change on your own account. Omitted fields are left unchanged; "
            + "send an empty string to clear phone. Changing the password requires current_password.")
    public record UpdateMeRequest(
            @Schema(example = "Budi Santoso") @Size(min = 1, max = 200) String fullName,
            @Schema(example = "+6281234567890") @Pattern(regexp = "^$|" + PHONE) String phone,
            @Schema(description = "Patients only.", example = "1980-05-17") @Past LocalDate dateOfBirth,
            @Schema(description = "Patients only.", example = "male") @Pattern(regexp = SEX) String sex,
            @Schema(description = "Doctors only.", example = "Kardiologi") @Size(max = 200) String specialization,
            @Schema(description = "Doctors only.", example = "RS Contoh Sehat") @Size(max = 200) String institution,
            @Schema(example = "Rahasia-Sekali-123") @Size(max = 128) String currentPassword,
            @Schema(example = "Rahasia-Baru-4567") @Size(min = 10, max = 128) String newPassword) {}

    public record CreateDoctorRequest(
            @Schema(example = "dr.sari@example.com") @NotBlank @Email @Size(max = 254) String email,
            @Schema(description = "Initial password; the doctor should change it after first login.",
                    example = "Sementara-Dokter-01") @NotBlank @Size(min = 10, max = 128) String password,
            @Schema(example = "dr. Sari Wulandari, Sp.JP") @NotBlank @Size(max = 200) String fullName,
            @Schema(example = "+6281111111111") @Pattern(regexp = PHONE) String phone,
            @Schema(description = "Surat Tanda Registrasi.", example = "3121100220145678") @Size(max = 64) String strNumber,
            @Schema(example = "Kardiologi") @Size(max = 200) String specialization,
            @Schema(example = "RS Contoh Sehat") @Size(max = 200) String institution) {}

    public record UpdateDoctorRequest(
            @Size(min = 1, max = 200) String fullName,
            @Pattern(regexp = "^$|" + PHONE) String phone,
            @Size(max = 64) String strNumber,
            @Size(max = 200) String specialization,
            @Size(max = 200) String institution,
            @Schema(description = "false deactivates the account and revokes its sessions.") Boolean isActive,
            @Schema(description = "Reset the password (revokes sessions).") @Size(min = 10, max = 128) String password) {}

    public record CreatePatientRequest(
            @Schema(example = "pasien2@example.com") @NotBlank @Email @Size(max = 254) String email,
            @Schema(example = "Sementara-Pasien-01") @NotBlank @Size(min = 10, max = 128) String password,
            @Schema(example = "Siti Aminah") @NotBlank @Size(max = 200) String fullName,
            @Pattern(regexp = PHONE) String phone,
            @Schema(example = "1975-02-03") @Past LocalDate dateOfBirth,
            @Schema(example = "female") @Pattern(regexp = SEX) String sex,
            @Schema(description = "Consent obtained from the patient (e.g. on paper at the clinic).")
            @NotNull @Valid ConsentsIn consents) {}

    public record UpdatePatientRequest(
            @Size(min = 1, max = 200) String fullName,
            @Pattern(regexp = "^$|" + PHONE) String phone,
            @Past LocalDate dateOfBirth,
            @Pattern(regexp = SEX) String sex,
            Boolean isActive,
            @Size(min = 10, max = 128) String password) {}

    // ------------------------------------------------------------------ responses

    public record PatientOut(
            @Schema(example = "1980-05-17", nullable = true) LocalDate dateOfBirth,
            @Schema(example = "male", nullable = true) String sex) {}

    public record DoctorOut(
            @Schema(example = "3121100220145678", nullable = true) String strNumber,
            @Schema(example = "Kardiologi", nullable = true) String specialization,
            @Schema(example = "RS Contoh Sehat", nullable = true) String institution) {}

    public record ConsentOut(
            @Schema(example = "health_data_processing") String purpose,
            @Schema(example = "2026-12-20") String policyVersion,
            Instant grantedAt,
            @Schema(nullable = true) Instant withdrawnAt) {}

    public record UserOut(
            @Schema(example = "7f1c2a9e-3b4d-4e5f-8a6b-1c2d3e4f5a6b") UUID id,
            @Schema(example = "pasien@example.com") String email,
            @Schema(example = "patient", allowableValues = {"admin", "doctor", "patient"}) String role,
            @Schema(example = "Budi Santoso") String fullName,
            @Schema(example = "+6281234567890", nullable = true) String phone,
            @Schema(example = "true") boolean isActive,
            Instant createdAt,
            @Schema(nullable = true) Instant lastLoginAt,
            @Schema(description = "Present for patients.", nullable = true) PatientOut patient,
            @Schema(description = "Present for doctors.", nullable = true) DoctorOut doctor,
            @Schema(description = "Only in GET /me.", nullable = true) List<ConsentOut> consents) {}

    public record TokenResponse(
            @Schema(example = "eyJraWQiOi...") String accessToken,
            @Schema(example = "Bearer") String tokenType,
            @Schema(description = "Access token lifetime in seconds.", example = "900") long expiresIn,
            @Schema(description = "Null when refresh_token_transport=cookie.", example = "q3Vx8bT2mN0...",
                    nullable = true) String refreshToken,
            @Schema(example = "604800") long refreshExpiresIn,
            UserOut user) {}

    public record PageOut<T>(List<T> items, @Schema(example = "42") long total,
                             @Schema(example = "20") int limit, @Schema(example = "0") int offset) {}
}
