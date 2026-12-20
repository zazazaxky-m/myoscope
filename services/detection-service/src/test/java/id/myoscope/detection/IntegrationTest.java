package id.myoscope.detection;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import com.jayway.jsonpath.JsonPath;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.UUID;
import javax.sound.sampled.AudioFileFormat;
import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioInputStream;
import javax.sound.sampled.AudioSystem;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

/** Full application with real PostgreSQL and SeaweedFS; auth-service and ml-service are faked. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
public abstract class IntegrationTest {

    protected static final String BASE = "/api/v1/detections";
    protected static final FakeUpstreams UP = FakeUpstreams.get();

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected JdbcClient jdbc;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        r.add("myoscope.jwt.jwks-uri", () -> UP.baseUrl() + "/jwks.json");
        r.add("myoscope.auth.base-url", UP::baseUrl);
        r.add("myoscope.ml.base-url", UP::baseUrl);
        r.add("myoscope.storage.endpoint", TestcontainersConfiguration::s3Endpoint);
        // In tests the client fetches presigned URLs straight from SeaweedFS (no gateway).
        r.add("myoscope.storage.public-endpoint", TestcontainersConfiguration::s3Endpoint);
        r.add("myoscope.storage.access-key", () -> TestcontainersConfiguration.S3_ACCESS_KEY);
        r.add("myoscope.storage.secret-key", () -> TestcontainersConfiguration.S3_SECRET_KEY);
    }

    @BeforeEach
    void resetUpstreams() {
        UP.mlMode.set(FakeUpstreams.MlMode.OK);
    }

    protected static Actor patient() {
        UUID id = UUID.randomUUID();
        UP.knownPatients.add(id);
        return new Actor(id, UP.token(id, "patient"));
    }

    protected static Actor doctor() {
        UUID id = UUID.randomUUID();
        return new Actor(id, UP.token(id, "doctor"));
    }

    protected static Actor admin() {
        UUID id = UUID.randomUUID();
        return new Actor(id, UP.token(id, "admin"));
    }

    /** 16-bit PCM mono sine wave, written by javax.sound (standard WAV writer). */
    protected static byte[] wav(double seconds, int sampleRate) {
        int n = (int) Math.round(seconds * sampleRate);
        byte[] pcm = new byte[n * 2];
        for (int i = 0; i < n; i++) {
            short s = (short) (Math.sin(2 * Math.PI * 60 * i / sampleRate) * 12000);
            pcm[2 * i] = (byte) s;
            pcm[2 * i + 1] = (byte) (s >> 8);
        }
        AudioFormat format = new AudioFormat(sampleRate, 16, 1, true, false);
        try (AudioInputStream in = new AudioInputStream(new ByteArrayInputStream(pcm), format, n)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            AudioSystem.write(in, AudioFileFormat.Type.WAVE, out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    protected ResultActions upload(Actor actor, byte[] data) throws Exception {
        return upload(actor, data, null);
    }

    protected ResultActions upload(Actor actor, byte[] data, UUID patientId) throws Exception {
        MockMultipartHttpServletRequestBuilder req = multipart(BASE)
                .file(new MockMultipartFile("file", "Budi-Santoso-rekaman.wav", "audio/wav", data));
        if (patientId != null) {
            req.param("patient_id", patientId.toString());
        }
        return mvc.perform(req.header(HttpHeaders.AUTHORIZATION, "Bearer " + actor.token()));
    }

    protected String uploadOk(Actor actor) throws Exception {
        MvcResult r = upload(actor, wav(5.0, 8000)).andReturn();
        if (r.getResponse().getStatus() != 201) {
            throw new AssertionError("upload failed: " + r.getResponse().getContentAsString());
        }
        return JsonPath.read(r.getResponse().getContentAsString(), "$.id");
    }

    protected ResultActions getAs(Actor actor, String path) throws Exception {
        return mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + actor.token()));
    }

    protected record Actor(UUID id, String token) {}
}
