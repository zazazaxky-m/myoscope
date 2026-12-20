package id.myoscope.detection.config;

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
    OpenAPI detectionOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Myoscope detection-service")
                        .version("0.1.0")
                        .description("""
                                Heart-sound recordings and AI results. All JSON fields are snake_case. Errors are \
                                RFC 9457 problem details (`application/problem+json`) with a stable `code`.

                                Authenticate with the access token from auth-service: `Authorization: Bearer <token>`.

                                The AI is a decision aid, not a medical diagnosis. The default model classifies heart \
                                sounds as normal / abnormal / poor quality; it does **not** detect heart attacks (MI). \
                                Clients must show: "Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan \
                                dengan dokter.\""""))
                .addServersItem(new Server().url("/").description("Through the gateway"))
                .addSecurityItem(new SecurityRequirement().addList("bearerAuth"))
                .components(new Components().addSecuritySchemes("bearerAuth",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")));
    }
}
