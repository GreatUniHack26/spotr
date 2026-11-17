"""Minimal service entry point; domain/auth routes belong to later issues."""

from fastapi import FastAPI

app = FastAPI(title="Spotr API", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
