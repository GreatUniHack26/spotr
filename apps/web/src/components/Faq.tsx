'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import Reveal from './Reveal';

const FAQS = [
  {
    q: 'When can I try it?',
    a: 'Early access opens in waves, starting with a small group of testers. Join the list and we’ll email you when your spot opens.',
  },
  {
    q: 'Which phones does it work on?',
    a: 'iPhone and Android, on the two most recent major versions of each.',
  },
  {
    q: 'Does it need internet at the gym?',
    a: 'Only to sign in the first time. After that, voice and manual logging, routines, rest timers and history work offline and sync later.',
  },
  {
    q: 'What languages does it understand?',
    a: 'English to start.',
  },
  {
    q: 'What if it mishears me?',
    a: 'When it isn’t sure, it asks before saving. Everything it logs can be reviewed, edited or undone.',
  },
];

export default function Faq() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section id="faq" className="relative mx-auto max-w-3xl scroll-mt-24 px-5 py-28 sm:px-8 sm:py-36">
      <Reveal>
        <h2 className="text-[clamp(2.2rem,5.2vw,3.6rem)] font-semibold tracking-[-0.04em]">Questions</h2>
      </Reveal>
      <ul className="mt-12 border-b border-white/12">
        {FAQS.map((f, i) => {
          const isOpen = open === i;
          return (
            <li key={f.q} className="border-t border-white/12">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex w-full items-center justify-between gap-6 py-6 text-left text-[18px] font-medium tracking-[-0.01em] transition-colors hover:text-white/80"
              >
                {f.q}
                <motion.svg
                  animate={{ rotate: isOpen ? 180 : 0 }}
                  transition={{ duration: 0.3 }}
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="shrink-0 text-white/50"
                  aria-hidden
                >
                  <path d="M6 9l6 6 6-6" />
                </motion.svg>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <p className="max-w-xl pb-6 text-[16px] leading-relaxed text-white/55">{f.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
