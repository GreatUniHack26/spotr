-- Spotr schema v1. See docs/data-model.md before implementing writers.
-- PostgreSQL 17; use non-owner runtime roles and transaction-local identity.
BEGIN;
CREATE TABLE users (
    id UUID PRIMARY KEY NOT NULL,
    display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE devices (
    id UUID PRIMARY KEY NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMPTZ,
    UNIQUE (owner_id, id)
);
CREATE TABLE user_preferences (
    owner_id UUID PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weight_unit TEXT NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
    distance_unit TEXT NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km', 'mi')),
    settings JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(settings) = 'object'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE exercise_sources (
    id UUID PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    license_name TEXT NOT NULL,
    license_url TEXT NOT NULL,
    version TEXT NOT NULL,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (source_url, version)
);
CREATE TABLE exercises (
    id UUID PRIMARY KEY NOT NULL,
    owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
    source_id UUID REFERENCES exercise_sources(id),
    source_key TEXT,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    category TEXT NOT NULL CHECK (category IN ('strength', 'cardio', 'mobility', 'other')),
    equipment JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(equipment) = 'array'),
    instructions TEXT,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (source_id, source_key),
    CHECK ((source_id IS NULL AND source_key IS NULL) OR
           (source_id IS NOT NULL AND source_key IS NOT NULL AND owner_id IS NULL)),
    UNIQUE (owner_id, id)
);
CREATE TABLE exercise_aliases (
    id UUID PRIMARY KEY NOT NULL,
    exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
    locale TEXT NOT NULL DEFAULT 'en',
    alias TEXT NOT NULL CHECK (length(trim(alias)) > 0)
);
CREATE UNIQUE INDEX exercise_alias_global ON exercise_aliases(exercise_id, locale, alias) WHERE owner_id IS NULL;
CREATE UNIQUE INDEX exercise_alias_personal ON exercise_aliases(owner_id, exercise_id, locale, alias) WHERE owner_id IS NOT NULL;
CREATE TABLE measurement_definitions (
    id UUID PRIMARY KEY NOT NULL,
    owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
    code TEXT NOT NULL CHECK (length(trim(code)) > 0),
    label TEXT NOT NULL,
    dimension TEXT NOT NULL,
    canonical_unit TEXT NOT NULL,
    allowed_units JSONB NOT NULL CHECK (jsonb_typeof(allowed_units) = 'array'),
    minimum_value DOUBLE PRECISION,
    maximum_value DOUBLE PRECISION,
    archived_at TIMESTAMPTZ,
    CHECK (minimum_value IS NULL OR maximum_value IS NULL OR minimum_value <= maximum_value)
);
CREATE UNIQUE INDEX measurement_global_code ON measurement_definitions(code) WHERE owner_id IS NULL;
CREATE UNIQUE INDEX measurement_personal_code ON measurement_definitions(owner_id, code) WHERE owner_id IS NOT NULL;
CREATE TABLE exercise_measurements (
    exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    measurement_id UUID NOT NULL REFERENCES measurement_definitions(id) DEFERRABLE INITIALLY DEFERRED,
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (exercise_id, measurement_id)
);
-- Streams hold identity only. Their mutable state is reconstructed from events.
CREATE TABLE streams (
    id UUID PRIMARY KEY NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('workout', 'routine')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (owner_id, id)
);
CREATE TABLE events (
    id UUID PRIMARY KEY NOT NULL,
    owner_id UUID NOT NULL,
    stream_id UUID NOT NULL,
    device_id UUID NOT NULL,
    device_sequence BIGINT NOT NULL CHECK (device_sequence BETWEEN 1 AND 9007199254740991),
    lamport BIGINT NOT NULL CHECK (lamport BETWEEN 1 AND 9007199254740991),
    event_type TEXT NOT NULL CHECK (event_type IN ('command', 'undo', 'restore')),
    target_event_id UUID,
    schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version = 1),
    occurred_at TIMESTAMPTZ NOT NULL,
    payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    FOREIGN KEY (owner_id, stream_id) REFERENCES streams(owner_id, id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id, device_id) REFERENCES devices(owner_id, id) DEFERRABLE INITIALLY DEFERRED,
    UNIQUE (owner_id, stream_id, id),
    FOREIGN KEY (owner_id, stream_id, target_event_id) REFERENCES events(owner_id, stream_id, id) ON DELETE CASCADE,
    UNIQUE (device_id, device_sequence),
    CHECK ((event_type = 'command' AND target_event_id IS NULL) OR
           (event_type IN ('undo', 'restore') AND target_event_id IS NOT NULL)),
    CHECK (target_event_id IS NULL OR target_event_id <> id)
);
CREATE INDEX events_replay ON events(stream_id, lamport, device_id, device_sequence, id);
CREATE INDEX events_target ON events(target_event_id) WHERE target_event_id IS NOT NULL;
CREATE INDEX exercises_owner ON exercises(owner_id);
CREATE INDEX aliases_lookup ON exercise_aliases(locale, alias);
CREATE INDEX streams_owner ON streams(owner_id, kind);
CREATE INDEX devices_owner ON devices(owner_id);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000001', 'reps', 'Repetitions', 'count', 'rep', '["rep"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000002', 'weight', 'Combined external weight', 'mass', 'kg', '["kg", "lb"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000003', 'assistance', 'Assistance weight', 'mass', 'kg', '["kg", "lb"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000004', 'duration', 'Duration', 'time', 's', '["s", "min", "h"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000005', 'distance', 'Distance', 'length', 'm', '["m", "km", "mi"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000006', 'rpe', 'Rate of perceived exertion', 'rating', 'score', '["score"]', 0, 10);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000007', 'rir', 'Repetitions in reserve', 'count', 'rep', '["rep"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000008', 'rest', 'Actual rest duration', 'time', 's', '["s", "min"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000009', 'heart_rate', 'Heart rate', 'frequency', 'bpm', '["bpm"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000010', 'speed', 'Speed', 'speed', 'm/s', '["m/s", "km/h", "mph"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000011', 'incline', 'Incline', 'ratio', 'percent', '["percent"]', -100, 100);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000012', 'cadence', 'Cadence', 'frequency', 'rpm', '["rpm", "steps/min"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000013', 'power', 'Power', 'power', 'W', '["W"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000014', 'energy', 'Energy', 'energy', 'kcal', '["kcal", "kJ"]', 0, NULL);
INSERT INTO measurement_definitions (id, code, label, dimension, canonical_unit, allowed_units, minimum_value, maximum_value) VALUES ('00000000-0000-4000-8000-000000000015', 'elevation', 'Elevation gain', 'length', 'm', '["m", "ft"]', 0, NULL);

-- No auth-provider assumption: trusted API maps (issuer, subject) to an internal user.
CREATE TABLE auth_identities (
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (issuer, subject)
);
CREATE TABLE stream_shares (
    stream_id UUID NOT NULL,
    owner_id UUID NOT NULL,
    recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMPTZ,
    PRIMARY KEY (stream_id, recipient_id),
    FOREIGN KEY (owner_id, stream_id) REFERENCES streams(owner_id, id) ON DELETE CASCADE,
    CHECK (owner_id <> recipient_id)
);
CREATE INDEX shares_recipient ON stream_shares(recipient_id, stream_id) WHERE revoked_at IS NULL;
-- These records are authoritative on the server and must never be blindly synced.
CREATE TABLE voice_consents (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    level TEXT NOT NULL CHECK (level IN ('metadata', 'raw')),
    purpose TEXT NOT NULL DEFAULT 'stt_improvement' CHECK (purpose = 'stt_improvement'),
    notice_version TEXT NOT NULL CHECK (length(trim(notice_version)) > 0),
    granted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    withdrawn_at TIMESTAMPTZ,
    CHECK (withdrawn_at IS NULL OR withdrawn_at >= granted_at),
    UNIQUE (owner_id, id)
);
CREATE UNIQUE INDEX voice_one_active_consent ON voice_consents(owner_id) WHERE withdrawn_at IS NULL;
CREATE TABLE voice_samples (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL,
    consent_id UUID NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL,
    metadata JSONB NOT NULL CHECK (jsonb_typeof(metadata) = 'object'),
    metadata_expires_at TIMESTAMPTZ NOT NULL,
    audio_object_key TEXT UNIQUE,
    audio_media_type TEXT,
    audio_sha256 TEXT,
    audio_expires_at TIMESTAMPTZ,
    FOREIGN KEY (owner_id, consent_id) REFERENCES voice_consents(owner_id, id) ON DELETE CASCADE,
    CHECK (metadata_expires_at > captured_at),
    CHECK ((audio_object_key IS NULL AND audio_media_type IS NULL AND audio_sha256 IS NULL AND audio_expires_at IS NULL)
        OR (audio_object_key IS NOT NULL AND audio_media_type IS NOT NULL
            AND audio_sha256 IS NOT NULL AND audio_expires_at IS NOT NULL
            AND audio_sha256 ~ '^[0-9a-f]{64}$' AND audio_expires_at > captured_at
            AND audio_expires_at <= metadata_expires_at))
);
CREATE INDEX voice_metadata_expiry ON voice_samples(metadata_expires_at);
CREATE INDEX voice_audio_expiry ON voice_samples(audio_expires_at) WHERE audio_object_key IS NOT NULL;
-- Durable outbox survives user/sample erasure so external objects can be deleted.
CREATE TABLE audio_deletion_jobs (
    object_key TEXT PRIMARY KEY,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ
);
CREATE TABLE training_exports (
    id UUID PRIMARY KEY,
    object_key TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL,
    invalidated_at TIMESTAMPTZ,
    CHECK (expires_at > created_at)
);
CREATE TABLE training_export_samples (
    export_id UUID NOT NULL REFERENCES training_exports(id) ON DELETE CASCADE,
    sample_id UUID NOT NULL REFERENCES voice_samples(id) ON DELETE CASCADE,
    PRIMARY KEY (export_id, sample_id)
);
CREATE INDEX training_samples_lookup ON training_export_samples(sample_id);
CREATE FUNCTION validate_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'events are append-only'; END IF;
    IF TG_OP = 'DELETE' THEN
        IF EXISTS (SELECT 1 FROM streams WHERE id = OLD.stream_id) THEN
            RAISE EXCEPTION 'delete the stream for explicit erasure; use events for edits';
        END IF;
        RETURN OLD;
    END IF;
    IF NEW.target_event_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM events WHERE id = NEW.target_event_id
          AND owner_id = NEW.owner_id AND stream_id = NEW.stream_id
          AND event_type = 'command' AND lamport < NEW.lamport
    ) THEN RAISE EXCEPTION 'undo/restore must target an earlier command in this stream'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER events_guard BEFORE INSERT OR UPDATE OR DELETE ON events FOR EACH ROW EXECUTE FUNCTION validate_event();
CREATE FUNCTION validate_catalogue_reference() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'exercise_aliases' THEN
        IF NOT EXISTS (SELECT 1 FROM exercises WHERE id = NEW.exercise_id
                       AND (owner_id IS NULL OR owner_id = NEW.owner_id)) THEN
            RAISE EXCEPTION 'alias cannot reference another user exercise';
        END IF;
    ELSE
        IF NOT EXISTS (SELECT 1 FROM exercises e JOIN measurement_definitions m ON m.id = NEW.measurement_id
                       WHERE e.id = NEW.exercise_id AND (m.owner_id IS NULL OR m.owner_id = e.owner_id)) THEN
            RAISE EXCEPTION 'exercise cannot reference another user measurement';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER aliases_guard BEFORE INSERT OR UPDATE ON exercise_aliases FOR EACH ROW EXECUTE FUNCTION validate_catalogue_reference();
CREATE TRIGGER exercise_measurements_guard BEFORE INSERT OR UPDATE ON exercise_measurements FOR EACH ROW EXECUTE FUNCTION validate_catalogue_reference();
CREATE FUNCTION validate_voice_sample() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE consent voice_consents;
BEGIN
    IF TG_OP = 'UPDATE' AND (NEW.id IS DISTINCT FROM OLD.id
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.consent_id IS DISTINCT FROM OLD.consent_id
       OR NEW.captured_at IS DISTINCT FROM OLD.captured_at) THEN
        RAISE EXCEPTION 'voice capture identity is immutable';
    END IF;
    SELECT * INTO consent FROM voice_consents WHERE id = NEW.consent_id AND owner_id = NEW.owner_id FOR UPDATE;
    IF NOT FOUND OR consent.withdrawn_at IS NOT NULL OR NEW.captured_at < consent.granted_at
       OR NEW.captured_at > CURRENT_TIMESTAMP THEN
        RAISE EXCEPTION 'active consent covering capture is required';
    END IF;
    IF NEW.audio_object_key IS NOT NULL AND consent.level <> 'raw' THEN
        RAISE EXCEPTION 'raw audio requires raw consent';
    END IF;
    IF NEW.metadata_expires_at > NEW.captured_at + INTERVAL '12 months'
       OR NEW.audio_expires_at > NEW.captured_at + INTERVAL '90 days' THEN
        RAISE EXCEPTION 'voice retention exceeds policy';
    END IF;
    IF NEW.metadata_expires_at <= CURRENT_TIMESTAMP OR NEW.audio_expires_at <= CURRENT_TIMESTAMP THEN
        RAISE EXCEPTION 'expired voice data cannot be retained';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER voice_sample_guard BEFORE INSERT OR UPDATE ON voice_samples FOR EACH ROW EXECUTE FUNCTION validate_voice_sample();
CREATE FUNCTION queue_voice_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.audio_object_key IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.audio_object_key IS DISTINCT FROM OLD.audio_object_key) THEN
        INSERT INTO audio_deletion_jobs(object_key) VALUES (OLD.audio_object_key)
        ON CONFLICT (object_key) DO UPDATE SET requested_at = EXCLUDED.requested_at, completed_at = NULL;
    END IF;
    UPDATE training_exports SET invalidated_at = COALESCE(invalidated_at, CURRENT_TIMESTAMP)
    WHERE id IN (SELECT export_id FROM training_export_samples WHERE sample_id = OLD.id);
    INSERT INTO audio_deletion_jobs(object_key)
    SELECT object_key FROM training_exports WHERE invalidated_at IS NOT NULL
      AND id IN (SELECT export_id FROM training_export_samples WHERE sample_id = OLD.id)
    ON CONFLICT (object_key) DO UPDATE SET requested_at = EXCLUDED.requested_at, completed_at = NULL;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER voice_erasure BEFORE DELETE OR UPDATE ON voice_samples FOR EACH ROW EXECUTE FUNCTION queue_voice_erasure();
CREATE FUNCTION withdraw_voice_consent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.withdrawn_at IS NOT NULL OR NEW.id <> OLD.id OR NEW.owner_id <> OLD.owner_id
       OR NEW.level <> OLD.level OR NEW.purpose <> OLD.purpose
       OR NEW.notice_version <> OLD.notice_version OR NEW.granted_at <> OLD.granted_at THEN
        RAISE EXCEPTION 'consent can only be withdrawn; create a new record for a new grant';
    END IF;
    IF NEW.withdrawn_at IS NULL THEN RAISE EXCEPTION 'withdrawal timestamp is required'; END IF;
    DELETE FROM voice_samples WHERE consent_id = OLD.id;
    RETURN NEW;
END $$;
CREATE TRIGGER consent_withdrawal BEFORE UPDATE ON voice_consents FOR EACH ROW EXECUTE FUNCTION withdraw_voice_consent();

-- Runtime roles must NOT own tables or have BYPASSRLS. Do not expose SET app.user_id to clients.
CREATE FUNCTION requesting_user_id() RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE measurement_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE streams ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE stream_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE audio_deletion_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_export_samples ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner_access ON users USING (id = requesting_user_id()) WITH CHECK (id = requesting_user_id());
CREATE POLICY owner_access ON devices USING (owner_id = requesting_user_id()) WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_access ON user_preferences USING (owner_id = requesting_user_id()) WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY catalogue_read ON exercises FOR SELECT USING (owner_id IS NULL OR owner_id = requesting_user_id());
CREATE POLICY owner_insert ON exercises FOR INSERT WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_update ON exercises FOR UPDATE USING (owner_id = requesting_user_id()) WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_delete ON exercises FOR DELETE USING (owner_id = requesting_user_id());
CREATE POLICY catalogue_read ON exercise_aliases FOR SELECT USING (owner_id IS NULL OR owner_id = requesting_user_id());
CREATE POLICY owner_insert ON exercise_aliases FOR INSERT WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_update ON exercise_aliases FOR UPDATE USING (owner_id = requesting_user_id()) WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_delete ON exercise_aliases FOR DELETE USING (owner_id = requesting_user_id());
CREATE POLICY catalogue_read ON measurement_definitions FOR SELECT USING (owner_id IS NULL OR owner_id = requesting_user_id());
CREATE POLICY owner_insert ON measurement_definitions FOR INSERT WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_update ON measurement_definitions FOR UPDATE USING (owner_id = requesting_user_id()) WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY owner_delete ON measurement_definitions FOR DELETE USING (owner_id = requesting_user_id());
CREATE POLICY source_read ON exercise_sources FOR SELECT USING (requesting_user_id() IS NOT NULL);
CREATE POLICY shares_read ON stream_shares FOR SELECT USING (owner_id = requesting_user_id() OR recipient_id = requesting_user_id());
CREATE POLICY stream_read ON streams FOR SELECT USING (owner_id = requesting_user_id() OR EXISTS (
    SELECT 1 FROM stream_shares s WHERE s.stream_id = streams.id AND s.recipient_id = requesting_user_id() AND s.revoked_at IS NULL));
CREATE POLICY stream_insert ON streams FOR INSERT WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY event_read ON events FOR SELECT USING (owner_id = requesting_user_id() OR EXISTS (
    SELECT 1 FROM stream_shares s WHERE s.stream_id = events.stream_id AND s.recipient_id = requesting_user_id() AND s.revoked_at IS NULL));
CREATE POLICY event_insert ON events FOR INSERT WITH CHECK (owner_id = requesting_user_id());
CREATE POLICY exercise_measurements_read ON exercise_measurements FOR SELECT USING (EXISTS (
    SELECT 1 FROM exercises e WHERE e.id = exercise_id));
CREATE POLICY exercise_measurements_write ON exercise_measurements FOR ALL USING (EXISTS (
    SELECT 1 FROM exercises e WHERE e.id = exercise_id AND e.owner_id = requesting_user_id())) WITH CHECK (EXISTS (
    SELECT 1 FROM exercises e WHERE e.id = exercise_id AND e.owner_id = requesting_user_id()));
-- Intentionally no client policies for identity, voice, exports, deletion jobs or share writes.
ALTER TABLE events ADD CONSTRAINT event_payload_shape CHECK ((event_type = 'command' AND jsonb_typeof(payload->'operations') = 'array' AND jsonb_array_length(payload->'operations') > 0 AND payload->>'source' IN ('manual', 'voice', 'template', 'import') AND payload ? 'operations' AND payload ? 'source' AND payload->>'source' IS NOT NULL) OR (event_type IN ('undo', 'restore') AND payload = '{}'::jsonb));
CREATE FUNCTION fixed_owner() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF OLD.owner_id IS DISTINCT FROM NEW.owner_id THEN RAISE EXCEPTION 'ownership is immutable'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER devices_owner_fixed BEFORE UPDATE OF owner_id ON devices FOR EACH ROW EXECUTE FUNCTION fixed_owner();
CREATE TRIGGER streams_owner_fixed BEFORE UPDATE OF owner_id ON streams FOR EACH ROW EXECUTE FUNCTION fixed_owner();
CREATE TRIGGER exercises_owner_fixed BEFORE UPDATE OF owner_id ON exercises FOR EACH ROW EXECUTE FUNCTION fixed_owner();
CREATE TRIGGER measurement_definitions_owner_fixed BEFORE UPDATE OF owner_id ON measurement_definitions FOR EACH ROW EXECUTE FUNCTION fixed_owner();
CREATE TRIGGER exercise_aliases_owner_fixed BEFORE UPDATE OF owner_id ON exercise_aliases FOR EACH ROW EXECUTE FUNCTION fixed_owner();
CREATE FUNCTION validate_training_sample() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    PERFORM 1 FROM voice_consents c JOIN voice_samples s ON s.consent_id = c.id
    JOIN training_exports e ON e.id = NEW.export_id
    WHERE s.id = NEW.sample_id AND c.withdrawn_at IS NULL
      AND s.metadata_expires_at > CURRENT_TIMESTAMP
      AND (s.audio_object_key IS NULL OR s.audio_expires_at > CURRENT_TIMESTAMP)
      AND e.invalidated_at IS NULL AND e.expires_at > CURRENT_TIMESTAMP
      AND e.expires_at <= s.metadata_expires_at
      AND (s.audio_expires_at IS NULL OR e.expires_at <= s.audio_expires_at)
    FOR UPDATE OF c, s, e;
    IF NOT FOUND THEN RAISE EXCEPTION 'training export requires unexpired sample and active consent'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER training_sample_guard BEFORE INSERT OR UPDATE ON training_export_samples FOR EACH ROW EXECUTE FUNCTION validate_training_sample();
CREATE FUNCTION queue_export_erasure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    INSERT INTO audio_deletion_jobs(object_key) VALUES (OLD.object_key)
    ON CONFLICT (object_key) DO UPDATE SET requested_at = EXCLUDED.requested_at, completed_at = NULL;
    RETURN OLD;
END $$;
CREATE TRIGGER export_erasure BEFORE DELETE ON training_exports FOR EACH ROW EXECUTE FUNCTION queue_export_erasure();

COMMIT;
