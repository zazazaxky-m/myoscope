package id.myoscope.detection.prediction;

import id.myoscope.detection.ml.MlClient;
import id.myoscope.detection.storage.AudioStorage;
import id.myoscope.detection.store.DetectionStore;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Best-effort start-up work: create the audio bucket and learn the active model's labels. */
@Component
public class StartupTasks {

    private static final Logger log = LoggerFactory.getLogger(StartupTasks.class);

    private final AudioStorage storage;
    private final MlClient ml;
    private final DetectionStore store;

    public StartupTasks(AudioStorage storage, MlClient ml, DetectionStore store) {
        this.storage = storage;
        this.ml = ml;
        this.store = store;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        try {
            storage.ensureBucket();
        } catch (RuntimeException e) {
            log.atWarn().addKeyValue("error", e.getClass().getSimpleName()).log("bucket_check_failed");
        }
        syncLabels();
    }

    /** Adds labels of registered models to the label catalog (new models may bring new labels). */
    @SuppressWarnings("unchecked")
    public void syncLabels() {
        try {
            Map<String, Object> models = ml.models();
            Set<String> labels = new HashSet<>();
            for (Object model : (List<Object>) models.getOrDefault("models", List.of())) {
                if (model instanceof Map<?, ?> m && m.get("labels") instanceof List<?> l) {
                    l.forEach(code -> labels.add(String.valueOf(code)));
                }
            }
            labels.removeIf(code -> !code.matches("^[a-z][a-z0-9_]{1,63}$"));
            store.ensureLabels(labels);
            log.atInfo().addKeyValue("labels", labels.size()).log("labels_synced");
        } catch (MlClient.Transient | ClassCastException e) {
            log.atInfo().log("labels_sync_skipped_ml_unavailable");
        }
    }
}
