import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const key = process.env.ELEVENLABS_API_KEY;
const token = process.env.VOICE_TESTER_TOKEN;
const voice = process.env.ELEVENLABS_VOICE_ID;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json',
  '.png': 'image/png', '.wasm': 'application/wasm', '.wav': 'audio/wav', '.ico': 'image/x-icon',
  '.css': 'text/css',
};

function hasAccess(request) {
  if (!key || !token || token.length < 24) return false;
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(request.headers.authorization ?? '');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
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
  if (!hasAccess(request)) return response.writeHead(401).end();
  const transcribing = type === 'transcribe';
  const bytes = await readBody(request, transcribing ? 3_000_000 : 4096);
  if (!bytes?.length) return response.writeHead(400).end();
  let body;
  const headers = { 'xi-api-key': key };
  let path;
  if (transcribing) {
    const mime = (request.headers['content-type'] ?? '').split(';')[0];
    const extensions = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a', 'audio/aac': 'aac',
      'audio/x-m4a': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'video/mp4': 'mp4' };
    if (!Object.hasOwn(extensions, mime)) return response.writeHead(415).end();
    path = '/speech-to-text?enable_logging=false';
    body = new FormData();
    body.set('model_id', 'scribe_v2');
    body.set('language_code', 'eng');
    body.set('tag_audio_events', 'false');
    body.set('timestamps_granularity', 'word');
    body.set('file', new Blob([bytes], { type: mime }), `command.${extensions[mime]}`);
  } else {
    if (!voice || !/^[\w-]+$/.test(voice)) return response.writeHead(503).end();
    let text;
    try { ({ text } = JSON.parse(bytes.toString())); } catch { return response.writeHead(400).end(); }
    if (typeof text !== 'string' || !text.trim() || text.length > 300) return response.writeHead(400).end();
    path = `/text-to-speech/${voice}?enable_logging=false`;
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ text, model_id: 'eleven_flash_v2_5' });
  }
  const upstream = await fetch(`https://api.elevenlabs.io/v1${path}`, {
    method: 'POST', headers, body, signal: AbortSignal.timeout(12_000),
  });
  if (!upstream.ok) return response.writeHead(502, { 'Cache-Control': 'no-store' }).end();
  return response.writeHead(200, {
    'Cache-Control': 'no-store', 'Content-Type': transcribing ? 'application/json' : 'audio/mpeg',
  }).end(Buffer.from(await upstream.arrayBuffer()));
}

createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'POST' && ['/voice/transcribe', '/voice/speak'].includes(url.pathname)) {
      await proxy(request, response, url.pathname.split('/').at(-1));
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405).end();
    const name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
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
}).listen(port, host, () => console.log(`Spotr PWA: http://${host}:${port}`));
