import asyncio
import base64
import hmac
import json
import os
import time
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from spotr.main import app

PGURL = os.environ.get("SPOTR_TEST_SYNC_PGURL")
pytestmark = pytest.mark.skipif(not PGURL, reason="SPOTR_TEST_SYNC_PGURL not configured")


def signed_token(user: str, secret: str) -> str:
    def encode(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).decode().rstrip("=")

    header = encode(b'{"alg":"HS256"}')
    payload = encode(json.dumps({"sub": user, "exp": int(time.time()) + 60}).encode())
    message = f"{header}.{payload}"
    return f"{message}.{encode(hmac.digest(secret.encode(), message.encode(), 'sha256'))}"


def event(
    owner: str, device: str, stream: str, sequence: int, lamport: int,
    *, kind: str = "command", target: str | None = None,
) -> dict[str, Any]:
    return {
        "id": str(uuid4()), "owner_id": owner, "device_id": device, "stream_id": stream,
        "device_sequence": sequence, "lamport": lamport, "schema_version": 1,
        "event_type": kind, "target_event_id": target,
        "occurred_at": datetime.now(UTC).isoformat(),
        "payload": {"source": "manual", "operations": [{"op": "workout.create", "name": "Lift",
                    "notes": "", "started_at": datetime.now(UTC).isoformat(), "timezone": "UTC",
                    "routine_snapshot": None}]} if kind == "command" else {},
    }


def test_equipment_preferences_push_and_pull_with_the_sync_role(monkeypatch: pytest.MonkeyPatch) -> None:
    assert PGURL
    monkeypatch.setenv("DATABASE_URL", PGURL)
    monkeypatch.setenv("SPOTR_SYNC_ALLOW_DEV_AUTH", "false")
    secret = "integration-test-only"
    monkeypatch.setenv("SPOTR_SYNC_JWT_SECRET", secret)
    owner, other = (str(uuid4()) for _ in range(2))
    headers = {"Authorization": f"Bearer {signed_token(owner, secret)}"}
    other_headers = {"Authorization": f"Bearer {signed_token(other, secret)}"}
    row = {"id": str(uuid4()), "owner_id": owner, "exercise_id": str(uuid4()), "revision": 1,
           "preference": {"equipment": "smith_machine", "smithBarWeight": {"value": 10, "unit": "kg"}}}

    async def check() -> None:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            before = await client.get("/v1/sync/pull", headers=headers)
            assert before.status_code == 200, before.text
            assert before.json()["equipment_preferences"] == []
            for item in (row, {**row, "revision": 2, "preference": None}):
                pushed = await client.post("/v1/sync/push", headers=headers, json={
                    "events": [], "streams": [], "exercises": [], "equipment_preferences": [item],
                })
                assert pushed.status_code == 200, pushed.text
                pulled = await client.get("/v1/sync/pull", headers=headers)
                assert pulled.status_code == 200, pulled.text
                assert pulled.json()["equipment_preferences"] == [item]
            isolated = await client.get("/v1/sync/pull", headers=other_headers)
            assert isolated.status_code == 200, isolated.text
            assert isolated.json()["equipment_preferences"] == []

    asyncio.run(check())


def test_push_retry_conflict_dependencies_and_pull_isolation(monkeypatch: pytest.MonkeyPatch) -> None:
    assert PGURL
    monkeypatch.setenv("DATABASE_URL", PGURL)
    monkeypatch.setenv("SPOTR_SYNC_ALLOW_DEV_AUTH", "false")
    secret = "integration-test-only"
    monkeypatch.setenv("SPOTR_SYNC_JWT_SECRET", secret)
    owner, other, device, stream = (str(uuid4()) for _ in range(4))
    first = event(owner, device, stream, 1, 2)
    undo = event(owner, device, stream, 2, 3, kind="undo", target=first["id"])
    restore = event(owner, device, stream, 3, 4, kind="restore", target=first["id"])
    stream_row = {"id": stream, "owner_id": owner, "kind": "workout", "created_at": first["occurred_at"]}
    headers = {"Authorization": f"Bearer {signed_token(owner, secret)}"}
    other_headers = {"Authorization": f"Bearer {signed_token(other, secret)}"}

    async def check() -> None:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            async def push(rows: list[dict[str, Any]], include_stream: bool = False) -> dict[str, Any]:
                response = await client.post("/v1/sync/push", headers=headers, json={
                    "streams": [stream_row] if include_stream else [], "exercises": [], "events": rows,
                })
                assert response.status_code == 200, response.text
                result: dict[str, Any] = response.json()
                return result

            assert (await client.get("/v1/sync/pull", headers={"X-Spotr-User-Id": owner})).status_code == 401
            assert (await client.get("/v1/sync/pull", headers={**other_headers, "X-Spotr-User-Id": owner})).status_code == 403
            assert (await client.get("/v1/sync/pull", headers={
                "Authorization": f"Bearer {signed_token(owner, 'wrong-secret')}",
            })).status_code == 401
            orphan = await push([undo], include_stream=True)
            assert orphan["rejected"] == [{"event_id": undo["id"], "reason": "invalid_dependency"}]
            ingested = await push([restore, undo, first])
            assert ingested["accepted_event_ids"] == [first["id"], undo["id"], restore["id"]]
            assert (await push([first]))["duplicate_event_ids"] == [first["id"]]
            changed = {**first, "payload": {**first["payload"], "source": "voice"}}
            same_sequence = {**first, "id": str(uuid4())}
            assert (await push([changed, same_sequence]))["rejected"] == [
                {"event_id": candidate["id"], "reason": "conflict"}
                for candidate in sorted([changed, same_sequence], key=lambda row: row["id"])
            ]

            page = await client.get("/v1/sync/pull", headers=headers, params={"limit": 2})
            assert page.status_code == 200, page.text
            result = page.json()
            assert result["has_more"] and [row["id"] for row in result["events"]] == [first["id"], undo["id"]]
            assert [row["id"] for row in result["streams"]] == [stream]
            last = await client.get("/v1/sync/pull", headers=headers, params={"cursor": result["next_cursor"], "limit": 2})
            assert last.status_code == 200, last.text
            assert not last.json()["has_more"] and [row["id"] for row in last.json()["events"]] == [restore["id"]]

            late = event(owner, str(uuid4()), stream, 1, 1)
            assert (await push([late]))["accepted_event_ids"] == [late["id"]]
            resumed = await client.get("/v1/sync/pull", headers=headers, params={"cursor": last.json()["next_cursor"]})
            assert resumed.status_code == 200, resumed.text
            assert resumed.json()["events"][0]["id"] == late["id"]
            hidden = await client.get("/v1/sync/pull", headers=other_headers)
            assert hidden.status_code == 200 and hidden.json()["events"] == []
            cursor_theft = await client.get("/v1/sync/pull", headers=other_headers, params={"cursor": result["next_cursor"]})
            assert cursor_theft.status_code == 400
            cross_write = await client.post("/v1/sync/push", headers=other_headers, json={
                "streams": [], "exercises": [], "events": [first],
            })
            assert cross_write.status_code == 200 and cross_write.json()["rejected"] == [
                {"event_id": first["id"], "reason": "invalid_event"},
            ]

    asyncio.run(check())


def test_exercise_names_longer_than_200_characters_sync(monkeypatch: pytest.MonkeyPatch) -> None:
    assert PGURL
    monkeypatch.setenv("DATABASE_URL", PGURL)
    monkeypatch.setenv("SPOTR_SYNC_ALLOW_DEV_AUTH", "false")
    secret = "integration-test-only"
    monkeypatch.setenv("SPOTR_SYNC_JWT_SECRET", secret)
    owner, device, stream, exercise_id, block_id = (str(uuid4()) for _ in range(5))
    headers = {"Authorization": f"Bearer {signed_token(owner, secret)}"}
    created = event(owner, device, stream, 1, 1)
    timestamp = created["occurred_at"]
    name = "Single-arm cable press with setup notes " * 8
    created["payload"]["operations"].append({
        "op": "block.put", "block": {"id": block_id, "exercise_id": exercise_id, "exercise_name": name,
                                    "category": "strength", "position": 0, "group_id": None, "notes": ""},
    })

    async def check() -> None:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            pushed = await client.post("/v1/sync/push", headers=headers, json={
                "streams": [{"id": stream, "owner_id": owner, "kind": "workout", "created_at": timestamp}],
                "events": [created],
                "exercises": [{
                    "id": exercise_id, "owner_id": owner, "name": name, "category": "strength",
                    "equipment": [], "instructions": None, "archived_at": None,
                    "created_at": timestamp, "updated_at": timestamp,
                }],
            })
            assert pushed.status_code == 200, pushed.text
            assert pushed.json()["accepted_event_ids"] == [created["id"]]
            pulled = await client.get("/v1/sync/pull", headers=headers)
            assert pulled.status_code == 200, pulled.text
            assert [exercise["name"] for exercise in pulled.json()["exercises"]] == [name]

    asyncio.run(check())


def test_rejects_malformed_operations_without_poisoning_workout_history(monkeypatch: pytest.MonkeyPatch) -> None:
    assert PGURL
    monkeypatch.setenv("DATABASE_URL", PGURL)
    monkeypatch.setenv("SPOTR_SYNC_ALLOW_DEV_AUTH", "false")
    secret = "integration-test-only"
    monkeypatch.setenv("SPOTR_SYNC_JWT_SECRET", secret)
    owner, device, stream = (str(uuid4()) for _ in range(3))
    headers = {"Authorization": f"Bearer {signed_token(owner, secret)}"}
    created = event(owner, device, stream, 1, 1)
    malformed = [
        {**event(owner, device, stream, sequence, sequence), "payload": {"source": "manual", "operations": [operation]}}
        for sequence, operation in enumerate([
            {"op": "set.put"},
            {"op": "set.put", "set": {}, "corrects_event_id": None},
            {"op": "workout.create", "name": "Lift", "notes": "", "started_at": "yesterday",
             "timezone": "UTC", "routine_snapshot": None},
            {"op": "unknown"},
        ], start=2)
    ]

    async def check() -> None:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            pushed = await client.post("/v1/sync/push", headers=headers, json={
                "streams": [{"id": stream, "owner_id": owner, "kind": "workout", "created_at": created["occurred_at"]}],
                "events": [*malformed, created], "exercises": [],
            })
            assert pushed.status_code == 200, pushed.text
            assert pushed.json()["accepted_event_ids"] == [created["id"]]
            assert pushed.json()["rejected"] == [
                {"event_id": row["id"], "reason": "invalid_event"} for row in malformed
            ]
            pulled = await client.get("/v1/sync/pull", headers=headers)
            assert pulled.status_code == 200, pulled.text
            assert [row["id"] for row in pulled.json()["events"]] == [created["id"]]

    asyncio.run(check())
