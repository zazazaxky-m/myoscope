package id.myoscope.detection.web;

import java.util.List;
import org.springframework.http.HttpStatus;

/**
 * An error returned to the client as RFC 9457 problem details. {@code code} is stable and
 * machine-readable; {@code detail} is for developers and never contains personal data.
 */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final transient List<FieldError> errors;

    public ApiException(HttpStatus status, String code, String detail) {
        this(status, code, detail, List.of());
    }

    public ApiException(HttpStatus status, String code, String detail, List<FieldError> errors) {
        super(detail);
        this.status = status;
        this.code = code;
        this.errors = errors;
    }

    public HttpStatus status() {
        return status;
    }

    public String code() {
        return code;
    }

    public List<FieldError> errors() {
        return errors;
    }

    public record FieldError(String field, String message) {}

    public static ApiException notFound(String what) {
        return new ApiException(HttpStatus.NOT_FOUND, "not_found", what + " not found.");
    }

    public static ApiException forbidden(String detail) {
        return new ApiException(HttpStatus.FORBIDDEN, "forbidden", detail);
    }

    public static ApiException validation(String field, String message) {
        return new ApiException(
                HttpStatus.UNPROCESSABLE_CONTENT,
                "validation_error",
                "Invalid request.",
                List.of(new FieldError(field, message)));
    }
}
