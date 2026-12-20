package id.myoscope.auth.api;

import id.myoscope.auth.account.AccountService;
import id.myoscope.auth.api.Dtos.PageOut;
import id.myoscope.auth.api.Dtos.UserOut;
import id.myoscope.auth.user.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only patient directory for doctors and admins (names shown next to recordings). */
@RestController
@RequestMapping("/api/v1/auth/patients")
@Tag(name = "patients", description = "Patient directory (doctor, admin)")
public class PatientDirectoryController {

    private final AccountService accounts;

    public PatientDirectoryController(AccountService accounts) {
        this.accounts = accounts;
    }

    @GetMapping
    @Operation(summary = "List or look up patients",
            description = "Search by name or e-mail with `q`, or resolve up to 100 ids with `ids` "
                    + "(e.g. to show names next to detections). Sorted by name.")
    @ApiResponse(responseCode = "200", description = "Page of patients")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    public PageOut<UserOut> list(
            @Parameter(description = "Name or e-mail contains (case-insensitive)", example = "budi")
            @RequestParam(required = false) @Size(max = 100) String q,
            @Parameter(description = "Comma-separated patient ids") @RequestParam(required = false)
            @Size(max = 100) List<UUID> ids,
            @Parameter(description = "Filter by account status") @RequestParam(required = false) Boolean active,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int limit,
            @RequestParam(defaultValue = "0") @Min(0) int offset) {
        return accounts.list(Role.PATIENT, q, active, ids, limit, offset);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get one patient")
    @ApiResponse(responseCode = "200", description = "Patient")
    @ApiDocs.Unauthorized
    @ApiDocs.Forbidden
    @ApiDocs.NotFound
    public UserOut get(@PathVariable UUID id) {
        return accounts.get(Role.PATIENT, id);
    }
}
