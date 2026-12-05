// Spotr's voice proxy: the app talks to ElevenLabs through these routes so the API key
// stays on the server. Ported from services/voice-proxy/handler.mjs (PR 23), with the
// Upstash Redis usage caps replaced by a Supabase function (supabase/voice_usage.sql).
//
//   GET  /api/voice/status          → {"status":"ready"} or 503 {"status":"not-configured"}
//   POST /api/voice/transcribe      → ElevenLabs Scribe batch JSON (audio body, ≤ 3 MB)
//   POST /api/voice/realtime-token  → {"token", "zeroRetention"} for the realtime socket
//   POST /api/voice/speak           → streamed audio/mpeg for {"text", "voiceId"}
//   POST /api/voice/understand      → {"actions": [...]} for {"text", "context"} (Claude Haiku)
//
// Every POST needs X-Spotr-Device-Id (the install's UUID) and counts against a daily
// global cap and a per-device cap.

import type { Understood } from './understand';

// Copy of the cloud voice allowlist in packages/domain/src/cloudVoices.ts (canonical).
// The proxy only accepts these ElevenLabs voice IDs. Keep the two in sync.
export const cloudVoices = [
  { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', description: 'Bright and warm' },
  { id: 'SAz9YHcvj6GT2YYXdXww', name: 'River', description: 'Calm and relaxed' },
  { id: 'bIHbv24MWmeRgasZH58o', name: 'Will', description: 'Relaxed and upbeat' },
  { id: 'iP95p4xoKVk53GoZ742B', name: 'Chris', description: 'Casual and down-to-earth' },
  { id: 'CwhRBWXzGAHq8TQ4Fs17', name: 'Roger', description: 'Laid-back and resonant' },
] as const;
const defaultCloudVoiceId: string = cloudVoices[0].id;
const isCloudVoiceId = (value: unknown) => cloudVoices.some((voice) => voice.id === value);

const dayMs = 86_400_000;
const deviceHeader = 'X-Spotr-Device-Id';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const extensions: Record<string, string> = {
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/x-m4a': 'm4a',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/m4a': 'm4a',
  'video/mp4': 'mp4',
};

/** Reserves one request; resolves false when a cap is reached. Throws if storage fails. */
export type Reserve = (day: number, device: string, dailyLimit: number, deviceLimit: number, pool?: string) => Promise<boolean>;
/** Reads a spoken command with Claude (see understand.ts); null when the context is invalid. */
export type Understand = (text: string, context: unknown) => Promise<Understood | null>;

type Env = Record<string, string | undefined>;

function limit(value: string | undefined, fallback: number) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : fallback;
}

async function readBody(request: Request, maximum: number) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const data = new Uint8Array(maximum);
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return length ? data.subarray(0, length) : null;
      if (length + value.length > maximum) {
        void reader.cancel().catch(() => {});
        return null;
      }
      data.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

/** Caps backed by the voice_reserve() function in Spotr's Supabase project. */
export function supabaseReserve({
  supabaseUrl,
  serviceRoleKey,
  fetchImpl = fetch,
}: {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
}): Reserve {
  return async (day, device, dailyLimit, deviceLimit, pool) => {
    const fn = pool ? 'voice_reserve_pool' : 'voice_reserve';
    const response = await fetchImpl(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        apikey: serviceRoleKey,
        // Legacy service_role JWTs go in both headers; new sb_secret_ keys in apikey only.
        ...(serviceRoleKey.startsWith('eyJ') ? { Authorization: `Bearer ${serviceRoleKey}` } : {}),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ usage_day: day, device_id: device, daily_limit: dailyLimit, device_limit: deviceLimit, ...(pool && { pool }) }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error('Voice usage storage request failed.');
    const result: unknown = await response.json();
    if (typeof result !== 'boolean') throw new Error('Invalid voice usage response.');
    return result;
  };
}

export function createVoiceHandler({
  env,
  reserve,
  understand = null,
  fetchImpl = fetch,
  now = Date.now,
}: {
  env: Env;
  /** Null when usage storage isn't configured; the proxy then reports not-configured. */
  reserve: Reserve | null;
  /** Null when no Anthropic key is configured; /understand then reports not-configured. */
  understand?: Understand | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
}) {
  const key = env.ELEVENLABS_API_KEY?.trim();
  const configured = Boolean(key && reserve);
  const zeroRetention = env.ELEVENLABS_ZERO_RETENTION !== 'false';
  const query = `enable_logging=${!zeroRetention}`;
  const origins = new Set(
    (env.VOICE_CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  const dailyLimit = limit(env.VOICE_DAILY_LIMIT, 100);
  const deviceLimit = limit(env.VOICE_DEVICE_DAILY_LIMIT, 30);
  const understandDailyLimit = limit(env.VOICE_UNDERSTAND_DAILY_LIMIT, 5000);
  const understandDeviceLimit = limit(env.VOICE_UNDERSTAND_DEVICE_DAILY_LIMIT, 400);

  return async function voice(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = /^\/api\/voice\/(status|transcribe|speak|realtime-token|understand)$/.exec(url.pathname)?.[1];
    const origin = request.headers.get('Origin');
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const reply = (status: number, body: BodyInit | null = null) => new Response(body, { status, headers });
    const json = (status: number, payload: unknown) => {
      headers.set('Content-Type', 'application/json');
      return reply(status, JSON.stringify(payload));
    };
    if (!route) return reply(404);
    if (origin) {
      if (origin !== url.origin && !origins.has(origin)) return reply(403);
      headers.set('Access-Control-Allow-Origin', origin);
    }
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', `Content-Type, ${deviceHeader}`);
      return reply(204);
    }
    if (route === 'status') {
      if (request.method !== 'GET') return reply(405);
      return configured ? json(200, { status: 'ready' }) : json(503, { status: 'not-configured' });
    }
    if (request.method !== 'POST') return reply(405);
    if (route === 'understand') {
      if (!understand || !reserve) return json(503, { status: 'not-configured' });
      const device = request.headers.get(deviceHeader)?.toLowerCase();
      if (!device || !uuid.test(device)) return reply(400);
      const bytes = await readBody(request, 8192);
      if (!bytes) return reply(400);
      let input: { text: string; context: unknown };
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { text?: unknown; context?: unknown };
        if (typeof parsed.text !== 'string' || !parsed.text.trim() || parsed.text.length > 400) return reply(400);
        input = { text: parsed.text, context: parsed.context };
      } catch {
        return reply(400);
      }
      const timestamp = now();
      const day = Math.floor(timestamp / dayMs);
      let allowed: boolean;
      try {
        allowed = await reserve(day, device, understandDailyLimit, understandDeviceLimit, 'understand');
      } catch {
        return reply(503);
      }
      if (!allowed) {
        headers.set('Retry-After', String(Math.ceil(((day + 1) * dayMs - timestamp) / 1000)));
        return reply(429);
      }
      try {
        const understood = await understand(input.text, input.context);
        return understood ? json(200, understood) : reply(400);
      } catch (error) {
        console.error('voice/understand failed:', error instanceof Error ? `${error.name}: ${error.message}` : error);
        return reply(502);
      }
    }
    if (!configured || !reserve) return json(503, { status: 'not-configured' });
    const device = request.headers.get(deviceHeader)?.toLowerCase();
    if (!device || !uuid.test(device)) return reply(400);
    try {
      let path: string;
      let body: BodyInit | undefined;
      const upstreamHeaders: Record<string, string> = { 'xi-api-key': key! };
      if (route === 'realtime-token') {
        path = '/single-use-token/realtime_scribe?max_session_duration_seconds=300';
      } else if (route === 'transcribe') {
        const mime = request.headers.get('Content-Type')?.split(';')[0] ?? '';
        if (!Object.hasOwn(extensions, mime)) return reply(415);
        const bytes = await readBody(request, 3_000_000);
        if (!bytes) return reply(400);
        path = `/speech-to-text?${query}`;
        const form = new FormData();
        form.set('model_id', env.ELEVENLABS_STT_MODEL || 'scribe_v2');
        form.set('language_code', 'eng');
        form.set('tag_audio_events', 'false');
        form.set('timestamps_granularity', 'word');
        let keytermLength = 0;
        for (const term of new Set(url.searchParams.getAll('keyterms').map((value) => value.trim()))) {
          if (!term || term.length > 50 || term.split(/\s+/).length > 5 || /[<>{}[\]\\]/.test(term)) continue;
          if (keytermLength + term.length > 1000) break;
          form.append('keyterms', term);
          keytermLength += term.length;
          if (form.getAll('keyterms').length === 100) break;
        }
        form.set('file', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), `command.${extensions[mime]}`);
        body = form;
      } else {
        const bytes = await readBody(request, 4096);
        if (!bytes) return reply(400);
        let payload: { text?: unknown; voiceId?: unknown } | null;
        try {
          payload = JSON.parse(new TextDecoder().decode(bytes));
        } catch {
          return reply(400);
        }
        const { text, voiceId } = payload ?? {};
        if (typeof text !== 'string' || !text.trim() || text.length > 300 || (voiceId != null && !isCloudVoiceId(voiceId))) {
          return reply(400);
        }
        path = `/text-to-speech/${encodeURIComponent((voiceId as string | null | undefined) ?? defaultCloudVoiceId)}/stream?${query}`;
        upstreamHeaders['Content-Type'] = 'application/json';
        body = JSON.stringify({ text, model_id: env.ELEVENLABS_TTS_MODEL || 'eleven_flash_v2_5' });
      }

      const timestamp = now();
      const day = Math.floor(timestamp / dayMs);
      let allowed: boolean;
      try {
        allowed = await reserve(day, device, dailyLimit, deviceLimit);
      } catch {
        return reply(503);
      }
      if (!allowed) {
        headers.set('Retry-After', String(Math.ceil(((day + 1) * dayMs - timestamp) / 1000)));
        return reply(429);
      }

      const upstream = await fetchImpl(`https://api.elevenlabs.io/v1${path}`, {
        method: 'POST',
        headers: upstreamHeaders,
        body,
        signal: AbortSignal.timeout(12_000),
      });
      if (!upstream.ok) return reply(502);
      if (route === 'realtime-token') {
        const { token } = (await upstream.json()) as { token?: unknown };
        return typeof token === 'string' && token ? json(200, { token, zeroRetention }) : reply(502);
      }
      headers.set('Content-Type', route === 'speak' ? 'audio/mpeg' : 'application/json');
      return reply(200, upstream.body);
    } catch {
      return reply(502);
    }
  };
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** The production handler. `understand` is passed in by the route (it loads the Anthropic SDK). */
export function voiceHandlerWith(understand: Understand | null) {
  return createVoiceHandler({
    env: process.env,
    reserve: supabaseUrl && serviceRoleKey ? supabaseReserve({ supabaseUrl, serviceRoleKey }) : null,
    understand,
  });
}
