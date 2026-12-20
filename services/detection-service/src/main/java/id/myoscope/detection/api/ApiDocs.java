package id.myoscope.detection.api;

import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Reusable OpenAPI error responses (RFC 9457 problem details with a stable `code`). */
public final class ApiDocs {

    private ApiDocs() {}

    static final String PROBLEM = "application/problem+json";

    @Schema(name = "Problem", description = "RFC 9457 problem details. `code` is stable; show text based on it.")
    public record ProblemDoc(
            @Schema(example = "urn:myoscope:problem:validation_error") String type,
            @Schema(example = "Unprocessable Content") String title,
            @Schema(example = "422") int status,
            @Schema(example = "Invalid request body.") String detail,
            @Schema(example = "validation_error") String code,
            @Schema(example = "3f2b7c1e-2d1a-4c55-9a0e-0b8a3f6e9d21") String requestId,
            @Schema(description = "Field errors, for validation_error.") java.util.List<FieldErrorDoc> errors) {}

    public record FieldErrorDoc(@Schema(example = "password") String field,
                         @Schema(example = "must be between 10 and 128 characters") String message) {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "401", description = "Missing, invalid or expired access token",
            content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
                    examples = @ExampleObject(value = """
                            {"type":"urn:myoscope:problem:unauthorized","title":"Unauthorized","status":401,
                             "detail":"A valid access token is required.","code":"unauthorized"}""")))
    @interface Unauthorized {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "403", description = "Authenticated but not allowed (wrong role)",
            content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
                    examples = @ExampleObject(value = """
                            {"type":"urn:myoscope:problem:forbidden","title":"Forbidden","status":403,
                             "detail":"You do not have access to this resource.","code":"forbidden"}""")))
    @interface Forbidden {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "422", description = "Validation failed",
            content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
                    examples = @ExampleObject(value = """
                            {"type":"urn:myoscope:problem:validation_error","title":"Unprocessable Content",
                             "status":422,"detail":"Invalid request body.","code":"validation_error",
                             "errors":[{"field":"password","message":"must be between 10 and 128 characters"}]}""")))
    @interface Invalid {}

    @Target(ElementType.METHOD)
    @Retention(RetentionPolicy.RUNTIME)
    @ApiResponse(responseCode = "404", description = "Not found",
            content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ProblemDoc.class),
                    examples = @ExampleObject(value = """
                            {"type":"urn:myoscope:problem:not_found","title":"Not Found","status":404,
                             "detail":"Detection not found.","code":"not_found"}""")))
    @interface NotFound {}
}
