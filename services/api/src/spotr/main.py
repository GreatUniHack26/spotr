"""Spotr health and workout sync API."""

import base64
import binascii
import hashlib
import hmac
import json
import os
import time
from typing import Annotated, Any
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from psycopg import Error as DatabaseError
from psycopg import IntegrityError

from spotr.sync_store import (
    MAX_BATCH,
    InvalidCursor,
    PushBatch,
    SyncConflict,
    SyncRepository,
)

app = FastAPI(title="Spotr API", version="0.1.0")
origins = [origin.strip() for origin in os.getenv("SPOTR_SYNC_CORS_ORIGINS", "").split(",") if origin.strip()]
if origins:
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type", "X-Spotr-User-Id"],
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def jwt_owner(token: str, secret: str) -> UUID:
    def decode(part: str) -> bytes:
        return base64.b64decode(part + "=" * (-len(part) % 4), altchars=b"-_", validate=True)

    try:
        header, payload, signature = token.split(".")
        expected = hmac.digest(secret.encode(), f"{header}.{payload}".encode("ascii"), hashlib.sha256)
        if not hmac.compare_digest(expected, decode(signature)):
            raise ValueError
        metadata = json.loads(decode(header))
        claims = json.loads(decode(payload))
        if metadata["alg"] != "HS256" or type(claims["exp"]) is not int or claims["exp"] <= time.time():
            raise ValueError
        if "nbf" in claims and (type(claims["nbf"]) is not int or claims["nbf"] > time.time()):
            raise ValueError
        return UUID(claims["sub"])
    except (AttributeError, KeyError, TypeError, ValueError, binascii.Error) as error:
        raise HTTPException(401, "Invalid sync bearer token.") from error


def sync_owner(
    authorization: Annotated[str | None, Header()] = None,
    x_spotr_user_id: Annotated[UUID | None, Header()] = None,
) -> UUID:
    token = authorization[7:] if authorization and authorization[:7].lower() == "bearer " else None
    dev_auth = os.getenv("SPOTR_SYNC_ALLOW_DEV_AUTH") == "true"
    dev_token = os.getenv("SPOTR_SYNC_API_TOKEN")
    if dev_auth and x_spotr_user_id and (
        (not dev_token and authorization is None)
        or (dev_token and token and hmac.compare_digest(token.encode(), dev_token.encode()))
    ):
        return x_spotr_user_id
    secret = os.getenv("SPOTR_SYNC_JWT_SECRET")
    if secret and token:
        owner = jwt_owner(token, secret)
        if x_spotr_user_id and owner != x_spotr_user_id:
            raise HTTPException(403, "Sync owner does not match the bearer token.")
        return owner
    raise HTTPException(401, "Sync authentication is required.")


def sync_repository() -> SyncRepository:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise HTTPException(503, "Workout sync is not configured.")
    return SyncRepository(url)


@app.post("/v1/sync/push")
def push(
    payload: PushBatch,
    repository: Annotated[SyncRepository, Depends(sync_repository)],
    user_id: Annotated[UUID, Depends(sync_owner)],
) -> dict[str, Any]:
    try:
        return repository.push(user_id, payload)
    except SyncConflict as error:
        raise HTTPException(409, str(error)) from error
    except IntegrityError as error:
        raise HTTPException(422, "Invalid sync metadata.") from error
    except (DatabaseError, RuntimeError) as error:
        raise HTTPException(503, "Workout sync is temporarily unavailable.") from error


@app.get("/v1/sync/pull")
def pull(
    repository: Annotated[SyncRepository, Depends(sync_repository)],
    user_id: Annotated[UUID, Depends(sync_owner)],
    cursor: Annotated[str | None, Query(max_length=1024)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_BATCH)] = 50,
) -> dict[str, Any]:
    try:
        return repository.pull(user_id, cursor, limit)
    except InvalidCursor as error:
        raise HTTPException(400, str(error)) from error
    except (DatabaseError, RuntimeError) as error:
        raise HTTPException(503, "Workout sync is temporarily unavailable.") from error
