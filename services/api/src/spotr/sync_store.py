"""Account-scoped replication of immutable workout events."""

import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from importlib.resources import files
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from jsonschema import Draft202012Validator
from psycopg import Connection, IntegrityError, connect
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
)

MAX_BATCH = 100
MAX_CLOCK = 9_007_199_254_740_991
ORDER = "(lamport, device_id, device_sequence, id)"
EVENT_COLUMNS = (
    "id, owner_id, stream_id, device_id, device_sequence, lamport, "
    "event_type, target_event_id, schema_version, occurred_at, payload"
)
EXERCISE_COLUMNS = (
    "id, owner_id, name, category, equipment, instructions, archived_at, created_at, updated_at"
)


def command_validator() -> Draft202012Validator:
    resource = files("spotr").joinpath("event-v1.schema.json")
    source = resource if resource.is_file() else (
        Path(__file__).resolve().parents[4] / "database" / "contracts" / "event-v1.schema.json"
    )
    schema = json.loads(source.read_text(encoding="utf-8"))
    return Draft202012Validator(
        {"$defs": schema["$defs"], "$ref": "#/$defs/command_payload"},
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


COMMAND_VALIDATOR = command_validator()


class SyncConflict(ValueError):
    pass


class InvalidCursor(ValueError):
    pass


class Row(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    owner_id: UUID


class Stream(Row):
    kind: Literal["workout", "routine"]
    created_at: AwareDatetime


class Exercise(Row):
    name: str
    category: Literal["strength", "cardio", "mobility", "other"]
    equipment: list[str]
    instructions: str | None
    archived_at: AwareDatetime | None
    created_at: AwareDatetime
    updated_at: AwareDatetime

    @field_validator("name")
    @classmethod
    def nonempty_name(cls, value: str) -> str:
        if not value.strip(" "):
            raise ValueError("Exercise name cannot be blank.")
        return value


class Event(Row):
    stream_id: UUID
    device_id: UUID
    device_sequence: int = Field(strict=True, ge=1, le=MAX_CLOCK)
    lamport: int = Field(strict=True, ge=1, le=MAX_CLOCK)
    schema_version: int = Field(strict=True, ge=1, le=1)
    occurred_at: AwareDatetime
    event_type: Literal["command", "undo", "restore"]
    target_event_id: UUID | None
    payload: dict[str, Any]

    def valid_payload(self) -> bool:
        if self.event_type != "command":
            return self.target_event_id not in (None, self.id) and not self.payload
        if self.target_event_id is not None:
            return False
        operations = self.payload.get("operations")
        return isinstance(operations, list) and len(operations) <= 1_000 and COMMAND_VALIDATOR.is_valid(self.payload)


class PushBatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    streams: list[Stream] = Field(max_length=MAX_BATCH)
    exercises: list[Exercise] = Field(max_length=MAX_BATCH)
    events: list[dict[str, Any]] = Field(max_length=MAX_BATCH)
    equipment_preferences: list["EquipmentPreference"] = Field(default_factory=list, max_length=MAX_BATCH)


class SmithBarWeight(BaseModel):
    model_config = ConfigDict(extra="forbid")
    value: float = Field(ge=0, le=100)
    unit: Literal["kg", "lb"]


class ExerciseEquipment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    equipment: Literal["barbell", "dumbbell", "kettlebell", "machine", "cable", "bodyweight", "smith_machine"]
    smithBarWeight: SmithBarWeight | None = None


class EquipmentPreference(Row):
    exercise_id: UUID
    revision: int = Field(strict=True, ge=1, le=MAX_CLOCK)
    preference: ExerciseEquipment | None


class PullCursor(BaseModel):
    owner: UUID
    lamport: int = Field(strict=True, ge=1, le=MAX_CLOCK)
    device_id: UUID
    device_sequence: int = Field(strict=True, ge=1, le=MAX_CLOCK)
    id: UUID
    count: int = Field(strict=True, ge=1)

    def key(self) -> tuple[int, UUID, int, UUID]:
        return (self.lamport, self.device_id, self.device_sequence, self.id)


def exercise_ids(value: object) -> Iterator[UUID]:
    if isinstance(value, list):
        for item in value:
            yield from exercise_ids(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key == "exercise_id" and isinstance(item, str):
                try:
                    yield UUID(item)
                except ValueError:
                    pass
            elif isinstance(item, (list, dict)):
                yield from exercise_ids(item)


class SyncRepository:
    def __init__(self, database_url: str):
        self.database_url = database_url

    @contextmanager
    def transaction(self, user_id: UUID, *, reading: bool = False) -> Iterator[Connection[DictRow]]:
        with connect(self.database_url, row_factory=dict_row, connect_timeout=5) as connection:
            if reading:
                connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            connection.execute("SELECT set_config('app.user_id', %s, true)", (str(user_id),))
            active = connection.execute("SELECT row_security_active('events') AS active").fetchone()
            if not active or not active["active"]:
                raise RuntimeError("The sync database must use a non-owner role subject to RLS.")
            yield connection

    def push(self, user_id: UUID, batch: PushBatch) -> dict[str, Any]:
        if any(row.owner_id != user_id for row in [*batch.streams, *batch.exercises, *batch.equipment_preferences]):
            raise SyncConflict("Metadata owner does not match the authenticated user.")
        accepted: list[UUID] = []
        duplicates: list[UUID] = []
        rejected: list[dict[str, str]] = []
        valid = []
        for raw in batch.events:
            try:
                event = Event.model_validate(raw)
                if event.owner_id != user_id or not event.valid_payload():
                    raise ValueError("Invalid owner or payload.")
                json.dumps(event.payload, allow_nan=False)
                valid.append(event)
            except (ValidationError, ValueError):
                event_id = raw.get("id")
                rejected.append({"event_id": event_id if isinstance(event_id, str) else "", "reason": "invalid_event"})
        valid.sort(key=lambda event: (event.lamport, event.device_id, event.device_sequence, event.id))
        with self.transaction(user_id) as connection:
            connection.execute("INSERT INTO users (id, display_name) VALUES (%s, 'Athlete') ON CONFLICT DO NOTHING", (user_id,))
            if batch.equipment_preferences:
                connection.execute("INSERT INTO user_preferences (owner_id) VALUES (%s) ON CONFLICT DO NOTHING", (user_id,))
                row = connection.execute(
                    "SELECT settings FROM user_preferences WHERE owner_id = %s FOR UPDATE", (user_id,),
                ).fetchone()
                if row is None:
                    raise SyncConflict("Preferences owner is unavailable.")
                stored = row["settings"].get("exercise_equipment", {})
                for preference in batch.equipment_preferences:
                    key = str(preference.exercise_id)
                    prior = stored.get(key)
                    if prior is None or (preference.revision, str(preference.id)) > (prior["revision"], prior["id"]):
                        stored[key] = preference.model_dump(mode="json")
                connection.execute("UPDATE user_preferences SET settings = jsonb_set(settings, '{exercise_equipment}', %s) "
                                   "WHERE owner_id = %s", (Jsonb(stored), user_id))
            for stream in batch.streams:
                connection.execute(
                    "INSERT INTO streams (id, owner_id, kind, created_at) VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING",
                    (stream.id, user_id, stream.kind, stream.created_at),
                )
                row = connection.execute(
                    "SELECT kind FROM streams WHERE id = %s AND owner_id = %s", (stream.id, user_id),
                ).fetchone()
                if not row or row["kind"] != stream.kind:
                    raise SyncConflict("Stream ID is unavailable.")
            for exercise in batch.exercises:
                connection.execute(
                    f"INSERT INTO exercises ({EXERCISE_COLUMNS}) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) "
                    "ON CONFLICT DO NOTHING",
                    (exercise.id, user_id, exercise.name, exercise.category, Jsonb(exercise.equipment),
                     exercise.instructions, exercise.archived_at, exercise.created_at, exercise.updated_at),
                )
                if not connection.execute(
                    "SELECT 1 FROM exercises WHERE id = %s AND owner_id = %s", (exercise.id, user_id),
                ).fetchone():
                    raise SyncConflict("Exercise ID is unavailable.")
            for event in valid:
                try:
                    with connection.transaction():
                        result = self.insert_event(connection, event)
                    (duplicates if result == "duplicate" else accepted).append(event.id)
                except (IntegrityError, SyncConflict) as error:
                    rejected.append({
                        "event_id": str(event.id),
                        "reason": str(error) if isinstance(error, SyncConflict) else "invalid_dependency",
                    })
        return {
            "accepted_event_ids": accepted, "duplicate_event_ids": duplicates,
            "rejected": rejected, "server_time": datetime.now(UTC),
        }

    def insert_event(self, connection: Connection[DictRow], event: Event) -> Literal["accepted", "duplicate"]:
        params = event.model_dump()
        params["payload"] = Jsonb(event.payload, dumps=lambda value: json.dumps(value, allow_nan=False))
        connection.execute(
            "INSERT INTO devices (id, owner_id, label) VALUES (%s, %s, 'Synced device') ON CONFLICT DO NOTHING",
            (event.device_id, event.owner_id),
        )
        device = connection.execute(
            "SELECT revoked_at FROM devices WHERE id = %s AND owner_id = %s",
            (event.device_id, event.owner_id),
        ).fetchone()
        if not device or device["revoked_at"] is not None:
            raise SyncConflict("invalid_device")

        def existing() -> DictRow | None:
            return connection.execute(
                "SELECT id, payload = %(payload)s AND owner_id = %(owner_id)s AND stream_id = %(stream_id)s "
                "AND device_id = %(device_id)s AND device_sequence = %(device_sequence)s AND lamport = %(lamport)s "
                "AND event_type = %(event_type)s AND target_event_id IS NOT DISTINCT FROM %(target_event_id)s "
                "AND schema_version = %(schema_version)s AND occurred_at = %(occurred_at)s AS identical "
                "FROM events WHERE owner_id = %(owner_id)s AND "
                "(id = %(id)s OR (device_id = %(device_id)s AND device_sequence = %(device_sequence)s))",
                params,
            ).fetchone()

        def retry(row: DictRow | None) -> Literal["duplicate"]:
            if row and row["id"] == event.id and row["identical"]:
                return "duplicate"
            raise SyncConflict("conflict")

        current = existing()
        if current:
            return retry(current)
        if event.target_event_id is not None and not connection.execute(
            "SELECT 1 FROM events WHERE id = %s AND owner_id = %s AND stream_id = %s "
            "AND lamport < %s AND event_type = 'command'",
            (event.target_event_id, event.owner_id, event.stream_id, event.lamport),
        ).fetchone():
            raise SyncConflict("invalid_dependency")
        result = connection.execute(
            f"INSERT INTO events ({EVENT_COLUMNS}) VALUES "
            "(%(id)s, %(owner_id)s, %(stream_id)s, %(device_id)s, %(device_sequence)s, %(lamport)s, "
            "%(event_type)s, %(target_event_id)s, %(schema_version)s, %(occurred_at)s, %(payload)s) "
            "ON CONFLICT DO NOTHING RETURNING id",
            params,
        ).fetchone()
        return "accepted" if result else retry(existing())

    def pull(self, user_id: UUID, cursor: str | None, limit: int) -> dict[str, Any]:
        marker = None
        if cursor:
            try:
                marker = PullCursor.model_validate_json(cursor)
            except ValidationError as error:
                raise InvalidCursor("Invalid sync cursor.") from error
            if marker.owner != user_id:
                raise InvalidCursor("Invalid sync cursor.")
        with self.transaction(user_id, reading=True) as connection:
            if marker:
                behind = connection.execute(
                    f"SELECT count(*) AS count FROM events WHERE owner_id = %s AND {ORDER} <= (%s, %s, %s, %s)",
                    (user_id, *marker.key()),
                ).fetchone()
                if not behind or behind["count"] != marker.count:
                    marker = None
            params: tuple[Any, ...] = (user_id, *marker.key(), limit + 1) if marker else (user_id, limit + 1)
            where = f"AND {ORDER} > (%s, %s, %s, %s)" if marker else ""
            rows = connection.execute(
                f"SELECT {EVENT_COLUMNS} FROM events WHERE owner_id = %s {where} "
                "ORDER BY lamport, device_id, device_sequence, id LIMIT %s",
                params,
            ).fetchall()
            events = rows[:limit]
            streams = connection.execute(
                "SELECT id, owner_id, kind, created_at FROM streams WHERE owner_id = %s AND id = ANY(%s)",
                (user_id, list({event["stream_id"] for event in events})),
            ).fetchall()
            exercises = connection.execute(
                f"SELECT {EXERCISE_COLUMNS} FROM exercises WHERE owner_id = %s AND id = ANY(%s)",
                (user_id, list({id_ for event in events for id_ in exercise_ids(event["payload"])})),
            ).fetchall()
            preferences = connection.execute(
                "SELECT settings->'exercise_equipment' AS equipment FROM user_preferences WHERE owner_id = %s", (user_id,),
            ).fetchone() if len(rows) <= limit else None
        if events:
            last = events[-1]
            marker = PullCursor(
                owner=user_id, lamport=last["lamport"], device_id=last["device_id"],
                device_sequence=last["device_sequence"], id=last["id"], count=(marker.count if marker else 0) + len(events),
            )
        return {
            "streams": streams, "exercises": exercises, "events": events, "has_more": len(rows) > limit,
            "equipment_preferences": list((preferences["equipment"] or {}).values()) if preferences else [],
            "next_cursor": marker.model_dump_json() if marker else None, "server_time": datetime.now(UTC),
        }
