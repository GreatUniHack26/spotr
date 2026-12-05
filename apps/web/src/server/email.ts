// Activation key email, sent through Resend's HTTP API (no SDK).
// The key only ever travels in this email; it is never returned to the browser.

export type ActivationEmail = { subject: string; text: string; html: string };

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Plain, on-brand email: black, white and one lime, system type, no images. */
export function activationEmail(key: string, testflightUrl?: string | null): ActivationEmail {
  const subject = 'Your Spotr activation key';
  const link = testflightUrl && /^https:\/\//.test(testflightUrl) ? testflightUrl : null;

  const text = [
    'You’re on the Spotr early access list.',
    '',
    'Your activation key:',
    key,
    '',
    'Enter it the first time you open Spotr. It works on one phone.',
    link ? `Install the beta through TestFlight: ${link}` : 'We’ll send the install link when your spot opens.',
    '',
    'Didn’t sign up? You can ignore this email.',
  ].join('\n');

  const font = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#000;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000;">
      <tr><td align="center" style="padding:48px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;font-family:${font};color:#f5f5f7;">
          <tr><td style="font-size:28px;font-weight:600;letter-spacing:-0.03em;padding-bottom:8px;">spotr</td></tr>
          <tr><td style="font-size:17px;line-height:1.5;color:rgba(255,255,255,0.7);padding-bottom:28px;">You’re on the early access list. Here’s your activation key.</td></tr>
          <tr><td style="padding:20px;border:1px solid rgba(255,255,255,0.14);border-radius:20px;background:#0d0d0d;">
            <div style="font-size:13px;color:rgba(255,255,255,0.45);padding-bottom:8px;">Activation key</div>
            <div style="font-size:24px;font-weight:600;letter-spacing:0.04em;color:#b4f22e;font-family:ui-monospace,Menlo,monospace;">${escapeHtml(key)}</div>
          </td></tr>
          <tr><td style="font-size:15px;line-height:1.6;color:rgba(255,255,255,0.6);padding-top:24px;">Enter it the first time you open Spotr. It works on one phone.</td></tr>
          ${
            link
              ? `<tr><td style="padding-top:24px;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#b4f22e;color:#000;font-weight:600;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:999px;">Install with TestFlight</a></td></tr>`
              : `<tr><td style="font-size:15px;line-height:1.6;color:rgba(255,255,255,0.6);padding-top:8px;">We’ll send the install link when your spot opens.</td></tr>`
          }
          <tr><td style="font-size:13px;color:rgba(255,255,255,0.35);padding-top:40px;">Didn’t sign up? You can ignore this email.</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export type Mailer = {
  configured: boolean;
  sendActivationKey(to: string, key: string): Promise<void>;
};

export function createMailer({
  apiKey,
  from,
  testflightUrl,
  fetchImpl = fetch,
}: {
  apiKey?: string;
  from?: string;
  testflightUrl?: string | null;
  fetchImpl?: typeof fetch;
}): Mailer {
  const configured = Boolean(apiKey && from);
  return {
    configured,
    async sendActivationKey(to, key) {
      if (!configured) throw new Error('Email is not configured.');
      const { subject, text, html } = activationEmail(key, testflightUrl);
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`Resend rejected the email (${res.status}).`);
    },
  };
}

export const mailer = createMailer({
  apiKey: process.env.RESEND_API_KEY,
  from: process.env.EMAIL_FROM,
  testflightUrl: process.env.NEXT_PUBLIC_TESTFLIGHT_URL,
});

/**
 * Delivers a key. Without email configured, development prints it to the server log so the
 * flow can be tested; production only logs that delivery is pending (never the key).
 */
export async function deliverActivationKey(to: string, key: string, m: Mailer = mailer) {
  if (!m.configured) {
    if (process.env.NODE_ENV === 'development') console.info(`[dev] activation key for ${to}: ${key}`);
    else console.warn('activation: email not configured, key not delivered (user can request a new one later)');
    return false;
  }
  try {
    await m.sendActivationKey(to, key);
    return true;
  } catch (error) {
    console.error('activation: email failed', error instanceof Error ? error.message : error);
    return false;
  }
}
