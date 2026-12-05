import { createHash, randomInt } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { WaitlistEntry } from '../lib/waitlist-validation';

const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const group = `[${alphabet}]{4}`;
const keyPattern = new RegExp(`^SPOTR-${group}-${group}-${group}$`);

export function generateActivationKey() {
  const group = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
  return `SPOTR-${group()}-${group()}-${group()}`;
}

export function hashActivationKey(input: unknown) {
  if (typeof input !== 'string' || input.length > 64) return null;
  const key = input.trim().toUpperCase();
  return keyPattern.test(key) ? createHash('sha256').update(key).digest('hex') : null;
}

type WaitlistRow = WaitlistEntry & { created_at: string };
type LocalData = {
  waitlist: (WaitlistRow & { user_agent?: string | null; source?: string })[];
  activationKeys: { email: string; key_hash: string; created_at: string; redeemed_at: string | null; redeemed_device_id: string | null }[];
};
type Options = { supabaseUrl?: string; serviceRoleKey?: string; developmentPath?: string };

function hasCode(error: unknown, code: string) {
  return error instanceof Error && 'code' in error && error.code === code;
}

async function readLocal(path: string): Promise<LocalData> {
  try {
    const data = JSON.parse(await readFile(path, 'utf8')) as LocalData | LocalData['waitlist'];
    return Array.isArray(data) ? { waitlist: data, activationKeys: [] } : data;
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
    return { waitlist: [], activationKeys: [] };
  }
}

async function lockLocal(path: string) {
  for (let tries = 0; ; tries++) {
    try {
      return await open(path, 'wx');
    } catch (error) {
      if (!hasCode(error, 'EEXIST') || tries >= 50) throw error;
      await delay(20);
    }
  }
}

async function updateLocal(path: string, update: (data: LocalData) => 'write' | 'accept' | 'reject') {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const lockPath = `${path}.lock`;
  const lock = await lockLocal(lockPath);
  try {
    const data = await readLocal(path);
    const result = update(data);
    if (result !== 'write') return result === 'accept';
    const nextPath = `${path}.next`;
    await writeFile(nextPath, JSON.stringify(data), { mode: 0o600 });
    await rename(nextPath, path);
    return true;
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

export function createActivationStore({ supabaseUrl, serviceRoleKey, developmentPath }: Options) {
  const remote = Boolean(supabaseUrl && serviceRoleKey);

  async function request(path: string, init?: RequestInit) {
    const response = await fetch(`${supabaseUrl?.replace(/\/+$/, '')}/rest/v1/${path}`, {
      ...init,
      cache: 'no-store',
      // Works with both key formats: a legacy service_role JWT goes in both headers;
      // a new secret key (sb_secret_…) goes in `apikey` only, and Supabase's gateway
      // swaps in the service-role JWT itself.
      headers: {
        apikey: serviceRoleKey ?? '',
        ...(serviceRoleKey?.startsWith('eyJ') ? { Authorization: `Bearer ${serviceRoleKey}` } : {}),
        'Content-Type': 'application/json',
      },
    });
    if (!response.ok) throw new Error('Waitlist storage request failed.');
    return response;
  }

  async function rpc(name: string, body: object): Promise<boolean> {
    const result: unknown = await (await request(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) })).json();
    if (typeof result !== 'boolean') throw new Error('Invalid activation storage response.');
    return result;
  }

  return {
    configured: remote || Boolean(developmentPath),
    async signup(entry: WaitlistEntry, userAgent: string | null) {
      const email = entry.email.trim().toLowerCase();
      const agent = userAgent?.slice(0, 300) ?? null;
      const key = generateActivationKey();
      const hash = hashActivationKey(key);
      if (hash === null) throw new Error('Invalid generated activation key.');
      let inserted: boolean;
      if (remote) {
        inserted = await rpc('signup_for_activation', {
          signup_email: email, signup_platform: entry.platform, signup_user_agent: agent, activation_hash: hash,
        });
      } else if (developmentPath) {
        inserted = await updateLocal(developmentPath, (data) => {
          if (data.activationKeys.some(row => row.email === email)) return 'reject';
          if (data.activationKeys.some(row => row.key_hash === hash)) throw new Error('Duplicate activation hash.');
          const createdAt = new Date().toISOString();
          if (!data.waitlist.some(row => row.email === email)) {
            data.waitlist.push({ ...entry, email, source: 'landing', user_agent: agent, created_at: createdAt });
          }
          data.activationKeys.push({ email, key_hash: hash, created_at: createdAt, redeemed_at: null, redeemed_device_id: null });
          return 'write';
        });
      } else {
        throw new Error('Waitlist storage is not configured.');
      }
      return inserted ? key : null;
    },
    /**
     * Issues a fresh key for someone already on the waitlist whose key hasn't been
     * used yet (lost email, or a signup from before email delivery). The old key stops
     * working. Returns the new key, or null if there's nothing to reissue.
     */
    async reissue(rawEmail: string) {
      const email = rawEmail.trim().toLowerCase();
      const key = generateActivationKey();
      const hash = hashActivationKey(key);
      if (hash === null) throw new Error('Invalid generated activation key.');
      let issued: boolean;
      if (remote) {
        issued = await rpc('reissue_activation', { signup_email: email, activation_hash: hash });
      } else if (developmentPath) {
        issued = await updateLocal(developmentPath, (data) => {
          if (!data.waitlist.some(row => row.email === email)) return 'reject';
          const row = data.activationKeys.find(row => row.email === email);
          if (row && row.redeemed_at !== null) return 'reject';
          if (row) {
            row.key_hash = hash;
            row.created_at = new Date().toISOString();
          } else {
            data.activationKeys.push({ email, key_hash: hash, created_at: new Date().toISOString(), redeemed_at: null, redeemed_device_id: null });
          }
          return 'write';
        });
      } else {
        throw new Error('Waitlist storage is not configured.');
      }
      return issued ? key : null;
    },
    async redeem(input: unknown, deviceId: string | null) {
      const hash = hashActivationKey(input);
      if (hash === null) return false;
      if (remote) return rpc('redeem_activation', { activation_hash: hash, device_id: deviceId });
      if (!developmentPath) throw new Error('Waitlist storage is not configured.');
      return updateLocal(developmentPath, (data) => {
        const row = data.activationKeys.find(row => row.key_hash === hash);
        if (!row) return 'reject';
        if (row.redeemed_at !== null) {
          return deviceId !== null && row.redeemed_device_id === deviceId ? 'accept' : 'reject';
        }
        row.redeemed_at = new Date().toISOString();
        row.redeemed_device_id = deviceId;
        return 'write';
      });
    },
    async listSignups(platform: string | null): Promise<WaitlistRow[] | null> {
      if (remote) {
        const query = new URLSearchParams({ select: 'email,platform,created_at', order: 'created_at.asc' });
        if (platform) query.set('platform', `eq.${platform}`);
        return (await (await request(`waitlist?${query}`)).json()) as WaitlistRow[];
      }
      if (!developmentPath) return null;
      return (await readLocal(developmentPath)).waitlist
        .filter(row => !platform || row.platform === platform)
        .map(({ email, platform, created_at }) => ({ email, platform, created_at }));
    },
  };
}

export const activationStore = createActivationStore({
  supabaseUrl: process.env.SUPABASE_URL,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  developmentPath: process.env.NODE_ENV === 'development' ? resolve('.data/waitlist.json') : undefined,
});
