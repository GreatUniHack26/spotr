import { validateSignup } from '@/lib/waitlist-validation';
import { activationStore } from '@/server/activation';
import { deliverActivationKey } from '@/server/email';

// "Email me a new key". Replaces an unredeemed key and emails the new one.
// Always answers the same way, so it can't be used to find out who is on the list.
const hits = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 3;

function throttled(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (throttled(ip)) return Response.json({ error: 'Too many attempts. Try again in a minute.' }, { status: 429, headers });

  const body: unknown = await request.json().catch(() => null);
  const result = validateSignup(body);
  if (!result.ok) {
    if (result.bot) return Response.json({ ok: true }, { headers });
    return Response.json({ error: result.error }, { status: 400, headers });
  }
  if (!activationStore.configured) {
    return Response.json({ error: 'This is briefly unavailable. Please try again soon.' }, { status: 503, headers });
  }
  try {
    const key = await activationStore.reissue(result.entry.email);
    if (key) await deliverActivationKey(result.entry.email, key);
  } catch {
    return Response.json({ error: 'This is briefly unavailable. Please try again soon.' }, { status: 502, headers });
  }
  return Response.json({ ok: true }, { headers });
}
