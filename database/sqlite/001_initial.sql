-- Spotr schema v1. See docs/data-model.md before implementing writers.
-- SQLite connections MUST enable foreign_keys; timestamps use UTC RFC 3339.
PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL,
    display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE devices (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    revoked_at TEXT,
    UNIQUE (owner_id, id)
);
CREATE TABLE user_preferences (
    owner_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weight_unit TEXT NOT NULL DEFAULT 'kg' CHECK (weight_unit IN ('kg', 'lb')),
    distance_unit TEXT NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km', 'mi')),
    settings TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings) AND json_type(settings) = 'object'),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE exercise_sources (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    license_name TEXT NOT NULL,
    license_url TEXT NOT NULL,
    version TEXT NOT NULL,
    imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (source_url, version)
);
CREATE TABLE exercises (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    source_id TEXT REFERENCES exercise_sources(id),
    source_key TEXT,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    category TEXT NOT NULL CHECK (category IN ('strength', 'cardio', 'mobility', 'other')),
    equipment TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(equipment) AND json_type(equipment) = 'array'),
    instructions TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (source_id, source_key),
    CHECK ((source_id IS NULL AND source_key IS NULL) OR
           (source_id IS NOT NULL AND source_key IS NOT NULL AND owner_id IS NULL)),
    UNIQUE (owner_id, id)
);
CREATE TABLE exercise_aliases (
    id TEXT PRIMARY KEY NOT NULL,
    exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    locale TEXT NOT NULL DEFAULT 'en',
    alias TEXT NOT NULL CHECK (length(trim(alias)) > 0)
);
CREATE UNIQUE INDEX exercise_alias_global ON exercise_aliases(exercise_id, locale, alias) WHERE owner_id IS NULL;
CREATE UNIQUE INDEX exercise_alias_personal ON exercise_aliases(owner_id, exercise_id, locale, alias) WHERE owner_id IS NOT NULL;
CREATE TABLE measurement_definitions (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    code TEXT NOT NULL CHECK (length(trim(code)) > 0),
    label TEXT NOT NULL,
    dimension TEXT NOT NULL,
    canonical_unit TEXT NOT NULL,
    allowed_units TEXT NOT NULL CHECK (json_valid(allowed_units) AND json_type(allowed_units) = 'array'),
    minimum_value DOUBLE PRECISION,
    maximum_value DOUBLE PRECISION,
    archived_at TEXT,
    CHECK (minimum_value IS NULL OR maximum_value IS NULL OR minimum_value <= maximum_value)
);
CREATE UNIQUE INDEX measurement_global_code ON measurement_definitions(code) WHERE owner_id IS NULL;
CREATE UNIQUE INDEX measurement_personal_code ON measurement_definitions(owner_id, code) WHERE owner_id IS NOT NULL;
CREATE TABLE exercise_measurements (
    exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    measurement_id TEXT NOT NULL REFERENCES measurement_definitions(id),
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (exercise_id, measurement_id)
);
-- Streams hold identity only. Their mutable state is reconstructed from events.
CREATE TABLE streams (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('workout', 'routine')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (owner_id, id)
);
CREATE TABLE events (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL,
    stream_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    device_sequence INTEGER NOT NULL CHECK (typeof(device_sequence) = 'integer' AND device_sequence BETWEEN 1 AND 9007199254740991),
    lamport INTEGER NOT NULL CHECK (typeof(lamport) = 'integer' AND lamport BETWEEN 1 AND 9007199254740991),
    event_type TEXT NOT NULL CHECK (event_type IN ('command', 'undo', 'restore')),
    target_event_id TEXT,
    schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version = 1),
    occurred_at TEXT NOT NULL,
    payload TEXT NOT NULL CHECK (json_valid(payload) AND json_type(payload) = 'object'),
    FOREIGN KEY (owner_id, stream_id) REFERENCES streams(owner_id, id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id, device_id) REFERENCES devices(owner_id, id),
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

CREATE TRIGGER events_no_update BEFORE UPDATE ON events BEGIN
    SELECT RAISE(ABORT, 'events are append-only');
END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
WHEN EXISTS (SELECT 1 FROM streams WHERE id = OLD.stream_id)
BEGIN
    SELECT RAISE(ABORT, 'delete the stream for explicit erasure; use events for edits');
END;
CREATE TRIGGER events_validate_target BEFORE INSERT ON events
WHEN NEW.target_event_id IS NOT NULL
BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM events WHERE id = NEW.target_event_id
          AND owner_id = NEW.owner_id AND stream_id = NEW.stream_id
          AND event_type = 'command' AND lamport < NEW.lamport
    ) THEN RAISE(ABORT, 'undo/restore must target an earlier command in this stream') END;
END;
CREATE TRIGGER aliases_validate_owner BEFORE INSERT ON exercise_aliases BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM exercises WHERE id = NEW.exercise_id
          AND (owner_id IS NULL OR owner_id = NEW.owner_id)
    ) THEN RAISE(ABORT, 'alias cannot reference another user exercise') END;
END;
CREATE TRIGGER aliases_validate_owner_update BEFORE UPDATE ON exercise_aliases BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM exercises WHERE id = NEW.exercise_id
          AND (owner_id IS NULL OR owner_id = NEW.owner_id)
    ) THEN RAISE(ABORT, 'alias cannot reference another user exercise') END;
END;
CREATE TRIGGER exercise_measurements_validate BEFORE INSERT ON exercise_measurements BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM exercises e JOIN measurement_definitions m ON m.id = NEW.measurement_id
        WHERE e.id = NEW.exercise_id AND (m.owner_id IS NULL OR m.owner_id = e.owner_id)
    ) THEN RAISE(ABORT, 'exercise cannot reference another user measurement') END;
END;
CREATE TRIGGER exercise_measurements_validate_update BEFORE UPDATE ON exercise_measurements BEGIN
    SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM exercises e JOIN measurement_definitions m ON m.id = NEW.measurement_id
        WHERE e.id = NEW.exercise_id AND (m.owner_id IS NULL OR m.owner_id = e.owner_id)
    ) THEN RAISE(ABORT, 'exercise cannot reference another user measurement') END;
END;
CREATE TRIGGER events_payload_shape BEFORE INSERT ON events BEGIN
    SELECT CASE WHEN NEW.event_type = 'command' AND (
        COALESCE(json_type(NEW.payload, '$.operations'), '') <> 'array'
        OR COALESCE(json_array_length(NEW.payload, '$.operations'), 0) = 0
        OR COALESCE(json_extract(NEW.payload, '$.source'), '') NOT IN ('manual', 'voice', 'template', 'import')
    ) OR NEW.event_type IN ('undo', 'restore') AND EXISTS (SELECT 1 FROM json_each(NEW.payload))
    THEN RAISE(ABORT, 'invalid event payload envelope') END;
END;
CREATE TRIGGER devices_owner_fixed BEFORE UPDATE OF owner_id ON devices WHEN OLD.owner_id IS NOT NEW.owner_id BEGIN SELECT RAISE(ABORT, 'ownership is immutable'); END;
CREATE TRIGGER streams_owner_fixed BEFORE UPDATE OF owner_id ON streams WHEN OLD.owner_id IS NOT NEW.owner_id BEGIN SELECT RAISE(ABORT, 'ownership is immutable'); END;
CREATE TRIGGER exercises_owner_fixed BEFORE UPDATE OF owner_id ON exercises WHEN OLD.owner_id IS NOT NEW.owner_id BEGIN SELECT RAISE(ABORT, 'ownership is immutable'); END;
CREATE TRIGGER measurement_definitions_owner_fixed BEFORE UPDATE OF owner_id ON measurement_definitions WHEN OLD.owner_id IS NOT NEW.owner_id BEGIN SELECT RAISE(ABORT, 'ownership is immutable'); END;
CREATE TRIGGER exercise_aliases_owner_fixed BEFORE UPDATE OF owner_id ON exercise_aliases WHEN OLD.owner_id IS NOT NEW.owner_id BEGIN SELECT RAISE(ABORT, 'ownership is immutable'); END;
COMMIT;
