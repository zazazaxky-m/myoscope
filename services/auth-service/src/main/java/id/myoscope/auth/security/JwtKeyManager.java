package id.myoscope.auth.security;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import id.myoscope.auth.config.MyoscopeProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Holds the RS256 signing key and the public JWK set.
 *
 * <p>The private key is read from a PKCS#8 PEM file (mount it as a secret in production). In
 * development the key can be generated on first start and written to a volume. Public keys of
 * previous signing keys can be listed so tokens signed before a rotation stay verifiable.
 */
@Component
public class JwtKeyManager {

    private static final Logger log = LoggerFactory.getLogger(JwtKeyManager.class);
    private static final int KEY_BITS = 3072;

    private final RSAKey signingKey;
    private final JWKSet publicJwkSet;

    public JwtKeyManager(MyoscopeProperties properties) throws IOException, GeneralSecurityException, JOSEException {
        MyoscopeProperties.Jwt jwt = properties.jwt();
        RSAPrivateCrtKey privateKey = loadOrCreate(jwt.privateKeyPath(), jwt.generateIfMissing());
        RSAPublicKey publicKey = publicFrom(privateKey);
        this.signingKey = toJwk(publicKey).privateKey(privateKey).build();

        List<JWK> publicKeys = new ArrayList<>();
        publicKeys.add(signingKey.toPublicJWK());
        for (Path path : jwt.previousPublicKeyPaths()) {
            publicKeys.add(toJwk(readPublicKey(path)).build());
        }
        this.publicJwkSet = new JWKSet(publicKeys);
        log.atInfo().addKeyValue("kid", signingKey.getKeyID()).log("jwt_signing_key_loaded");
    }

    public RSAKey signingKey() {
        return signingKey;
    }

    public RSAPublicKey publicKey() {
        try {
            return signingKey.toRSAPublicKey();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    public JWKSet publicJwkSet() {
        return publicJwkSet;
    }

    private static RSAKey.Builder toJwk(RSAPublicKey publicKey) throws JOSEException {
        RSAKey key = new RSAKey.Builder(publicKey).build();
        return new RSAKey.Builder(publicKey)
                .keyUse(KeyUse.SIGNATURE)
                .algorithm(JWSAlgorithm.RS256)
                .keyID(key.computeThumbprint().toString());
    }

    private static RSAPrivateCrtKey loadOrCreate(Path path, boolean generateIfMissing)
            throws IOException, GeneralSecurityException {
        if (Files.isReadable(path)) {
            return readPrivateKey(path);
        }
        if (!generateIfMissing) {
            throw new IllegalStateException("JWT private key not found at " + path
                    + " and JWT_GENERATE_KEY_IF_MISSING is false");
        }
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(KEY_BITS);
        KeyPair pair = generator.generateKeyPair();
        Files.createDirectories(path.toAbsolutePath().getParent());
        String pem = "-----BEGIN PRIVATE KEY-----\n"
                + Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII))
                        .encodeToString(pair.getPrivate().getEncoded())
                + "\n-----END PRIVATE KEY-----\n";
        Files.writeString(path, pem, StandardCharsets.US_ASCII);
        try {
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString("rw-------"));
        } catch (UnsupportedOperationException ignored) {
            // non-POSIX file system
        }
        log.warn("jwt_signing_key_generated");
        return (RSAPrivateCrtKey) pair.getPrivate();
    }

    static RSAPrivateCrtKey readPrivateKey(Path path) throws IOException, GeneralSecurityException {
        byte[] der = decodePem(Files.readString(path, StandardCharsets.US_ASCII), "PRIVATE KEY");
        return (RSAPrivateCrtKey) KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(der));
    }

    static RSAPublicKey readPublicKey(Path path) throws IOException, GeneralSecurityException {
        byte[] der = decodePem(Files.readString(path, StandardCharsets.US_ASCII), "PUBLIC KEY");
        return (RSAPublicKey) KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(der));
    }

    private static RSAPublicKey publicFrom(RSAPrivateCrtKey key) throws GeneralSecurityException {
        return (RSAPublicKey) KeyFactory.getInstance("RSA")
                .generatePublic(new RSAPublicKeySpec(key.getModulus(), key.getPublicExponent()));
    }

    private static byte[] decodePem(String pem, String type) {
        String begin = "-----BEGIN " + type + "-----";
        String end = "-----END " + type + "-----";
        int from = pem.indexOf(begin);
        int to = pem.indexOf(end);
        if (from < 0 || to < 0) {
            throw new IllegalArgumentException("Expected a PEM block of type " + type);
        }
        String body = pem.substring(from + begin.length(), to).replaceAll("\\s", "");
        return Base64.getDecoder().decode(body);
    }
}
