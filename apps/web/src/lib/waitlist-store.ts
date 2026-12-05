import 'server-only';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { WaitlistEntry } from './waitlist-validation';

export type StoreResult = { ok: true } | { ok: false; reason: 'not_configured' | 'failed' };

/**
 * Saves a signup. Uses Supabase (table from supabase/waitlist.sql) when configured.
 * In local dev without config it appends to .data/waitlist.json. In production without
 * config it refuses, so signups are never silently dropped.
 */
export async function saveSignup(entry: WaitlistEntry, meta: { userAgent: string | null }): Promise<StoreResult> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (url && key) {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/waitlist?on_conflict=email`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        // Re-signing up with the same email is a no-op, not an error.
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify({
        email: entry.email,
        platform: entry.platform,
        user_agent: meta.userAgent?.slice(0, 300) ?? null,
        source: 'landing',
      }),
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error('waitlist: supabase insert failed', res.status, await res.text().catch(() => ''));
      return { ok: false, reason: 'failed' };
    }
    return { ok: true };
  }

  if (process.env.NODE_ENV !== 'production') {
    const dir = path.join(process.cwd(), '.data');
    const file = path.join(dir, 'waitlist.json');
    await mkdir(dir, { recursive: true });
    const existing: (WaitlistEntry & { created_at: string })[] = JSON.parse(
      await readFile(file, 'utf8').catch(() => '[]'),
    );
    if (!existing.some((e) => e.email === entry.email)) {
      existing.push({ ...entry, created_at: new Date().toISOString() });
      await writeFile(file, JSON.stringify(existing, null, 2));
    }
    return { ok: true };
  }

  console.error('waitlist: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set');
  return { ok: false, reason: 'not_configured' };
}

export type StoredSignup = { email: string; platform: string | null; created_at: string };

/** Reads signups for the pilot-invite export, optionally filtered by platform. */
export async function listSignups(platform: string | null): Promise<StoredSignup[] | null> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    const params = new URLSearchParams({ select: 'email,platform,created_at', order: 'created_at.asc' });
    if (platform) params.set('platform', `eq.${platform}`);
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/waitlist?${params}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as StoredSignup[];
  }
  if (process.env.NODE_ENV !== 'production') {
    const file = path.join(process.cwd(), '.data', 'waitlist.json');
    const all: StoredSignup[] = JSON.parse(await readFile(file, 'utf8').catch(() => '[]'));
    return platform ? all.filter((s) => s.platform === platform) : all;
  }
  return null;
}
