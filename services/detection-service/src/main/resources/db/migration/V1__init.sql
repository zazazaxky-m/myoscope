-- detection_db schema, designed from scratch for Myoscope (see docs/ARCHITECTURE.md §5.2).
-- User ids (patient_id, doctor_id, ...) refer to auth_db.users.id; there are no cross-database FKs.

CREATE TABLE prediction_labels (
    code       text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{1,63}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO prediction_labels (code) VALUES ('normal'), ('abnormal'), ('poor_quality');

CREATE TABLE detections (
    id                      uuid PRIMARY KEY,
    patient_id              uuid        NOT NULL,
    uploaded_by             uuid        NOT NULL,
    uploaded_by_role        text        NOT NULL CHECK (uploaded_by_role IN ('patient', 'doctor')),
    status                  text        NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
    failure_code            text,
    audio_object_key        text        NOT NULL UNIQUE,
    audio_content_type      text        NOT NULL,
    audio_size_bytes        integer     NOT NULL CHECK (audio_size_bytes > 0),
    audio_sha256            char(64)    NOT NULL,
    audio_duration_sec      numeric(7, 3) NOT NULL CHECK (audio_duration_sec > 0),
    audio_sample_rate_hz    integer     NOT NULL CHECK (audio_sample_rate_hz > 0),
    audio_channels          smallint    NOT NULL CHECK (audio_channels > 0),
    audio_container         text        NOT NULL,
    audio_codec             text        NOT NULL,
    auscultation_site       text CHECK (auscultation_site IN ('aortic', 'pulmonic', 'tricuspid', 'mitral', 'other')),
    latest_prediction_id    uuid,
    verification_status     text        NOT NULL DEFAULT 'unverified'
                                        CHECK (verification_status IN ('unverified', 'verified')),
    current_verification_id uuid,
    doctor_note             text CHECK (length(doctor_note) <= 5000),
    note_updated_by         uuid,
    note_updated_at         timestamptz,
    created_at              timestamptz NOT NULL,
    updated_at              timestamptz NOT NULL,
    deleted_at              timestamptz,
    deleted_by              uuid
);
CREATE INDEX detections_patient_idx ON detections (patient_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX detections_verification_idx ON detections (verification_status, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX detections_created_idx ON detections (created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX detections_pending_idx ON detections (status) WHERE status = 'pending';

-- Append-only: a re-prediction adds a row, earlier results are kept.
CREATE TABLE predictions (
    id             uuid PRIMARY KEY,
    detection_id   uuid        NOT NULL REFERENCES detections (id),
    label          text        NOT NULL REFERENCES prediction_labels (code),
    probabilities  jsonb       NOT NULL CHECK (jsonb_typeof(probabilities) = 'object'),
    windows        jsonb       NOT NULL CHECK (jsonb_typeof(windows) = 'array'),
    model_name     text        NOT NULL,
    model_version  text        NOT NULL,
    model_revision text,
    trigger        text        NOT NULL CHECK (trigger IN ('upload', 'retry', 'repredict')),
    requested_by   uuid,
    inference_ms   integer     NOT NULL CHECK (inference_ms >= 0),
    created_at     timestamptz NOT NULL
);
CREATE INDEX predictions_detection_idx ON predictions (detection_id, created_at DESC);
CREATE INDEX predictions_label_idx ON predictions (label);

ALTER TABLE detections ADD CONSTRAINT detections_latest_prediction_fk
    FOREIGN KEY (latest_prediction_id) REFERENCES predictions (id);

-- Append-only: every verification refers to the prediction the doctor reviewed.
CREATE TABLE verifications (
    id            uuid PRIMARY KEY,
    detection_id  uuid        NOT NULL REFERENCES detections (id),
    prediction_id uuid        NOT NULL REFERENCES predictions (id),
    doctor_id     uuid        NOT NULL,
    doctor_label  text REFERENCES prediction_labels (code),
    created_at    timestamptz NOT NULL
);
CREATE INDEX verifications_detection_idx ON verifications (detection_id, created_at DESC);

ALTER TABLE detections ADD CONSTRAINT detections_current_verification_fk
    FOREIGN KEY (current_verification_id) REFERENCES verifications (id);

-- Work queue for predictions (uploads while ml-service is down, retries, re-predictions).
CREATE TABLE prediction_jobs (
    id              uuid PRIMARY KEY,
    detection_id    uuid        NOT NULL REFERENCES detections (id),
    trigger         text        NOT NULL CHECK (trigger IN ('upload', 'repredict')),
    requested_by    uuid,
    status          text        NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    attempts        integer     NOT NULL DEFAULT 0,
    max_attempts    integer     NOT NULL,
    next_attempt_at timestamptz NOT NULL,
    locked_at       timestamptz,
    last_error_code text,
    created_at      timestamptz NOT NULL,
    updated_at      timestamptz NOT NULL
);
CREATE UNIQUE INDEX prediction_jobs_one_active ON prediction_jobs (detection_id)
    WHERE status IN ('queued', 'running');
CREATE INDEX prediction_jobs_due_idx ON prediction_jobs (next_attempt_at) WHERE status = 'queued';
CREATE INDEX prediction_jobs_detection_idx ON prediction_jobs (detection_id, created_at DESC);

-- Who viewed or changed health data, and when. Never holds note text or audio.
CREATE TABLE audit_logs (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    actor_id     uuid,
    actor_role   text,
    action       text        NOT NULL,
    detection_id uuid,
    patient_id   uuid,
    request_id   text,
    ip           inet,
    metadata     jsonb       NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_logs_patient_idx ON audit_logs (patient_id, occurred_at DESC);
CREATE INDEX audit_logs_detection_idx ON audit_logs (detection_id, occurred_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id, occurred_at DESC);

CREATE FUNCTION forbid_audit_modification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit log rows are append-only';
END;
$$;
CREATE TRIGGER audit_logs_append_only
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION forbid_audit_modification();
