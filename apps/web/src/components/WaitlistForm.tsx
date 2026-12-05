'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useId, useState } from 'react';
import LiquidGlass from './LiquidGlass';

type Status = 'idle' | 'loading' | 'done' | 'error';
const TESTFLIGHT_URL = process.env.NEXT_PUBLIC_TESTFLIGHT_URL;

const PLATFORM_OPTIONS = [
  { value: 'ios', label: 'iPhone' },
  { value: 'android', label: 'Android' },
] as const;

export default function WaitlistForm({ align = 'start' }: { align?: 'start' | 'center' }) {
  const uid = useId();
  const [email, setEmail] = useState('');
  const [platform, setPlatform] = useState<string>('');
  const [company, setCompany] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [alreadySignedUp, setAlreadySignedUp] = useState(false);
  const [resend, setResend] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function requestNewKey() {
    if (resend === 'sending') return;
    setResend('sending');
    try {
      const res = await fetch('/api/activation/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      setResend(res.ok ? 'sent' : 'error');
    } catch {
      setResend('error');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === 'loading') return;
    setStatus('loading');
    setMessage('');
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, platform: platform || undefined, company }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; alreadySignedUp?: boolean };
      if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
      setAlreadySignedUp(data.alreadySignedUp === true);
      setStatus('done');
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    }
  }

  const center = align === 'center';

  return (
    <div className={`w-full max-w-md ${center ? 'mx-auto' : ''}`}>
      <AnimatePresence mode="wait" initial={false}>
        {status === 'done' ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            role="status"
          >
            <LiquidGlass radius={24} className={`flex items-center gap-4 p-5 ${center ? 'text-left' : ''}`}>
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.1 }}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lime text-black"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12l5 5L20 7" />
                </svg>
              </motion.span>
              <div>
                {alreadySignedUp ? (
                  <>
                    <p className="font-medium">You’re already on the list.</p>
                    {resend === 'sent' ? (
                      <p className="text-sm text-white/55">If that email is on the list, a new key is on its way.</p>
                    ) : (
                      <p className="text-sm text-white/55">
                        Lost your key?{' '}
                        <button
                          type="button"
                          onClick={requestNewKey}
                          disabled={resend === 'sending'}
                          className="font-medium text-lime underline-offset-2 hover:underline disabled:opacity-60"
                        >
                          {resend === 'sending' ? 'Sending…' : 'Email me a new one'}
                        </button>
                        {resend === 'error' && <span className="block text-red-300">That didn’t work. Try again in a minute.</span>}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="font-medium">Check your inbox.</p>
                    <p className="text-sm text-white/55">
                      We’ve emailed your activation key to <span className="text-white/80">{email.trim().toLowerCase()}</span>. Enter it the
                      first time you open Spotr.
                    </p>
                    {TESTFLIGHT_URL && (
                      <a href={TESTFLIGHT_URL} className="mt-2 inline-block text-sm font-medium text-lime underline-offset-2 hover:underline">
                        Install with TestFlight
                      </a>
                    )}
                  </>
                )}
              </div>
            </LiquidGlass>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} exit={{ opacity: 0 }} noValidate>
            <LiquidGlass radius={999} bezel={18} className="flex items-center gap-2 p-1.5 transition-shadow focus-within:shadow-[inset_0_0_0_1px_rgba(180,242,46,0.55)]">
              <label htmlFor={`${uid}-email`} className="sr-only">
                Email address
              </label>
              <input
                id={`${uid}-email`}
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="min-w-0 flex-1 bg-transparent pl-4 text-[16px] text-white placeholder:text-white/40 focus:outline-none"
              />
              <input
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                name="company"
              />
              <button
                type="submit"
                disabled={status === 'loading'}
                className="relative shrink-0 rounded-full bg-lime px-5 py-3 text-[15px] font-semibold text-black transition-[background-color,transform] hover:bg-lime-soft active:scale-[0.97] disabled:opacity-70"
              >
                <span className={status === 'loading' ? 'opacity-0' : ''}>Join the beta</span>
                {status === 'loading' && (
                  <span className="absolute inset-0 grid place-items-center" aria-label="Sending">
                    <motion.span
                      className="h-4 w-4 rounded-full border-2 border-black/30 border-t-black"
                      animate={{ rotate: 360 }}
                      transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                    />
                  </span>
                )}
              </button>
            </LiquidGlass>

            <div className={`mt-4 flex items-center gap-1 text-[13px] text-white/45 ${center ? 'justify-center' : 'pl-4'}`}>
              <span className="mr-2">I use</span>
              {PLATFORM_OPTIONS.map((o) => {
                const on = platform === o.value;
                return (
                  <button
                    type="button"
                    key={o.value}
                    aria-pressed={on}
                    onClick={() => setPlatform(on ? '' : o.value)}
                    className={`min-h-11 rounded-full px-3.5 py-2 transition-colors ${on ? 'bg-white text-black' : 'text-white/60 hover:text-white'}`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>

            <AnimatePresence>
              {status === 'error' && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className={`mt-3 text-sm text-red-300 ${center ? 'text-center' : 'pl-4'}`}
                  role="alert"
                >
                  {message}
                </motion.p>
              )}
            </AnimatePresence>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
