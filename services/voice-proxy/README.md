# Spotr production voice proxy

Serve these routes at `https://tryspotr.com/api/voice/`. Set
`EXPO_PUBLIC_VOICE_PROXY_URL=https://tryspotr.com` on the Spotr client build.
Only the host receives the ElevenLabs API key.

## Next.js App Router

1. Keep the existing activation route. In the host's Next.js app, create
   `app/api/voice/[route]/` (or `src/app/api/voice/[route]/`).
2. Copy `route.example.mjs` there as `route.js`. Copy `handler.mjs` and Spotr's
   [canonical cloud voice allowlist](../../packages/domain/src/cloudVoices.ts) into
   the same folder as `handler.mjs` and `cloudVoices.ts`, respectively.
3. Set the server-only environment variables below and deploy that host. For a
   different framework, call `createVoiceHandler(...)(request)` with a Fetch
   `Request` and return its `Response`.

| Environment variable | Purpose |
|---|---|
| `ELEVENLABS_API_KEY` | Required, server-side key with speech-to-text, realtime token and text-to-speech access. |
| `VOICE_REDIS_REST_URL`, `VOICE_REDIS_REST_TOKEN` | Required Upstash-compatible Redis REST credentials for shared, atomic usage caps across function instances. |
| `VOICE_CORS_ORIGINS` | Optional comma-separated exact PWA origins, e.g. `https://app.example.com`. Same-origin requests need no entry. |
| `VOICE_DAILY_LIMIT`, `VOICE_DEVICE_DAILY_LIMIT` | Optional UTC-day request caps, default 100 global and 30 per device. |
| `ELEVENLABS_ZERO_RETENTION` | Defaults to true. Set to `false` only if provider logging is approved; some accounts do not support zero retention. |
| `ELEVENLABS_STT_MODEL`, `ELEVENLABS_TTS_MODEL` | Optional, default `scribe_v2` (batch) and `eleven_flash_v2_5`. The app uses `scribe_v2_realtime` for its socket. |

## API

All POSTs require `X-Spotr-Device-Id` (the app's stable installation UUID),
not a tester token. The ID isn't proof of identity; the shared global cap
limits spending even if IDs are rotated. Assign a dedicated Redis database or
share one deliberately if multiple deployments should share the same caps.

| Method and path | Request | Success response |
|---|---|---|
| `GET /api/voice/status` | No body or device ID | `{"status":"ready"}`; a missing server configuration gives 503 with `{"status":"not-configured"}`. |
| `POST /api/voice/transcribe` | Raw WAV, MP4/M4A, AAC, WebM or Ogg bytes with the audio MIME type (up to 3 MB). Optional repeated `keyterms` query parameters (up to 1,000 characters total) bias transcription. | Scribe batch JSON, including `text` and word timestamps. |
| `POST /api/voice/realtime-token` | No body | `{"token":"<single-use realtime token>","zeroRetention":true}`. Client uses it with the ElevenLabs realtime socket; sessions are capped at 300 seconds. |
| `POST /api/voice/speak` | JSON `{"text":"Ready when you are.","voiceId":null}`. Text is capped at 300 characters. Omit the ID or pass null for the default; unknown IDs receive 400. | Streamed `audio/mpeg`. |

CORS preflights use OPTIONS. Throttled requests return 429 with `Retry-After`.
The proxy returns generic failures rather than provider error bodies.

```sh
curl --fail-with-body https://tryspotr.com/api/voice/status
curl --fail-with-body https://tryspotr.com/api/voice/speak \
  -H "X-Spotr-Device-Id: $(uuidgen)" -H 'Content-Type: application/json' \
  --data '{"text":"Ready when you are.","voiceId":null}' --output voice-smoke.mp3
```
