import { timingSafeEqual } from 'node:crypto';
import { PLATFORMS } from '@/lib/waitlist-validation';
import { activationStore } from '@/server/activation';

/**
 * Pilot-invite export for the app team.
 * GET /api/waitlist/export?platform=ios|android|both&format=csv|json
 * Authorization: Bearer $WAITLIST_EXPORT_TOKEN
 */
function authorised(request: Request) {
  const expected = process.env.WAITLIST_EXPORT_TOKEN;
  if (!expected) return false;
  const given = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const csvCell = (v: string | null) => {
  const s = v ?? '';
  // Quote everything and neutralise spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(request: Request) {
  if (!authorised(request)) return Response.json({ error: 'Unauthorised.' }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const platform = params.get('platform');
  if (platform && !PLATFORMS.includes(platform as (typeof PLATFORMS)[number])) {
    return Response.json({ error: 'platform must be ios, android or both.' }, { status: 400 });
  }
  const rows = await activationStore.listSignups(platform).catch(() => null);
  if (!rows) return Response.json({ error: 'Waitlist storage unavailable.' }, { status: 503 });

  if (params.get('format') === 'json') {
    return Response.json({ count: rows.length, signups: rows }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const csv = ['email,platform,created_at', ...rows.map((r) => [r.email, r.platform, r.created_at].map(csvCell).join(','))].join('\n');
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="spotr-waitlist${platform ? `-${platform}` : ''}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
