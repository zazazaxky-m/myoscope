package id.myoscope.auth.api;

import id.myoscope.auth.account.AccountService;
import id.myoscope.auth.account.AuthFlowService;
import id.myoscope.auth.api.ApiDocs.ProblemDoc;
import id.myoscope.auth.api.Dtos.LoginRequest;
import id.myoscope.auth.api.Dtos.RefreshRequest;
import id.myoscope.auth.api.Dtos.RegisterRequest;
import id.myoscope.auth.api.Dtos.TokenResponse;
import id.myoscope.auth.api.Dtos.UpdateMeRequest;
import id.myoscope.auth.api.Dtos.UserOut;
import id.myoscope.auth.config.MyoscopeProperties;
import id.myoscope.auth.security.JwtKeyManager;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.WebUtils;

@RestController
@RequestMapping("/api/v1/auth")
@Tag(name = "auth", description = "Registration, login, tokens and own account")
public class AuthController {

    static final String COOKIE_PATH = "/api/v1/auth";

    private final AccountService accounts;
    private final AuthFlowService flow;
    private final JwtKeyManager keys;
    private final MyoscopeProperties.RefreshCookie cookie;

    public AuthController(AccountService accounts, AuthFlowService flow, JwtKeyManager keys,
                          MyoscopeProperties properties) {
        this.accounts = accounts;
        this.flow = flow;
        this.keys = keys;
        this.cookie = properties.refreshCookie();
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @SecurityRequirements
    @Operation(summary = "Register a patient account",
            description = "Self-registration is for patients only. Consent to health-data processing is required. "
                    + "Log in afterwards with POST /login.")
    @ApiResponse(responseCode = "201", description = "Account created")
    @ApiResponse(responseCode = "409", description = "E-mail already registered", content = @Content(
            mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
            examples = @ExampleObject(value = """
                    {"type":"urn:myoscope:problem:email_taken","title":"Conflict","status":409,
                     "detail":"An account with this e-mail already exists.","code":"email_taken"}""")))
    @ApiDocs.Invalid
    public UserOut register(@Valid @RequestBody RegisterRequest request) {
        return accounts.registerPatient(request);
    }

    @PostMapping("/login")
    @SecurityRequirements
    @Operation(summary = "Log in with e-mail and password",
            description = "Returns a 15-minute access token and a refresh token. After 5 failed attempts the "
                    + "account is locked for 15 minutes; the response does not reveal whether the e-mail exists.")
    @ApiResponse(responseCode = "200", description = "Logged in")
    @ApiResponse(responseCode = "401", description = "Wrong credentials or locked account", content = @Content(
            mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
            examples = @ExampleObject(value = """
                    {"type":"urn:myoscope:problem:invalid_credentials","title":"Unauthorized","status":401,
                     "detail":"E-mail or password is incorrect, or the account is temporarily locked.",
                     "code":"invalid_credentials"}""")))
    @ApiDocs.Invalid
    public ResponseEntity<TokenResponse> login(@Valid @RequestBody LoginRequest request) {
        return withCookie(flow.login(request.email(), request.password(), request.useCookie()));
    }

    @PostMapping("/refresh")
    @SecurityRequirements
    @Operation(summary = "Exchange a refresh token for new tokens (rotation)",
            description = "Mobile: send {\"refresh_token\": ...}. Web: send no body; the HttpOnly cookie is used. "
                    + "The presented token is revoked; reusing it later revokes the whole session family.")
    @ApiResponse(responseCode = "200", description = "New tokens")
    @ApiResponse(responseCode = "401", description = "Invalid, expired, revoked or reused refresh token",
            content = @Content(mediaType = ApiDocs.PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
                    examples = @ExampleObject(value = """
                            {"type":"urn:myoscope:problem:refresh_token_invalid","title":"Unauthorized",
                             "status":401,"detail":"The refresh token is invalid, expired or revoked. Log in again.",
                             "code":"refresh_token_invalid"}""")))
    public ResponseEntity<TokenResponse> refresh(@Valid @RequestBody(required = false) RefreshRequest body,
                                                 HttpServletRequest request) {
        String fromBody = body == null ? null : body.refreshToken();
        String fromCookie = cookieValue(request);
        boolean cookieTransport = fromBody == null && fromCookie != null;
        return withCookie(flow.refresh(fromBody != null ? fromBody : fromCookie, cookieTransport));
    }

    @PostMapping("/logout")
    @SecurityRequirements
    @Operation(summary = "Revoke a refresh token",
            description = "Always 204. Access tokens stay valid until they expire (at most 15 minutes).")
    @ApiResponse(responseCode = "204", description = "Logged out")
    public ResponseEntity<Void> logout(@Valid @RequestBody(required = false) RefreshRequest body,
                                       HttpServletRequest request) {
        String value = body != null && body.refreshToken() != null ? body.refreshToken() : cookieValue(request);
        flow.logout(value);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, clearCookie().toString()).build();
    }

    @GetMapping("/me")
    @Operation(summary = "Own account, profile and consents")
    @ApiResponse(responseCode = "200", description = "Current user")
    @ApiDocs.Unauthorized
    public UserOut me(@AuthenticationPrincipal Jwt jwt) {
        return accounts.me(CurrentUser.id(jwt));
    }

    @PatchMapping("/me")
    @Operation(summary = "Update own profile or password",
            description = "Changing the password revokes every refresh token of the account.")
    @ApiResponse(responseCode = "200", description = "Updated user")
    @ApiDocs.Unauthorized
    @ApiDocs.Invalid
    public UserOut updateMe(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UpdateMeRequest request) {
        return accounts.updateMe(CurrentUser.id(jwt), request);
    }

    @GetMapping("/.well-known/jwks.json")
    @SecurityRequirements
    @Operation(summary = "Public keys (JWKS) to verify access tokens",
            description = "Other services verify RS256 access tokens with these keys. Tokens carry iss, aud, sub "
                    + "(user id), role, iat, nbf, exp and jti.")
    @ApiResponse(responseCode = "200", description = "JWK set", content = @Content(mediaType = "application/json",
            examples = @ExampleObject(value = """
                    {"keys":[{"kty":"RSA","e":"AQAB","use":"sig","kid":"Xh3k...","alg":"RS256","n":"0vx7ag..."}]}""")))
    public ResponseEntity<Map<String, Object>> jwks() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(keys.publicJwkSet().toJSONObject(true));
    }

    // ------------------------------------------------------------------ cookies

    private ResponseEntity<TokenResponse> withCookie(AuthFlowService.Session session) {
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok().cacheControl(CacheControl.noStore());
        if (session.cookieValue() != null) {
            builder.header(HttpHeaders.SET_COOKIE, ResponseCookie.from(cookie.name(), session.cookieValue())
                    .httpOnly(true)
                    .secure(cookie.secure())
                    .sameSite("Strict")
                    .path(COOKIE_PATH)
                    .maxAge(session.cookieMaxAgeSeconds())
                    .build()
                    .toString());
        }
        return builder.body(session.body());
    }

    private ResponseCookie clearCookie() {
        return ResponseCookie.from(cookie.name(), "")
                .httpOnly(true).secure(cookie.secure()).sameSite("Strict").path(COOKIE_PATH).maxAge(0).build();
    }

    private String cookieValue(HttpServletRequest request) {
        jakarta.servlet.http.Cookie c = WebUtils.getCookie(request, cookie.name());
        return c == null || c.getValue().isBlank() ? null : c.getValue();
    }
}
