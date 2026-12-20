-- auth_db schema, designed from scratch for Myoscope (see docs/ARCHITECTURE.md §5.1).
-- Status-like columns use text + CHECK so they can be extended by later migrations.

CREATE TABLE users (
    id                  uuid PRIMARY KEY,
    email               text        NOT NULL,
    password_hash       text        NOT NULL,
    role                text        NOT NULL CHECK (role IN ('admin', 'doctor', 'patient')),
    full_name           text        NOT NULL CHECK (length(full_name) BETWEEN 1 AND 200),
    phone               text,
    is_active           boolean     NOT NULL DEFAULT true,
    failed_login_count  integer     NOT NULL DEFAULT 0,
    locked_until        timestamptz,
    last_login_at       timestamptz,
    password_changed_at timestamptz,
    created_at          timestamptz NOT NULL,
    updated_at          timestamptz NOT NULL,
    deactivated_at      timestamptz,
    CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);
CREATE UNIQUE INDEX users_email_uq ON users (email);
CREATE INDEX users_role_name_idx ON users (role, lower(full_name));

CREATE TABLE patient_profiles (
    user_id       uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    date_of_birth date,
    sex           text CHECK (sex IN ('male', 'female')),
    created_at    timestamptz NOT NULL,
    updated_at    timestamptz NOT NULL
);

CREATE TABLE doctor_profiles (
    user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    str_number     text UNIQUE,
    specialization text,
    institution    text,
    created_at     timestamptz NOT NULL,
    updated_at     timestamptz NOT NULL
);

CREATE TABLE refresh_tokens (
    id             uuid PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    family_id      uuid        NOT NULL,
    token_hash     bytea       NOT NULL UNIQUE,
    issued_at      timestamptz NOT NULL,
    expires_at     timestamptz NOT NULL,
    revoked_at     timestamptz,
    revoked_reason text CHECK (revoked_reason IN
        ('logout', 'rotated', 'reuse_detected', 'deactivated', 'password_changed')),
    replaced_by_id uuid REFERENCES refresh_tokens (id)
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE consents (
    id             uuid PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose        text        NOT NULL CHECK (purpose IN ('health_data_processing', 'research_participation')),
    policy_version text        NOT NULL,
    granted_at     timestamptz NOT NULL,
    withdrawn_at   timestamptz
);
CREATE INDEX consents_user_idx ON consents (user_id);

CREATE TABLE auth_audit_logs (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    actor_id       uuid,
    actor_role     text,
    action         text        NOT NULL,
    target_user_id uuid,
    request_id     text,
    ip             inet,
    metadata       jsonb       NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX auth_audit_logs_target_idx ON auth_audit_logs (target_user_id, occurred_at DESC);
CREATE INDEX auth_audit_logs_actor_idx ON auth_audit_logs (actor_id, occurred_at DESC);

-- Audit rows are append-only.
CREATE FUNCTION forbid_audit_modification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit log rows are append-only';
END;
$$;
CREATE TRIGGER auth_audit_logs_append_only
    BEFORE UPDATE OR DELETE ON auth_audit_logs
    FOR EACH ROW EXECUTE FUNCTION forbid_audit_modification();
