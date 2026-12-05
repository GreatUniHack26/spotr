'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';
import LiquidGlass from './LiquidGlass';
import Reveal from './Reveal';

type Feature = { title: string; body: string; visual: React.ReactNode };

const FEATURES: Feature[] = [
  {
    title: 'Listens with the screen locked',
    body: 'Start a workout and Spotr listens until you pause or finish. Backgrounded, locked, in your pocket. Built for sessions up to two hours.',
    visual: <LockedVisual />,
  },
  {
    title: 'Works without signal',
    body: 'Basement gym with no bars? Your logs save on the phone and sync when you’re back online.',
    visual: <OfflineVisual />,
  },
  {
    title: 'Asks when it’s unsure',
    body: 'If it didn’t catch you clearly, it checks before saving. Nothing in your log changes silently.',
    visual: <AskVisual />,
  },
  {
    title: 'Undo anything',
    body: 'Every set can be reviewed and edited after it’s saved, with undo when you get it wrong.',
    visual: <UndoVisual />,
  },
  {
    title: 'The whole session',
    body: 'Rest timers, supersets, saved routines and weight changes. Strength and cardio, kilos or pounds.',
    visual: <SessionVisual />,
  },
  {
    title: 'Ask about your training',
    body: 'Summaries and comparisons from your own logged workouts. Share read-only history with a training partner and revoke it anytime.',
    visual: <ChatVisual />,
  },
];

function Heading() {
  return (
    <h2 className="text-[clamp(2.2rem,5.6vw,4.4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
      Hands on the bar.
      <br />
      Phone in your pocket.
    </h2>
  );
}

function Panel({ f, i }: { f: Feature; i: number }) {
  return (
    <LiquidGlass radius={36} bezel={28} strength={50} className="flex h-full flex-col justify-between overflow-hidden p-7 sm:p-10">
      <div className="flex items-start justify-between gap-6">
        <p className="text-[15px] tabular-nums text-white/35">
          {String(i + 1).padStart(2, '0')} / {String(FEATURES.length).padStart(2, '0')}
        </p>
      </div>
      <div className="grid flex-1 place-items-center py-6 md:py-8">{f.visual}</div>
      <div>
        <h3 className="text-[clamp(1.5rem,2.4vw,2.2rem)] font-semibold tracking-[-0.03em]">{f.title}</h3>
        <p className="mt-3 max-w-md text-[16px] leading-relaxed text-white/55">{f.body}</p>
      </div>
    </LiquidGlass>
  );
}

/**
 * Pinned horizontal rail on larger screens: scrolling down slides the glass panels
 * sideways. Phones get a plain vertical stack.
 */
export default function Features() {
  const rail = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: rail, offset: ['start start', 'end end'] });
  // Track is (panels × 46vw + gaps); move it so the last panel ends near the right edge.
  const x = useTransform(scrollYProgress, [0.05, 0.95], ['0vw', `-${(FEATURES.length - 1.9) * 48}vw`]);

  return (
    // One anchor for both layouts so the nav link works on every screen size.
    <div id="features">
      {/* Desktop: pinned rail */}
      <section ref={rail} className="relative hidden md:block" style={{ height: `${FEATURES.length * 70}svh` }}>
        <div className="sticky top-0 flex h-svh flex-col justify-center overflow-hidden">
          <div className="mx-auto w-full max-w-6xl px-8">
            <Heading />
          </div>
          <motion.div style={{ x }} className="mt-12 flex gap-[2vw] pl-[max(2rem,calc((100vw-72rem)/2+2rem))]">
            {FEATURES.map((f, i) => (
              <div key={f.title} className="h-[min(58svh,560px)] w-[46vw] max-w-[680px] shrink-0">
                <Panel f={f} i={i} />
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Phones: stacked */}
      <section className="relative mx-auto max-w-6xl px-5 py-24 md:hidden">
        <Reveal>
          <Heading />
        </Reveal>
        <div className="mt-12 space-y-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={0.04}>
              <div className="grid min-h-[340px]">
                <Panel f={f} i={i} />
              </div>
            </Reveal>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ---------- small live illustrations ---------- */

function LockedVisual() {
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex h-10 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: 28 }).map((_, i) => (
          <motion.span
            key={i}
            className="w-[3px] rounded-full bg-lime/80"
            animate={{ height: [6, 8 + ((i * 37) % 30), 6] }}
            transition={{ duration: 1.1 + (i % 5) * 0.15, repeat: Infinity, ease: 'easeInOut', delay: i * 0.03 }}
          />
        ))}
      </div>
      <div className="flex items-center gap-3 text-[14px] text-white/60">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <rect x="5" y="11" width="14" height="10" rx="2.5" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <span className="tabular-nums">Screen locked · 01:12:48</span>
      </div>
    </div>
  );
}

function OfflineVisual() {
  return (
    <div className="flex items-center gap-4 text-[14px]">
      <span className="rounded-full border border-white/15 px-4 py-2 text-white/50 line-through decoration-white/30">No signal</span>
      <motion.span
        animate={{ x: [0, 8, 0] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        className="text-white/40"
        aria-hidden
      >
        →
      </motion.span>
      <span className="rounded-full bg-white px-4 py-2 font-medium text-black">Saved on device</span>
    </div>
  );
}

function AskVisual() {
  return (
    <div className="space-y-3 text-[15px]">
      <p className="text-white/45">“Sixty… fifteen?”</p>
      <motion.p
        initial={{ opacity: 0, y: 6 }}
        whileInView={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.6 }}
        className="rounded-2xl bg-white/[0.07] px-4 py-3 text-white"
      >
        Did you mean: Log 15 reps 60 kg?
      </motion.p>
    </div>
  );
}

function UndoVisual() {
  return (
    <div className="flex items-center gap-4">
      <span className="text-[15px] tabular-nums text-white/40 line-through">Set 4 · 90 kg × 6</span>
      <motion.span
        animate={{ rotate: [0, -360] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: [0.6, 0, 0.2, 1], repeatDelay: 1.2 }}
        className="grid h-11 w-11 place-items-center rounded-full bg-white text-black"
        aria-hidden
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 14L4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
        </svg>
      </motion.span>
    </div>
  );
}

function SessionVisual() {
  return (
    <div className="flex items-center gap-5">
      <svg width="64" height="64" viewBox="0 0 36 36" className="-rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3" />
        <motion.circle
          cx="18"
          cy="18"
          r="15"
          fill="none"
          stroke="#b4f22e"
          strokeWidth="3"
          strokeLinecap="round"
          animate={{ pathLength: [1, 0] }}
          transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
        />
      </svg>
      <div className="text-[14px] leading-7 text-white/60">
        <p>Rest · 2:00</p>
        <p>Superset · Rows</p>
        <p>Routine · Push day</p>
      </div>
    </div>
  );
}

function ChatVisual() {
  return (
    <div className="w-full max-w-sm space-y-2 text-[14px]">
      <p className="ml-auto w-fit rounded-2xl rounded-br-md bg-white px-4 py-2 text-black">How did bench go this week?</p>
      <p className="w-fit rounded-2xl rounded-bl-md bg-white/[0.07] px-4 py-2 text-white/75">Top set went from 80 × 8 to 85 × 8.</p>
    </div>
  );
}
