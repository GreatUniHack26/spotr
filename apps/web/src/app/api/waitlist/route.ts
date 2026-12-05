import { saveSignup } from '@/lib/waitlist-store';
import { validateSignup } from '@/lib/waitlist-validation';

// Best-effort per-instance throttle. Enough to blunt a burst from one client.
const hits = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;

function throttled(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (throttled(ip)) {
    return Response.json({ error: 'Too many attempts. Try again in a minute.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const result = validateSignup(body);
  if (!result.ok) {
    // Bots get a fake success so they don't adapt.
    if (result.bot) return Response.json({ ok: true });
    return Response.json({ error: result.error }, { status: 400 });
  }

  const saved = await saveSignup(result.entry, { userAgent: request.headers.get('user-agent') });
  if (!saved.ok) {
    return Response.json(
      { error: 'Signups are briefly unavailable. Please try again soon.' },
      { status: saved.reason === 'not_configured' ? 503 : 502 },
    );
  }
  return Response.json({ ok: true });
}
