package id.myoscope.detection;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    public static final String S3_ACCESS_KEY = "test-access-key";
    public static final String S3_SECRET_KEY = "test-secret-key-0123456789";

    /** Shared across test classes; started once. */
    @SuppressWarnings("resource")
    public static final GenericContainer<?> SEAWEEDFS =
            new GenericContainer<>(DockerImageName.parse("chrislusf/seaweedfs:4.58"))
                    .withEnv("AWS_ACCESS_KEY_ID", S3_ACCESS_KEY)
                    .withEnv("AWS_SECRET_ACCESS_KEY", S3_SECRET_KEY)
                    .withExposedPorts(8333)
                    .waitingFor(Wait.forListeningPorts(8333));

    static {
        SEAWEEDFS.start();
    }

    public static String s3Endpoint() {
        return "http://" + SEAWEEDFS.getHost() + ":" + SEAWEEDFS.getMappedPort(8333);
    }

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer(DockerImageName.parse("postgres:16.16-alpine3.23")).withDatabaseName("detection_db");
    }
}
