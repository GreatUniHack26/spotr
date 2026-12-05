import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { defaultCloudVoiceId, isCloudVoiceId } from '@spotr/domain';
import { createVoiceHandler } from '../../../services/voice-proxy/handler.mjs';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const key = process.env.ELEVENLABS_API_KEY;
const token = process.env.VOICE_TESTER_TOKEN;
const zeroRetention = process.env.ELEVENLABS_ZERO_RETENTION !== 'false';
const configured = Boolean(key?.trim() && token && token.length >= 24);
const productionVoice = createVoiceHandler({ env: process.env, defaultCloudVoiceId, isCloudVoiceId });
const requestedLimit = Number(process.env.VOICE_TESTER_DAILY_LIMIT);
const dailyLimit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? requestedLimit : 100;
const dayMs = 86_400_000;
let usageDay = -1;
let requestsToday = 0;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json',
  '.png': 'image/png', '.wasm': 'application/wasm', '.wav': 'audio/wav', '.ico': 'image/x-icon',
  '.css': 'text/css',
};

function hasAccess(request) {
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(request.headers.authorization ?? '');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function voiceStatus(response, ready) {
  return response.writeHead(ready ? 200 : 503, {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store',
  }).end(JSON.stringify({ status: ready ? 'ready' : 'not-configured' }));
}

async function readBody(request, maxLength) {
  let length = 0;
  const pieces = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxLength) return null;
    pieces.push(chunk);
  }
  return Buffer.concat(pieces);
}

async function proxy(request, response, type) {
  if (!configured) return voiceStatus(response, false);
  if (!hasAccess(request)) return response.writeHead(401).end();
  const mint = type === 'realtime-token';
  const transcribing = type === 'transcribe';
  const bytes = mint ? null : await readBody(request, transcribing ? 3_000_000 : 4096);
  if (!mint && !bytes?.length) return response.writeHead(400).end();
  let body;
  const headers = { 'xi-api-key': key };
  let path;
  if (mint) {
    path = '/single-use-token/realtime_scribe?max_session_duration_seconds=300';
  } else if (transcribing) {
    const mime = (request.headers['content-type'] ?? '').split(';')[0];
    const extensions = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a', 'audio/aac': 'aac',
      'audio/x-m4a': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'video/mp4': 'mp4' };
    if (!Object.hasOwn(extensions, mime)) return response.writeHead(415).end();
    path = `/speech-to-text?enable_logging=${!zeroRetention}`;
    body = new FormData();
    body.set('model_id', 'scribe_v2');
    body.set('language_code', 'eng');
    body.set('tag_audio_events', 'false');
    body.set('timestamps_granularity', 'word');
    body.set('file', new Blob([bytes], { type: mime }), `command.${extensions[mime]}`);
  } else {
    let text, voiceId;
    try { ({ text, voiceId } = JSON.parse(bytes.toString())); } catch { return response.writeHead(400).end(); }
    if (typeof text !== 'string' || !text.trim() || text.length > 300 || (voiceId != null && !isCloudVoiceId(voiceId))) return response.writeHead(400).end();
    const voice = voiceId ?? defaultCloudVoiceId;
    path = `/text-to-speech/${voice}/stream?enable_logging=${!zeroRetention}`;
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ text, model_id: 'eleven_flash_v2_5' });
  }
  const now = Date.now();
  const day = Math.floor(now / dayMs);
  if (day !== usageDay) {
    usageDay = day;
    requestsToday = 0;
  }
  if (requestsToday >= dailyLimit) {
    return response.writeHead(429, {
      'Retry-After': Math.ceil(((day + 1) * dayMs - now) / 1000), 'Cache-Control': 'no-store',
    }).end();
  }
  requestsToday++;
  const upstream = await fetch(`https://api.elevenlabs.io/v1${path}`, {
    method: 'POST', headers, body, signal: AbortSignal.timeout(12_000),
  });
  if (!upstream.ok) return response.writeHead(502, { 'Cache-Control': 'no-store' }).end();
  const headersOut = { 'Cache-Control': 'no-store', 'Content-Type': mint || transcribing ? 'application/json' : 'audio/mpeg' };
  if (mint) {
    const { token } = await upstream.json();
    if (typeof token !== 'string' || !token) return response.writeHead(502, headersOut).end();
    return response.writeHead(200, headersOut).end(JSON.stringify({ token, zeroRetention }));
  }
  response.writeHead(200, headersOut);
  await pipeline(Readable.fromWeb(upstream.body), response);
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/voice/')) {
      const origin = request.headers.origin;
      const base = origin && new URL(origin).host === request.headers.host ? origin : `http://${request.headers.host ?? 'localhost'}`;
      const incoming = new Request(new URL(url.pathname + url.search, base), {
        method: request.method, headers: request.headers,
        ...(request.method === 'POST' ? { body: Readable.toWeb(request), duplex: 'half' } : {}),
      });
      const result = await productionVoice(incoming);
      response.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) await pipeline(Readable.fromWeb(result.body), response);
      else response.end();
      return;
    }
    if (['GET', 'HEAD'].includes(request.method) && url.pathname === '/voice/status') {
      return voiceStatus(response, configured);
    }
    if (request.method === 'POST' && ['/voice/transcribe', '/voice/speak', '/voice/realtime-token'].includes(url.pathname)) {
      await proxy(request, response, url.pathname.split('/').at(-1));
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405).end();
    const appRoutes = ['/', '/index.html', '/onboarding', '/activity', '/settings', '/voice',
      '/routines', '/workout', '/profile', '/workout-detail', '/ranking-info'];
    const name = decodeURIComponent(appRoutes.includes(url.pathname) ? '/index.html' : url.pathname);
    const path = resolve(root, `.${name}`);
    if (!path.startsWith(`${resolve(root)}${sep}`)) return response.writeHead(403).end();
    if (!(await stat(path).catch(() => null))?.isFile()) return response.writeHead(404).end();
    response.writeHead(200, {
      'Content-Type': types[extname(path)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(path).on('error', () => response.destroy()).pipe(response);
  } catch {
    if (!response.headersSent) response.writeHead(502).end();
    else response.end();
  }
});
server.listen(port, host, () => console.log(`Spotr PWA: http://${host}:${server.address().port}`));
