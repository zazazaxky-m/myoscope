package id.myoscope.detection.security;

import id.myoscope.detection.config.MyoscopeProperties;
import id.myoscope.detection.web.Problems;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.json.JsonMapper;

@Configuration
public class SecurityConfig {

    private static final String BASE = "/api/v1";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JsonMapper json) throws Exception {
        http.csrf(csrf -> csrf.disable()) // bearer tokens only, no cookies
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(b -> b.disable())
                .formLogin(f -> f.disable())
                .logout(l -> l.disable())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(BASE + "/docs/**", "/actuator/health/**").permitAll()
                        .requestMatchers(HttpMethod.POST, BASE + "/detections").hasAnyRole("PATIENT", "DOCTOR")
                        .requestMatchers(HttpMethod.PATCH, BASE + "/detections/*").hasRole("DOCTOR")
                        .requestMatchers(HttpMethod.POST, BASE + "/detections/*/repredict").hasRole("DOCTOR")
                        .requestMatchers(HttpMethod.DELETE, BASE + "/detections/*").hasAnyRole("PATIENT", "ADMIN")
                        .requestMatchers(HttpMethod.GET, BASE + "/detections/*/verifications").hasAnyRole("DOCTOR", "ADMIN")
                        .requestMatchers(HttpMethod.GET, BASE + "/models").hasAnyRole("DOCTOR", "ADMIN")
                        .requestMatchers(HttpMethod.GET, BASE + "/detections", BASE + "/detections/**", BASE + "/labels")
                        .hasAnyRole("PATIENT", "DOCTOR", "ADMIN")
                        .anyRequest().denyAll())
                .oauth2ResourceServer(o -> o
                        .jwt(j -> j.jwtAuthenticationConverter(roleConverter()))
                        .authenticationEntryPoint((req, res, e) -> Problems.write(res, json,
                                HttpStatus.UNAUTHORIZED, "unauthorized", "A valid access token is required."))
                        .accessDeniedHandler((req, res, e) -> Problems.write(res, json,
                                HttpStatus.FORBIDDEN, "forbidden", "You do not have access to this resource.")))
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((req, res, ex) -> Problems.write(res, json,
                                HttpStatus.UNAUTHORIZED, "unauthorized", "A valid access token is required."))
                        .accessDeniedHandler((req, res, ex) -> Problems.write(res, json,
                                HttpStatus.FORBIDDEN, "forbidden", "You do not have access to this resource.")));
        return http.build();
    }

    /** Verifies RS256 tokens issued by auth-service, using its JWKS endpoint (keys are cached). */
    @Bean
    JwtDecoder jwtDecoder(MyoscopeProperties properties) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(properties.jwt().jwksUri())
                .jwsAlgorithm(SignatureAlgorithm.RS256)
                .build();
        String audience = properties.jwt().audience();
        OAuth2TokenValidator<Jwt> audienceValidator = new JwtClaimValidator<List<String>>(
                JwtClaimNames.AUD, aud -> aud != null && aud.contains(audience));
        OAuth2TokenValidator<Jwt> roleValidator = new JwtClaimValidator<String>(
                "role", role -> role != null && List.of("admin", "doctor", "patient").contains(role));
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(properties.jwt().issuer()), audienceValidator, roleValidator));
        return decoder;
    }

    static JwtAuthenticationConverter roleConverter() {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(jwt -> List.of(
                new SimpleGrantedAuthority("ROLE_" + jwt.getClaimAsString("role").toUpperCase())));
        return converter;
    }
}
