package id.myoscope.auth.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    OpenAPI authOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Myoscope auth-service")
                        .version("0.1.0")
                        .description("""
                                Accounts and tokens for Myoscope. All JSON fields are snake_case. Errors are RFC 9457 \
                                problem details (`application/problem+json`) with a stable `code`.

                                Access tokens: RS256 JWT, 15 minutes, `Authorization: Bearer <token>`. Refresh tokens: \
                                opaque, 7 days, rotated on every use. Roles: `admin`, `doctor`, `patient`."""))
                .addServersItem(new Server().url("/").description("Through the gateway"))
                .addSecurityItem(new SecurityRequirement().addList("bearerAuth"))
                .components(new Components().addSecuritySchemes("bearerAuth",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")));
    }
}
