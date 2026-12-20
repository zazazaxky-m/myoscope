package id.myoscope.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

class AdminIT extends IntegrationTest {

    @Test
    void createListUpdateAndDeactivateDoctor() throws Exception {
        String admin = adminToken();
        String email = uniqueEmail("doc");
        String id = createDoctor(email);

        getWith(BASE + "/admin/doctors/" + id, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("doctor"))
                .andExpect(jsonPath("$.doctor.specialization").value("Kardiologi"))
                .andExpect(jsonPath("$.patient").doesNotExist());
        getWith(BASE + "/admin/doctors?q=" + email.substring(0, 12), admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(id));

        mvc.perform(patch(BASE + "/admin/doctors/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"institution\":\"RS Uji\",\"str_number\":\"STR-" + id.substring(0, 8) + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctor.institution").value("RS Uji"));

        assertThat(loginResult(email, PASSWORD).getResponse().getStatus()).isEqualTo(200);
        mvc.perform(delete(BASE + "/admin/doctors/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin))
                .andExpect(status().isNoContent());
        assertThat(loginResult(email, PASSWORD).getResponse().getStatus()).isEqualTo(401);
        getWith(BASE + "/admin/doctors/" + id, admin).andExpect(jsonPath("$.is_active").value(false));

        // Reactivate.
        mvc.perform(patch(BASE + "/admin/doctors/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"is_active\":true}"))
                .andExpect(status().isOk());
        assertThat(loginResult(email, PASSWORD).getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void duplicateStrNumberIsConflict() throws Exception {
        String admin = adminToken();
        String str = "STR-DUP-" + System.nanoTime();
        String body = "{\"email\":\"%s\",\"password\":\"%s\",\"full_name\":\"dr. A\",\"str_number\":\"" + str + "\"}";
        postJson(BASE + "/admin/doctors", body.formatted(uniqueEmail("str1"), PASSWORD), admin)
                .andExpect(status().isCreated());
        postJson(BASE + "/admin/doctors", body.formatted(uniqueEmail("str2"), PASSWORD), admin)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("str_number_taken"));
    }

    @Test
    void adminCreatesPatientWithConsent() throws Exception {
        String admin = adminToken();
        String email = uniqueEmail("adminpat");
        postJson(BASE + "/admin/patients", """
                {"email":"%s","password":"%s","full_name":"Siti","sex":"female",
                 "consents":{"health_data_processing":true,"research_participation":true}}"""
                .formatted(email, PASSWORD), admin)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient.sex").value("female"));
        Integer consents = jdbc.sql("""
                select count(*) from consents c join users u on u.id = c.user_id where u.email = ?""")
                .param(email).query(Integer.class).single();
        assertThat(consents).isEqualTo(2);

        postJson(BASE + "/admin/patients", """
                {"email":"%s","password":"%s","full_name":"Tanpa Persetujuan",
                 "consents":{"health_data_processing":false}}""".formatted(uniqueEmail("nc"), PASSWORD), admin)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("consent_required"));
    }

    @Test
    void adminPasswordResetRevokesSessions() throws Exception {
        String email = uniqueEmail("reset");
        String id = registerPatient(email);
        String refresh = com.jayway.jsonpath.JsonPath.read(
                loginResult(email, PASSWORD).getResponse().getContentAsString(), "$.refresh_token");
        mvc.perform(patch(BASE + "/admin/patients/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"Reset-Oleh-Admin-1\"}"))
                .andExpect(status().isOk());
        postJson(BASE + "/refresh", "{\"refresh_token\":\"" + refresh + "\"}").andExpect(status().isUnauthorized());
        assertThat(loginResult(email, "Reset-Oleh-Admin-1").getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void adminListsGetsAndDeactivatesPatients() throws Exception {
        String admin = adminToken();
        String email = uniqueEmail("pat-admin");
        String id = registerPatient(email);
        getWith(BASE + "/admin/patients?q=" + email, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].patient.date_of_birth").value("1980-05-17"));
        getWith(BASE + "/admin/patients/" + id, admin).andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email));
        mvc.perform(delete(BASE + "/admin/patients/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin))
                .andExpect(status().isNoContent());
        assertThat(loginResult(email, PASSWORD).getResponse().getStatus()).isEqualTo(401);
        getWith(BASE + "/admin/patients?active=false&q=" + email, admin).andExpect(jsonPath("$.total").value(1));
        getWith(BASE + "/admin/patients?active=true&q=" + email, admin).andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void unknownIdsAre404AndPagingValidated() throws Exception {
        String admin = adminToken();
        getWith(BASE + "/admin/patients/" + java.util.UUID.randomUUID(), admin)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("not_found"));
        getWith(BASE + "/admin/patients?limit=500", admin).andExpect(status().isUnprocessableContent());
        getWith(BASE + "/admin/patients/not-a-uuid", admin).andExpect(status().isUnprocessableContent());
    }
}
