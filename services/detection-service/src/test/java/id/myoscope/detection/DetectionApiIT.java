package id.myoscope.detection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

class DetectionApiIT extends IntegrationTest {

    // ------------------------------------------------------------------ upload

    @Test
    void uploadStoresAndPredicts() throws Exception {
        Actor p = patient();
        upload(p, wav(5.0, 8000))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient_id").value(p.id().toString()))
                .andExpect(jsonPath("$.uploaded_by_role").value("patient"))
                .andExpect(jsonPath("$.status").value("completed"))
                .andExpect(jsonPath("$.audio.duration_sec").value(5.0))
                .andExpect(jsonPath("$.audio.sample_rate_hz").value(8000))
                .andExpect(jsonPath("$.audio.content_type").value("audio/wav"))
                .andExpect(jsonPath("$.prediction.label").value("abnormal"))
                .andExpect(jsonPath("$.prediction.probabilities.abnormal").value(0.7))
                .andExpect(jsonPath("$.prediction.model_name").value("fake-v1"))
                .andExpect(jsonPath("$.prediction.model_version").value("9.9.9"))
                .andExpect(jsonPath("$.prediction.trigger").value("upload"))
                .andExpect(jsonPath("$.prediction.windows", hasSize(1)))
                .andExpect(jsonPath("$.verification.status").value("unverified"))
                .andExpect(jsonPath("$.prediction_job.status").value("succeeded"))
                .andExpect(jsonPath("$.audio_url").isEmpty());
        // ml-service never sees the original file name (it may contain a patient's name).
        assertThat(UP.lastPredictFilename.get()).isEqualTo("recording");
        // Plain HTTP/1.1 (uvicorn drops the body of h2c upgrade requests).
        assertThat(UP.lastPredictUpgradeHeader.get()).isNull();
    }

    @Test
    void audioIsOnlyReachableThroughPresignedUrl() throws Exception {
        Actor p = patient();
        byte[] original = wav(4.0, 4000);
        String body = upload(p, original).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");

        String detail = getAs(p, BASE + "/" + id).andExpect(status().isOk())
                .andExpect(jsonPath("$.audio_url").isNotEmpty())
                .andExpect(jsonPath("$.audio_url_expires_at").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String url = JsonPath.read(detail, "$.audio_url");
        assertThat(url).contains("/myoscope-audio/recordings/" + id).contains("X-Amz-Signature=")
                .doesNotContain("Budi");

        HttpClient http = HttpClient.newHttpClient();
        HttpResponse<byte[]> signed = http.send(HttpRequest.newBuilder(URI.create(url)).build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(signed.statusCode()).isEqualTo(200);
        assertThat(signed.body()).isEqualTo(original);

        String unsigned = url.substring(0, url.indexOf('?'));
        HttpResponse<byte[]> anonymous = http.send(HttpRequest.newBuilder(URI.create(unsigned)).build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(anonymous.statusCode()).isIn(401, 403);

        String tampered = url.replace("X-Amz-Signature=", "X-Amz-Signature=0");
        assertThat(http.send(HttpRequest.newBuilder(URI.create(tampered)).build(),
                HttpResponse.BodyHandlers.discarding()).statusCode()).isIn(401, 403);
    }

    @Test
    void invalidAudioIsRejectedBeforeStorage() throws Exception {
        Actor p = patient();
        upload(p, wav(2.0, 8000)).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("audio_too_short"));
        upload(p, wav(121.0, 2000)).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("audio_too_long"));
        upload(p, "just some text, definitely not audio".repeat(50).getBytes())
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("audio_not_decodable"));
        upload(p, new byte[0]).andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("audio_empty"));
        byte[] big = new byte[21 * 1024 * 1024];
        new Random(1).nextBytes(big);
        upload(p, big).andExpect(status().isContentTooLarge())
                .andExpect(jsonPath("$.code").value("file_too_large"));
        Integer stored = jdbc.sql("select count(*) from detections where patient_id = ?").param(p.id())
                .query(Integer.class).single();
        assertThat(stored).isZero();
    }

    @Test
    void uploadWhileMlIsDownStaysPendingThenCompletesAutomatically() throws Exception {
        Actor p = patient();
        UP.mlMode.set(FakeUpstreams.MlMode.DOWN);
        String body = upload(p, wav(5.0, 8000))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.prediction").isEmpty())
                .andExpect(jsonPath("$.prediction_job.status").value("queued"))
                .andExpect(jsonPath("$.prediction_job.last_error_code").value("ml_not_ready"))
                .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");

        UP.mlMode.set(FakeUpstreams.MlMode.OK);
        await().atMost(Duration.ofSeconds(20)).untilAsserted(() ->
                getAs(p, BASE + "/" + id)
                        .andExpect(jsonPath("$.status").value("completed"))
                        .andExpect(jsonPath("$.prediction.label").value("abnormal"))
                        .andExpect(jsonPath("$.prediction.trigger").value("retry"))
                        .andExpect(jsonPath("$.prediction_job.status").value("succeeded")));
    }

    @Test
    void audioRejectedByMlFailsWithoutRetry() throws Exception {
        Actor p = patient();
        UP.mlMode.set(FakeUpstreams.MlMode.REJECT);
        upload(p, wav(5.0, 8000))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("failed"))
                .andExpect(jsonPath("$.failure_code").value("audio_not_decodable"))
                .andExpect(jsonPath("$.prediction_job.status").value("failed"));
    }

    @Test
    void doctorUploadsForAKnownPatientOnly() throws Exception {
        Actor d = doctor();
        Actor p = patient();
        upload(d, wav(5.0, 8000), p.id())
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient_id").value(p.id().toString()))
                .andExpect(jsonPath("$.uploaded_by").value(d.id().toString()))
                .andExpect(jsonPath("$.uploaded_by_role").value("doctor"));
        upload(d, wav(5.0, 8000), UUID.randomUUID())
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("patient_not_found"));
        upload(d, wav(5.0, 8000))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.errors[0].field").value("patient_id"));
    }

    // ------------------------------------------------------------------ read

    @Test
    void listFiltersAndPaging() throws Exception {
        Actor p = patient();
        String a = uploadOk(p);
        uploadOk(p);
        // Keep the AI down so the third recording stays pending while we assert.
        UP.mlMode.set(FakeUpstreams.MlMode.DOWN);
        uploadOk(p);
        Actor d = doctor();

        getAs(p, BASE).andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.items[0].prediction.windows").doesNotExist());
        getAs(d, BASE + "?patient_id=" + p.id() + "&status=completed").andExpect(jsonPath("$.total").value(2));
        getAs(d, BASE + "?patient_id=" + p.id() + "&label=abnormal").andExpect(jsonPath("$.total").value(2));
        getAs(d, BASE + "?patient_id=" + p.id() + "&label=normal").andExpect(jsonPath("$.total").value(0));
        getAs(d, BASE + "?patient_id=" + p.id() + "&limit=1&offset=1")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.total").value(3));

        verify(d, a, "{\"verification_status\":\"verified\"}");
        getAs(d, BASE + "?patient_id=" + p.id() + "&verification_status=unverified")
                .andExpect(jsonPath("$.total").value(2));
        getAs(d, BASE + "?patient_id=" + p.id() + "&verification_status=verified")
                .andExpect(jsonPath("$.items[0].id").value(a));
        getAs(d, BASE + "?status=bogus").andExpect(status().isUnprocessableContent());
    }

    @Test
    void statsCountPerLabelAndVerification() throws Exception {
        Actor p = patient();
        Actor d = doctor();
        String first = uploadOk(p);
        UP.mlMode.set(FakeUpstreams.MlMode.DOWN); // stays down: the second recording remains pending
        String pending = uploadOk(p);
        verify(d, first, "{\"verification_status\":\"verified\"}");
        getAs(p, BASE + "/stats")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.abnormal").value(1))
                .andExpect(jsonPath("$.normal").value(0))
                .andExpect(jsonPath("$.by_label.poor_quality").value(0))
                .andExpect(jsonPath("$.verified").value(1))
                .andExpect(jsonPath("$.unverified").value(1))
                .andExpect(jsonPath("$.pending").value(1))
                .andExpect(jsonPath("$.latest.id").value(pending))
                .andExpect(jsonPath("$.latest.status").value("pending"));
    }

    // ------------------------------------------------------------------ doctor review

    @Test
    void verifyAnnotateRepredictKeepsHistory() throws Exception {
        Actor p = patient();
        Actor d = doctor();
        String id = uploadOk(p);

        verify(d, id, """
                {"verification_status":"verified","doctor_label":"normal","doctor_note":"Bunyi jantung normal."}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verification.status").value("verified"))
                .andExpect(jsonPath("$.verification.doctor_label").value("normal"))
                .andExpect(jsonPath("$.verification.verified_by").value(d.id().toString()))
                .andExpect(jsonPath("$.doctor_note.text").value("Bunyi jantung normal."));
        // The patient sees the doctor's review.
        getAs(p, BASE + "/" + id)
                .andExpect(jsonPath("$.verification.status").value("verified"))
                .andExpect(jsonPath("$.doctor_note.text").value("Bunyi jantung normal."));

        mvc.perform(post(BASE + "/" + id + "/repredict").header(HttpHeaders.AUTHORIZATION, "Bearer " + d.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prediction.trigger").value("repredict"))
                .andExpect(jsonPath("$.prediction.requested_by").value(d.id().toString()))
                // New result has not been reviewed yet; the note stays.
                .andExpect(jsonPath("$.verification.status").value("unverified"))
                .andExpect(jsonPath("$.doctor_note.text").value("Bunyi jantung normal."));

        getAs(d, BASE + "/" + id + "/predictions")
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].trigger").value("repredict"))
                .andExpect(jsonPath("$[1].trigger").value("upload"));
        getAs(d, BASE + "/" + id + "/verifications")
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].doctor_label").value("normal"));

        // Clearing the note.
        verify(d, id, "{\"doctor_note\":\"\"}").andExpect(jsonPath("$.doctor_note").isEmpty());
    }

    @Test
    void reviewValidation() throws Exception {
        Actor p = patient();
        Actor d = doctor();
        String id = uploadOk(p);
        verify(d, id, "{\"doctor_label\":\"normal\"}").andExpect(status().isUnprocessableContent());
        verify(d, id, "{\"verification_status\":\"verified\",\"doctor_label\":\"not_a_label\"}")
                .andExpect(status().isUnprocessableContent());
        verify(d, id, "{}").andExpect(status().isUnprocessableContent());
        verify(d, id, "{\"doctor_note\":\"" + "x".repeat(5001) + "\"}").andExpect(status().isUnprocessableContent());

        UP.mlMode.set(FakeUpstreams.MlMode.DOWN);
        String pending = uploadOk(p);
        verify(d, pending, "{\"verification_status\":\"verified\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("no_prediction"));
    }

    @Test
    void repredictWhileJobActiveIsConflict() throws Exception {
        Actor p = patient();
        Actor d = doctor();
        String id = uploadOk(p);
        UP.mlMode.set(FakeUpstreams.MlMode.DOWN);
        mvc.perform(post(BASE + "/" + id + "/repredict").header(HttpHeaders.AUTHORIZATION, "Bearer " + d.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("completed"))
                .andExpect(jsonPath("$.prediction.trigger").value("upload"))
                .andExpect(jsonPath("$.prediction_job.status").value("queued"));
        mvc.perform(post(BASE + "/" + id + "/repredict").header(HttpHeaders.AUTHORIZATION, "Bearer " + d.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("prediction_in_progress"));
    }

    @Test
    void newModelLabelsExtendTheCatalog() throws Exception {
        Actor p = patient();
        UP.mlMode.set(FakeUpstreams.MlMode.NEW_LABEL);
        upload(p, wav(5.0, 8000))
                .andExpect(jsonPath("$.prediction.label").value("murmur_suspected"))
                .andExpect(jsonPath("$.prediction.model_name").value("murmur-v2"));
        getAs(p, "/api/v1/labels").andExpect(jsonPath("$[*].code", hasItem("murmur_suspected")));
        getAs(p, BASE + "/stats").andExpect(jsonPath("$.by_label.murmur_suspected").value(1));
    }

    @Test
    void modelsAreProxiedFromTheAiService() throws Exception {
        Actor d = doctor();
        getAs(d, "/api/v1/models")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active_model").value("fake-v1"))
                .andExpect(jsonPath("$.models[0].license").value("MIT"));
        getAs(d, "/api/v1/labels").andExpect(status().isOk())
                .andExpect(jsonPath("$[*].code", hasItem("poor_quality")));
    }

    // ------------------------------------------------------------------ delete & audit

    @Test
    void softDeleteHidesRecordingButKeepsRow() throws Exception {
        Actor p = patient();
        String id = uploadOk(p);
        mvc.perform(delete(BASE + "/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + p.token()))
                .andExpect(status().isNoContent());
        getAs(p, BASE + "/" + id).andExpect(status().isNotFound());
        getAs(p, BASE).andExpect(jsonPath("$.total").value(0));
        Map<String, Object> row = jdbc.sql("select deleted_at, deleted_by from detections where id = cast(? as uuid)")
                .param(id).query().singleRow();
        assertThat(row.get("deleted_at")).isNotNull();
        assertThat(row.get("deleted_by").toString()).isEqualTo(p.id().toString());
    }

    @Test
    void viewsAndChangesAreAuditedWithoutNoteText() throws Exception {
        Actor p = patient();
        Actor d = doctor();
        String id = uploadOk(p);
        getAs(d, BASE + "/" + id).andExpect(status().isOk());
        verify(d, id, "{\"verification_status\":\"verified\",\"doctor_note\":\"Rahasia klinis pasien\"}");

        List<Map<String, Object>> rows = jdbc.sql("""
                        select action, actor_id::text as actor, actor_role, patient_id::text as patient, metadata::text as meta
                        from audit_logs where detection_id = cast(? as uuid) order by id""")
                .param(id).query().listOfRows();
        assertThat(rows).extracting(r -> r.get("action")).containsSubsequence(
                "detection.created", "detection.prediction_completed", "detection.viewed",
                "detection.verified", "detection.note_updated");
        assertThat(rows).filteredOn(r -> "detection.viewed".equals(r.get("action")))
                .allSatisfy(r -> {
                    assertThat(r.get("actor")).isEqualTo(d.id().toString());
                    assertThat(r.get("actor_role")).isEqualTo("doctor");
                    assertThat(r.get("patient")).isEqualTo(p.id().toString());
                });
        assertThat(rows).allSatisfy(r -> assertThat((String) r.get("meta")).doesNotContain("Rahasia"));
    }

    @Test
    void auditLogIsAppendOnly() {
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.sql("delete from audit_logs").update())
                .hasMessageContaining("append-only");
    }

    private org.springframework.test.web.servlet.ResultActions verify(Actor doctor, String id, String json)
            throws Exception {
        return mvc.perform(patch(BASE + "/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + doctor.token())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
