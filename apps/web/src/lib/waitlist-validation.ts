// Pure validation for waitlist signups. No imports, so Node's test runner can load it directly.

export const PLATFORMS = ['ios', 'android', 'both'] as const;
export type Platform = (typeof PLATFORMS)[number];

export type WaitlistEntry = {
  email: string;
  platform: Platform | null;
};

export type ValidationResult =
  | { ok: true; entry: WaitlistEntry }
  | { ok: false; error: string; bot?: boolean };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateSignup(input: unknown): ValidationResult {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid request.' };
  const body = input as Record<string, unknown>;

  // Honeypot: real users never see or fill this field.
  if (typeof body.company === 'string' && body.company.trim() !== '') {
    return { ok: false, error: 'Invalid request.', bot: true };
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }

  let platform: Platform | null = null;
  if (body.platform !== undefined && body.platform !== null && body.platform !== '') {
    if (!PLATFORMS.includes(body.platform as Platform)) {
      return { ok: false, error: 'Pick iOS, Android or both.' };
    }
    platform = body.platform as Platform;
  }

  return { ok: true, entry: { email, platform } };
}
