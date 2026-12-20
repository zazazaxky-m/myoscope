package id.myoscope.detection.config;

import id.myoscope.detection.web.Naming;
import io.swagger.v3.oas.models.media.Schema;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.stereotype.Component;

/**
 * The API serialises JSON in snake_case (spring.jackson.property-naming-strategy), but springdoc
 * derives schema property names from Java names. This renames schema properties (and their
 * {@code required} entries) so the published document matches the wire format. OpenAPI keywords
 * themselves are untouched.
 */
@Component
public class SnakeCaseSchemas implements OpenApiCustomizer {

    @Override
    public void customise(io.swagger.v3.oas.models.OpenAPI openApi) {
        if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
            return;
        }
        Map<Schema<?>, Boolean> seen = new IdentityHashMap<>();
        openApi.getComponents().getSchemas().values().forEach(s -> rename(s, seen));
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private static void rename(Schema<?> schema, Map<Schema<?>, Boolean> seen) {
        if (schema == null || seen.put(schema, Boolean.TRUE) != null) {
            return;
        }
        Map<String, Schema> properties = schema.getProperties();
        if (properties != null) {
            Map<String, Schema> renamed = new LinkedHashMap<>();
            properties.forEach((name, property) -> {
                renamed.put(Naming.snake(name), property);
                rename(property, seen);
            });
            schema.setProperties(renamed);
        }
        List<String> required = schema.getRequired();
        if (required != null) {
            schema.setRequired(required.stream().map(Naming::snake).toList());
        }
        rename(schema.getItems(), seen);
        if (schema.getAdditionalProperties() instanceof Schema<?> additional) {
            rename(additional, seen);
        }
        if (schema.getAllOf() != null) {
            schema.getAllOf().forEach(s -> rename(s, seen));
        }
        if (schema.getOneOf() != null) {
            schema.getOneOf().forEach(s -> rename(s, seen));
        }
        if (schema.getAnyOf() != null) {
            schema.getAnyOf().forEach(s -> rename(s, seen));
        }
    }
}
