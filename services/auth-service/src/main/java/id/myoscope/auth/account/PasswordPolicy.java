package id.myoscope.auth.account;

import id.myoscope.auth.web.ApiException;
import java.util.Locale;
import java.util.Set;

/** Minimum password rules. Length matters most (NIST SP 800-63B); a short deny-list blocks the obvious. */
public final class PasswordPolicy {

    public static final int MIN_LENGTH = 10;
    public static final int MAX_LENGTH = 128;
    private static final Set<String> COMMON = Set.of(
            "1234567890", "12345678910", "0123456789", "password123", "passwordpassword",
            "qwertyuiop", "1q2w3e4r5t", "iloveyou123", "admin12345", "myoscope123", "bismillah123");

    private PasswordPolicy() {}

    public static void check(String field, String password, String email) {
        if (password == null || password.length() < MIN_LENGTH || password.length() > MAX_LENGTH) {
            throw ApiException.validation(field, "must be between " + MIN_LENGTH + " and " + MAX_LENGTH + " characters");
        }
        String lower = password.toLowerCase(Locale.ROOT);
        if (COMMON.contains(lower) || lower.chars().distinct().count() < 4) {
            throw ApiException.validation(field, "is too easy to guess");
        }
        if (email != null) {
            String local = email.toLowerCase(Locale.ROOT).split("@", 2)[0];
            if (local.length() >= 4 && lower.contains(local)) {
                throw ApiException.validation(field, "must not contain the e-mail address");
            }
        }
    }
}
