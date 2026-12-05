'use client';

import { useState } from 'react';
import LiquidGlass from './LiquidGlass';
import Reveal from './Reveal';

/**
 * Slot for the clickable product demo.
 *
 * Set NEXT_PUBLIC_DEMO_URL to any embeddable URL (an Expo web build, Figma/Framer
 * prototype, or hosted video) and it loads inside the phone frame on click.
 * Until then it shows the "coming soon" state.
 */
const DEMO_URL = process.env.NEXT_PUBLIC_DEMO_URL ?? '';

export default function DemoSlot() {
  const [launched, setLaunched] = useState(false);
  const live = DEMO_URL.length > 0;

  return (
    <section id="demo" className="relative mx-auto max-w-6xl scroll-mt-24 px-5 py-28 sm:px-8 sm:py-40">
      <div className="grid items-center gap-14 lg:grid-cols-[1fr_auto] lg:gap-24">
        <Reveal>
          <p className="text-[15px] font-medium text-lime">Interactive demo</p>
          <h2 className="mt-3 text-[clamp(2.2rem,5.2vw,4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
            Try a session before you lift.
          </h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/55">
            {live
              ? 'Start a workout, log a few sets, and see how corrections and undo work. Right here in your browser.'
              : 'A clickable demo of a full workout is on its way. Join the list and you’ll get it first.'}
          </p>
          {!live && (
            <a href="#join" className="mt-8 inline-flex items-center gap-1.5 text-[15px] font-medium text-white transition-colors hover:text-lime">
              Notify me
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
          )}
        </Reveal>

        <Reveal delay={0.1} className="flex justify-center">
          <div className="relative h-[520px] w-[270px] max-w-[78vw] sm:h-[600px] sm:w-[290px] rounded-[3rem] border border-white/15 bg-[#0a0a0a] p-2.5 shadow-[0_50px_120px_-40px_rgba(0,0,0,1)]">
            <div className="relative h-full w-full overflow-hidden rounded-[2.45rem] bg-[radial-gradient(90%_60%_at_50%_100%,rgba(180,242,46,0.22),transparent_70%)]">
              {live && launched ? (
                <iframe src={DEMO_URL} title="Spotr interactive demo" className="h-full w-full border-0" allow="autoplay; fullscreen" loading="lazy" />
              ) : (
                <div className="grid h-full place-items-center p-6">
                  <LiquidGlass radius={28} className="w-full p-6 text-center">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white text-black">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                        <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
                      </svg>
                    </span>
                    <p className="mt-5 text-[17px] font-semibold">{live ? 'Start the demo' : 'Coming soon'}</p>
                    <p className="mt-1 text-[13px] text-white/50">{live ? 'Runs in your browser.' : 'In development.'}</p>
                    {live && (
                      <button
                        type="button"
                        onClick={() => setLaunched(true)}
                        className="mt-5 w-full rounded-full bg-lime py-3 text-[15px] font-semibold text-black transition-transform active:scale-[0.97]"
                      >
                        Launch
                      </button>
                    )}
                  </LiquidGlass>
                </div>
              )}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
