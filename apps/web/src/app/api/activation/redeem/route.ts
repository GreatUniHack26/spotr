import { activationStore, hashActivationKey } from '@/server/activation';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};
const windowMs = 60_000;
const maxAttempts = 10;
const attempts = new Map<string, { count: number; resetAt: number }>();
let sweepAt = 0;

function throttled(request: Request) {
  const now = Date.now();
  if (now >= sweepAt) {
    for (const [ip, attempt] of attempts) if (attempt.resetAt <= now) attempts.delete(ip);
    sweepAt = now + windowMs;
  }
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const attempt = attempts.get(ip);
  if (!attempt || attempt.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  return ++attempt.count > maxAttempts;
}

function json(status: number, extra?: Record<string, string>) {
  return Response.json({ ok: status === 200 }, { status, headers: { ...headers, ...extra } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request) {
  if (throttled(request)) return json(429, { 'Retry-After': '60' });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || !('key' in body) || !hashActivationKey(body.key)) return json(400);
  const deviceId = 'deviceId' in body ? body.deviceId : undefined;
  if (deviceId !== undefined && (typeof deviceId !== 'string' || !deviceId.trim() || deviceId.length > 128)) return json(400);
  if (!activationStore.configured) return json(503);
  try {
    return json(await activationStore.redeem(body.key, deviceId?.trim() ?? null) ? 200 : 404);
  } catch {
    return json(503);
  }
}
