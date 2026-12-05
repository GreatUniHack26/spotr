const dayMs = 86_400_000;
const deviceHeader = 'X-Spotr-Device-Id';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const extensions = {
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a', 'audio/aac': 'aac',
  'audio/x-m4a': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/m4a': 'm4a', 'video/mp4': 'mp4',
};
const increment = `
if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) or
   tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[2]) then return 0 end
for _, key in ipairs(KEYS) do
  if redis.call('INCR', key) == 1 then redis.call('EXPIRE', key, ARGV[3]) end
end
return 1`;

function limit(value, fallback) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : fallback;
}

async function readBody(request, maximum) {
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
  } finally { reader.releaseLock(); }
}

export function createVoiceHandler({ env, defaultCloudVoiceId, isCloudVoiceId, fetch: send = fetch, now = Date.now }) {
  const key = env.ELEVENLABS_API_KEY?.trim();
  const redisUrl = env.VOICE_REDIS_REST_URL?.trim();
  const redisToken = env.VOICE_REDIS_REST_TOKEN?.trim();
  const configured = Boolean(key && redisUrl && redisToken);
  const zeroRetention = env.ELEVENLABS_ZERO_RETENTION !== 'false';
  const query = `enable_logging=${!zeroRetention}`;
  const origins = new Set((env.VOICE_CORS_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean));
  const dailyLimit = limit(env.VOICE_DAILY_LIMIT, 100);
  const deviceLimit = limit(env.VOICE_DEVICE_DAILY_LIMIT, 30);

  return async function voice(request) {
    const url = new URL(request.url);
    const route = /^\/api\/voice\/(status|transcribe|speak|realtime-token)$/.exec(url.pathname)?.[1];
    const origin = request.headers.get('Origin');
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const reply = (status, body = null) => new Response(body, { status, headers });
    const json = (status, payload) => {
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
    if (!configured) return json(503, { status: 'not-configured' });
    const device = request.headers.get(deviceHeader)?.toLowerCase();
    if (!device || !uuid.test(device)) return reply(400);
    try {
      let path, body;
      const upstreamHeaders = { 'xi-api-key': key };
      if (route === 'realtime-token') {
        path = '/single-use-token/realtime_scribe?max_session_duration_seconds=300';
      } else if (route === 'transcribe') {
        const mime = request.headers.get('Content-Type')?.split(';')[0];
        if (!Object.hasOwn(extensions, mime)) return reply(415);
        const bytes = await readBody(request, 3_000_000);
        if (!bytes) return reply(400);
        path = `/speech-to-text?${query}`;
        body = new FormData();
        body.set('model_id', env.ELEVENLABS_STT_MODEL || 'scribe_v2');
        body.set('language_code', 'eng');
        body.set('tag_audio_events', 'false');
        body.set('timestamps_granularity', 'word');
        let keytermLength = 0;
        for (const term of new Set(url.searchParams.getAll('keyterms').map(value => value.trim()))) {
          if (!term || term.length > 50 || term.split(/\s+/).length > 5 || /[<>{}\[\]\\]/.test(term)) continue;
          if (keytermLength + term.length > 1000) break;
          body.append('keyterms', term);
          keytermLength += term.length;
          if (body.getAll('keyterms').length === 100) break;
        }
        body.set('file', new Blob([bytes], { type: mime }), `command.${extensions[mime]}`);
      } else {
        const bytes = await readBody(request, 4096);
        if (!bytes) return reply(400);
        let payload;
        try { payload = JSON.parse(new TextDecoder().decode(bytes)); } catch { return reply(400); }
        const { text, voiceId } = payload ?? {};
        if (typeof text !== 'string' || !text.trim() || text.length > 300 ||
          (voiceId != null && !isCloudVoiceId(voiceId))) return reply(400);
        path = `/text-to-speech/${encodeURIComponent(voiceId ?? defaultCloudVoiceId)}/stream?${query}`;
        upstreamHeaders['Content-Type'] = 'application/json';
        body = JSON.stringify({ text, model_id: env.ELEVENLABS_TTS_MODEL || 'eleven_flash_v2_5' });
      }
      const timestamp = now();
      const day = Math.floor(timestamp / dayMs);
      const remaining = Math.ceil(((day + 1) * dayMs - timestamp) / 1000);
      const bucket = `{spotr-voice}:${day}`;
      const quota = await send(redisUrl, {
        method: 'POST', headers: { Authorization: `Bearer ${redisToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(['EVAL', increment, 2, `${bucket}:all`, `${bucket}:${device}`, dailyLimit, deviceLimit, remaining + 1]),
        signal: AbortSignal.timeout(3000),
      });
      if (!quota.ok) return reply(503);
      const { result } = await quota.json();
      if (result === 0) {
        headers.set('Retry-After', String(remaining));
        return reply(429);
      }
      if (result !== 1) return reply(503);
      const upstream = await send(`https://api.elevenlabs.io/v1${path}`, {
        method: 'POST', headers: upstreamHeaders, body, signal: AbortSignal.timeout(12_000),
      });
      if (!upstream.ok) return reply(502);
      if (route === 'realtime-token') {
        const { token } = await upstream.json();
        return typeof token === 'string' && token ? json(200, { token, zeroRetention }) : reply(502);
      }
      headers.set('Content-Type', route === 'speak' ? 'audio/mpeg' : 'application/json');
      return reply(200, upstream.body);
    } catch { return reply(502); }
  };
}
