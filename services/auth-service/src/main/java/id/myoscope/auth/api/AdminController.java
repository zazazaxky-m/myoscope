package id.myoscope.auth.api;

import id.myoscope.auth.account.AccountService;
import id.myoscope.auth.api.ApiDocs.ProblemDoc;
import id.myoscope.auth.api.Dtos.CreateDoctorRequest;
import id.myoscope.auth.api.Dtos.CreatePatientRequest;
import id.myoscope.auth.api.Dtos.PageOut;
import id.myoscope.auth.api.Dtos.UpdateDoctorRequest;
import id.myoscope.auth.api.Dtos.UpdatePatientRequest;
import id.myoscope.auth.api.Dtos.UserOut;
import id.myoscope.auth.user.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Account management by admins. Deleting an account deactivates it (data is kept). */
@RestController
@RequestMapping("/api/v1/auth/admin")
@Tag(name = "admin", description = "Manage doctor and patient accounts (admin only)")
public class AdminController {

    private final AccountService accounts;

    public AdminController(AccountService accounts) {
        this.accounts = accounts;
    }

    // ------------------------------------------------------------------ doctors

    @GetMapping("/doctors")
    @ApiResponse(responseCode = "200", description = "Page of doctors")
    @Operation(summary = "List doctors")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    public PageOut<UserOut> listDoctors(@RequestParam(required = false) @Size(max = 100) String q,
                                        @RequestParam(required = false) Boolean active,
                                        @RequestParam(defaultValue = "20") @Min(1) @Max(100) int limit,
                                        @RequestParam(defaultValue = "0") @Min(0) int offset) {
        return accounts.list(Role.DOCTOR, q, active, null, limit, offset);
    }

    @PostMapping("/doctors")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a doctor account")
    @ApiResponse(responseCode = "201", description = "Created")
    @ApiResponse(responseCode = "409", description = "email_taken or str_number_taken",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ProblemDoc.class)))
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.Invalid
    public UserOut createDoctor(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreateDoctorRequest request) {
        return accounts.adminCreateDoctor(CurrentUser.actor(jwt), request);
    }

    @GetMapping("/doctors/{id}")
    @ApiResponse(responseCode = "200", description = "Doctor")
    @Operation(summary = "Get a doctor")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public UserOut getDoctor(@PathVariable UUID id) {
        return accounts.get(Role.DOCTOR, id);
    }

    @PatchMapping("/doctors/{id}")
    @ApiResponse(responseCode = "200", description = "Updated doctor")
    @Operation(summary = "Update a doctor (profile, activation, password reset)")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    @ApiDocs.Invalid
    public UserOut updateDoctor(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                @Valid @RequestBody UpdateDoctorRequest request) {
        return accounts.adminUpdateDoctor(CurrentUser.actor(jwt), id, request);
    }

    @DeleteMapping("/doctors/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Deactivate a doctor", description = "The account can no longer log in; sessions are revoked.")
    @ApiResponse(responseCode = "204", description = "Deactivated")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public void deactivateDoctor(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        accounts.deactivate(CurrentUser.actor(jwt), Role.DOCTOR, id);
    }

    // ------------------------------------------------------------------ patients

    @GetMapping("/patients")
    @ApiResponse(responseCode = "200", description = "Page of patients")
    @Operation(summary = "List patients")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    public PageOut<UserOut> listPatients(@RequestParam(required = false) @Size(max = 100) String q,
                                         @RequestParam(required = false) Boolean active,
                                         @RequestParam(defaultValue = "20") @Min(1) @Max(100) int limit,
                                         @RequestParam(defaultValue = "0") @Min(0) int offset) {
        return accounts.list(Role.PATIENT, q, active, null, limit, offset);
    }

    @PostMapping("/patients")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a patient account", description = "Requires the patient's consent to have been obtained.")
    @ApiResponse(responseCode = "201", description = "Created")
    @ApiResponse(responseCode = "409", description = "email_taken",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ProblemDoc.class)))
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.Invalid
    public UserOut createPatient(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreatePatientRequest request) {
        return accounts.adminCreatePatient(CurrentUser.actor(jwt), request);
    }

    @GetMapping("/patients/{id}")
    @ApiResponse(responseCode = "200", description = "Patient")
    @Operation(summary = "Get a patient")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public UserOut getPatient(@PathVariable UUID id) {
        return accounts.get(Role.PATIENT, id);
    }

    @PatchMapping("/patients/{id}")
    @ApiResponse(responseCode = "200", description = "Updated patient")
    @Operation(summary = "Update a patient (profile, activation, password reset)")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    @ApiDocs.Invalid
    public UserOut updatePatient(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                 @Valid @RequestBody UpdatePatientRequest request) {
        return accounts.adminUpdatePatient(CurrentUser.actor(jwt), id, request);
    }

    @DeleteMapping("/patients/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Deactivate a patient")
    @ApiResponse(responseCode = "204", description = "Deactivated")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public void deactivatePatient(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        accounts.deactivate(CurrentUser.actor(jwt), Role.PATIENT, id);
    }
}
