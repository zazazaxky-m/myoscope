package id.myoscope.detection.storage;

import id.myoscope.detection.config.MyoscopeProperties;
import java.net.URI;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.checksums.RequestChecksumCalculation;
import software.amazon.awssdk.core.checksums.ResponseChecksumValidation;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.BucketVersioningStatus;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;

/**
 * Audio objects in an S3-compatible store (SeaweedFS by default). Objects are private; clients get
 * short-lived presigned GET URLs signed for the public (gateway) host, after authorization.
 */
@Component
public class AudioStorage {

    private static final Logger log = LoggerFactory.getLogger(AudioStorage.class);

    private final S3Client s3;
    private final S3Presigner presigner;
    private final MyoscopeProperties.Storage config;

    public AudioStorage(MyoscopeProperties properties) {
        this.config = properties.storage();
        AwsBasicCredentials credentials = AwsBasicCredentials.create(config.accessKey(), config.secretKey());
        S3Configuration pathStyle = S3Configuration.builder().pathStyleAccessEnabled(true).build();
        this.s3 = S3Client.builder()
                .endpointOverride(config.endpoint())
                .region(Region.of(config.region()))
                .credentialsProvider(StaticCredentialsProvider.create(credentials))
                .serviceConfiguration(pathStyle)
                // Plain checksums only: not every S3-compatible server supports the newer trailers.
                .requestChecksumCalculation(RequestChecksumCalculation.WHEN_REQUIRED)
                .responseChecksumValidation(ResponseChecksumValidation.WHEN_REQUIRED)
                .httpClientBuilder(UrlConnectionHttpClient.builder())
                .build();
        this.presigner = S3Presigner.builder()
                .endpointOverride(config.publicEndpoint())
                .region(Region.of(config.region()))
                .credentialsProvider(StaticCredentialsProvider.create(credentials))
                .serviceConfiguration(pathStyle)
                .build();
    }

    /** Creates the bucket (with versioning, when supported) if it does not exist. */
    public void ensureBucket() {
        try {
            s3.headBucket(b -> b.bucket(config.bucket()));
            return;
        } catch (NoSuchBucketException e) {
            // create below
        } catch (S3Exception e) {
            if (e.statusCode() != 404) {
                throw e;
            }
        }
        s3.createBucket(b -> b.bucket(config.bucket()));
        try {
            s3.putBucketVersioning(b -> b.bucket(config.bucket())
                    .versioningConfiguration(v -> v.status(BucketVersioningStatus.ENABLED)));
        } catch (S3Exception e) {
            log.atWarn().addKeyValue("status", e.statusCode()).log("bucket_versioning_not_supported");
        }
        log.atInfo().addKeyValue("bucket", config.bucket()).log("bucket_created");
    }

    public void put(String key, byte[] data, String contentType) {
        s3.putObject(b -> b.bucket(config.bucket()).key(key).contentType(contentType).contentLength((long) data.length),
                RequestBody.fromBytes(data));
    }

    public byte[] get(String key) {
        return s3.getObjectAsBytes(b -> b.bucket(config.bucket()).key(key)).asByteArray();
    }

    public PresignedUrl presignGet(String key) {
        PresignedGetObjectRequest request = presigner.presignGetObject(p -> p
                .signatureDuration(config.presignTtl())
                .getObjectRequest(g -> g.bucket(config.bucket()).key(key)));
        return new PresignedUrl(URI.create(request.url().toString()), request.expiration());
    }

    public record PresignedUrl(URI url, Instant expiresAt) {}
}
