package id.myoscope.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** Full application against a real PostgreSQL (Testcontainers). Each test uses fresh e-mails. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
public abstract class IntegrationTest {

    protected static final String BASE = "/api/v1/auth";
    protected static final String ADMIN_EMAIL = "admin@myoscope.test";
    protected static final String ADMIN_PASSWORD = "Kuat-Sekali-Rahasia-2026";
    protected static final String PASSWORD = "Jantung-Sehat-2026";

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected JdbcClient jdbc;

    protected static String uniqueEmail(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8) + "@example.test";
    }

    protected static String registerBody(String email, String password, boolean consent) {
        return """
                {"email":"%s","password":"%s","full_name":"Pasien Uji","phone":"+6281200000000",
                 "date_of_birth":"1980-05-17","sex":"male",
                 "consents":{"health_data_processing":%s,"research_participation":false}}"""
                .formatted(email, password, consent);
    }

    protected ResultActions postJson(String path, String json) throws Exception {
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    protected ResultActions postJson(String path, String json, String token) throws Exception {
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    protected ResultActions getWith(String path, String token) throws Exception {
        return mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    /** Registers a patient and returns its id. */
    protected String registerPatient(String email) throws Exception {
        MvcResult r = postJson(BASE + "/register", registerBody(email, PASSWORD, true)).andReturn();
        if (r.getResponse().getStatus() != 201) {
            throw new AssertionError("register failed: " + r.getResponse().getContentAsString());
        }
        return JsonPath.read(r.getResponse().getContentAsString(), "$.id");
    }

    protected MvcResult loginResult(String email, String password) throws Exception {
        return postJson(BASE + "/login", """
                {"email":"%s","password":"%s"}""".formatted(email, password)).andReturn();
    }

    protected String login(String email, String password) throws Exception {
        MvcResult r = loginResult(email, password);
        if (r.getResponse().getStatus() != 200) {
            throw new AssertionError("login failed: " + r.getResponse().getContentAsString());
        }
        return JsonPath.read(r.getResponse().getContentAsString(), "$.access_token");
    }

    protected String adminToken() throws Exception {
        return login(ADMIN_EMAIL, ADMIN_PASSWORD);
    }

    /** Creates a doctor through the admin API and returns its id. */
    protected String createDoctor(String email) throws Exception {
        MvcResult r = postJson(BASE + "/admin/doctors", """
                {"email":"%s","password":"%s","full_name":"dr. Uji","specialization":"Kardiologi"}"""
                .formatted(email, PASSWORD), adminToken()).andReturn();
        if (r.getResponse().getStatus() != 201) {
            throw new AssertionError("create doctor failed: " + r.getResponse().getContentAsString());
        }
        return JsonPath.read(r.getResponse().getContentAsString(), "$.id");
    }
}
