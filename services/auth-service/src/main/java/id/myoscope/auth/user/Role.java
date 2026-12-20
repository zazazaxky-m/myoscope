package id.myoscope.auth.user;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

public enum Role {
    ADMIN,
    DOCTOR,
    PATIENT;

    /** Value used in the database, JWT {@code role} claim and JSON. */
    @JsonValue
    public String code() {
        return name().toLowerCase();
    }

    public static Role fromCode(String code) {
        return Role.valueOf(code.toUpperCase());
    }

    @Converter(autoApply = true)
    public static class DbConverter implements AttributeConverter<Role, String> {
        @Override
        public String convertToDatabaseColumn(Role role) {
            return role == null ? null : role.code();
        }

        @Override
        public Role convertToEntityAttribute(String code) {
            return code == null ? null : Role.fromCode(code);
        }
    }
}
