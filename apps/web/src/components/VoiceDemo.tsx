'use client';

import { AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';

type SetRow = { n: number; kg: number; reps: number; was?: number; pending?: boolean };
type Step = {
  tag: string;
  you: string;
  spotr: string;
  sets: SetRow[];
  rest?: boolean;
};

const STEPS: Step[] = [
  {
    tag: 'Log',
    you: 'Bench press. Eighty kilos, eight reps.',
    spotr: 'Bench press, 80 kg × 8. Set one saved.',
    sets: [{ n: 1, kg: 80, reps: 8 }],
  },
  {
    tag: 'Repeat',
    you: 'Same again.',
    spotr: 'Set two, 80 × 8.',
    sets: [
      { n: 1, kg: 80, reps: 8 },
      { n: 2, kg: 80, reps: 8 },
    ],
  },
  {
    tag: 'Correct',
    you: 'Actually, make that eighty-five.',
    spotr: 'Set two changed to 85 kg.',
    sets: [
      { n: 1, kg: 80, reps: 8 },
      { n: 2, kg: 85, reps: 8, was: 80 },
    ],
  },
  {
    tag: 'Rest',
    you: 'Start rest, two minutes.',
    spotr: 'Resting. I’ll ping you at two minutes.',
    sets: [
      { n: 1, kg: 80, reps: 8 },
      { n: 2, kg: 85, reps: 8 },
    ],
    rest: true,
  },
  {
    tag: 'Confirm',
    you: 'Eighty-five… fifteen?',
    spotr: '85 kg for 15 reps? Say yes to save.',
    sets: [
      { n: 1, kg: 80, reps: 8 },
      { n: 2, kg: 85, reps: 8 },
      { n: 3, kg: 85, reps: 15, pending: true },
    ],
  },
  {
    tag: 'Save',
    you: 'Yes.',
    spotr: 'Saved. Set three, 85 × 15.',
    sets: [
      { n: 1, kg: 80, reps: 8 },
      { n: 2, kg: 85, reps: 8 },
      { n: 3, kg: 85, reps: 15 },
    ],
  },
];

export default function VoiceDemo() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    setStep(Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length))));
  });
  const phoneRotate = useTransform(scrollYProgress, [0, 0.5, 1], [-14, -4, -14]);
  const phoneY = useTransform(scrollYProgress, [0, 1], [30, -30]);
  const current = STEPS[step];

  return (
    <section id="how" ref={ref} className="relative" style={{ height: `${STEPS.length * 75 + 40}svh` }}>
      <div className="sticky top-0 flex h-svh items-start overflow-hidden pt-24 md:items-center md:pt-0">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-6 px-4 sm:px-6 md:grid-cols-[0.9fr_1.1fr] md:gap-12 lg:px-8">
          {/* Phone */}
          <div className="order-2 hidden justify-center md:order-1 md:flex" style={{ perspective: 1400 }}>
            <motion.div style={{ rotateY: phoneRotate, y: phoneY }} className="relative">
              <Phone step={current} />
            </motion.div>
          </div>

          {/* Transcript */}
          <div className="order-1 md:order-2">
            <p className="text-[15px] font-medium text-lime">How it works</p>
            <h2 className="mt-3 text-[clamp(1.8rem,4.4vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.035em]">
              Talk to it like a training partner.
            </h2>

            <ol className="mt-6 flex gap-1.5 sm:mt-8" aria-label="Demo steps">
              {STEPS.map((s, i) => (
                <li key={s.tag} className="flex-1">
                  <span className="sr-only">{s.tag}</span>
                  <span className="block h-[3px] overflow-hidden rounded-full bg-white/12">
                    <span
                      className="block h-full rounded-full bg-white transition-[width] duration-500 ease-out"
                      style={{ width: i <= step ? '100%' : '0%' }}
                    />
                  </span>
                  <span className={`mt-2 hidden text-[12px] transition-colors sm:block ${i === step ? 'text-white' : 'text-white/35'}`}>{s.tag}</span>
                </li>
              ))}
            </ol>

            <div className="relative mt-4 min-h-[150px] sm:mt-10 sm:min-h-[240px]" aria-live="polite">
              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                >
                  <p className="mb-2 text-[13px] text-white/40">You</p>
                  <p className="text-xl font-semibold leading-tight tracking-[-0.02em] sm:text-[2.4rem]">
                    “
                    {current.you.split(' ').map((w, i, arr) => (
                      <motion.span
                        key={i}
                        initial={{ opacity: 0.15 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.1 + i * 0.09, duration: 0.2 }}
                      >
                        {w}
                        {i < arr.length - 1 ? ' ' : '”'}
                      </motion.span>
                    ))}
                  </p>
                  <motion.div
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.25 + current.you.split(' ').length * 0.09 }}
                    className="liquid-glass mt-4 inline-flex items-center gap-3 rounded-2xl px-4 py-3 sm:mt-6"
                  >
                    <EarIcon />
                    <span className="text-sm text-white/80 sm:text-base">{current.spotr}</span>
                  </motion.div>
                </motion.div>
              </AnimatePresence>
            </div>
            <div className="mt-2 md:hidden">
              <LiveActivity step={current} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Phone({ step }: { step: Step }) {
  return (
    <div className="relative h-[min(52svh,560px)] w-[min(26svh,280px)] rounded-[3rem] border border-white/15 bg-[#0a0a0a] p-2 shadow-[0_40px_120px_-30px_rgba(0,0,0,1),inset_0_0_0_1px_rgba(255,255,255,0.05)] md:h-[min(70svh,600px)] md:w-[min(35svh,300px)]">
      <div className="relative h-full w-full overflow-hidden rounded-[2.5rem] bg-[radial-gradient(120%_70%_at_70%_110%,rgba(180,242,46,0.35),transparent_60%),radial-gradient(80%_50%_at_10%_0%,rgba(255,255,255,0.08),transparent)] px-3 pt-3">
        {/* Dynamic island */}
        <div className="mx-auto h-6 w-24 rounded-full bg-black" />
        <div className="mt-4 text-center md:mt-6">
          <p className="text-[10px] text-white/50 md:text-xs">Thursday 5 December</p>
          <p className="text-5xl font-semibold tracking-tight text-white/90 md:text-6xl">18:42</p>
        </div>

        <div className="mt-4 md:mt-6">
          <LiveActivity step={step} />
        </div>

        <p className="absolute inset-x-0 bottom-4 text-center text-[10px] text-white/35">Screen locked · still listening</p>
      </div>
    </div>
  );
}

function LiveActivity({ step }: { step: Step }) {
  return (
    <div className="liquid-glass rounded-3xl p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="grid h-6 w-6 place-items-center rounded-lg bg-lime/15">
            <span className="h-2 w-2 rounded-full bg-lime" />
          </div>
          <span className="text-[11px] font-semibold md:text-xs">Spotr</span>
        </div>
        <Waveform />
      </div>
      <p className="mt-2 text-sm font-semibold md:text-base">Bench press</p>
      <ul className="mt-2 space-y-1.5">
        <AnimatePresence initial={false}>
          {step.sets.map((s) => (
            <motion.li
              key={s.n}
              layout
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] md:text-xs ${s.pending ? 'border border-dashed border-lime/60 bg-lime/5' : 'bg-white/[0.06]'}`}
            >
              <span className="tabular-nums text-white/45">Set {s.n}</span>
              <span className="font-semibold">
                {s.was !== undefined && (
                  <motion.span initial={{ opacity: 1 }} animate={{ opacity: 0.4 }} className="mr-1.5 text-white/40 line-through">
                    {s.was}
                  </motion.span>
                )}
                <motion.span key={`${s.n}-${s.kg}`} initial={{ color: '#b4f22e' }} animate={{ color: '#ffffff' }} transition={{ duration: 1.2 }}>
                  {s.kg} kg
                </motion.span>{' '}
                × {s.reps}
              </span>
              {s.pending ? (
                <span className="text-[10px] text-lime">Confirm?</span>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#b4f22e" strokeWidth="3" strokeLinecap="round" aria-hidden>
                  <path d="M5 12l5 5L20 7" />
                </svg>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <AnimatePresence>
        {step.rest && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <RestTimer />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function RestTimer() {
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl bg-white/[0.06] px-2.5 py-2">
      <svg width="28" height="28" viewBox="0 0 36 36" className="-rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
        <motion.circle
          cx="18"
          cy="18"
          r="15"
          fill="none"
          stroke="#b4f22e"
          strokeWidth="4"
          strokeLinecap="round"
          initial={{ pathLength: 1 }}
          animate={{ pathLength: 0.15 }}
          transition={{ duration: 6, ease: 'linear' }}
        />
      </svg>
      <div className="text-[11px] md:text-xs">
        <p className="tabular-nums text-white/45">Rest</p>
        <p className="font-semibold">2:00</p>
      </div>
    </div>
  );
}

function Waveform() {
  return (
    <div className="flex h-4 items-center gap-[2px]" aria-hidden>
      {[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.8].map((h, i) => (
        <motion.span
          key={i}
          className="w-[2px] rounded-full bg-lime"
          animate={{ height: [`${h * 40}%`, `${h * 100}%`, `${h * 40}%`] }}
          transition={{ duration: 0.8 + i * 0.07, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}
    </div>
  );
}

function EarIcon() {
  return (
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-lime/15">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b4f22e" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2" />
      </svg>
    </span>
  );
}
