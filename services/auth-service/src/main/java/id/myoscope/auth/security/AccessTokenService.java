package id.myoscope.auth.security;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import id.myoscope.auth.config.MyoscopeProperties;
import id.myoscope.auth.user.User;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Service;

/**
 * Issues short-lived RS256 access tokens. Claims carry ids and the role only: no e-mail, name or
 * other personal data.
 */
@Service
public class AccessTokenService {

    public static final String ROLE_CLAIM = "role";

    private final JwtEncoder encoder;
    private final MyoscopeProperties.Jwt config;
    private final String keyId;

    public AccessTokenService(JwtKeyManager keys, MyoscopeProperties properties) {
        this.encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(keys.signingKey())));
        this.config = properties.jwt();
        this.keyId = keys.signingKey().getKeyID();
    }

    public IssuedToken issue(User user) {
        Instant now = Instant.now();
        Instant expiresAt = now.plus(config.accessTokenTtl());
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(config.issuer())
                .audience(List.of(config.audience()))
                .subject(user.getId().toString())
                .issuedAt(now)
                .notBefore(now)
                .expiresAt(expiresAt)
                .id(UUID.randomUUID().toString())
                .claim(ROLE_CLAIM, user.getRole().code())
                .build();
        JwsHeader header = JwsHeader.with(SignatureAlgorithm.RS256).keyId(keyId).type("JWT").build();
        String token = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new IssuedToken(token, config.accessTokenTtl().toSeconds());
    }

    public record IssuedToken(String value, long expiresInSeconds) {}
}
