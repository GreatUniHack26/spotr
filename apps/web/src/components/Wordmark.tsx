'use client';

import { motion, type MotionValue } from 'motion/react';
import { BUBBLE_SLOT, LETTERS, WORDMARK_HEIGHT, type Letter } from './wordmark-paths';

const TOTAL = LETTERS.s.w + LETTERS.p.w + BUBBLE_SLOT + LETTERS.t.w + LETTERS.r.w;
const LEFT = LETTERS.s.w + LETTERS.p.w;
const RIGHT = LETTERS.t.w + LETTERS.r.w;
const pct = (w: number) => `${(w / TOTAL) * 100}%`;

/** Letters slide in with a CSS animation, so they show before any JavaScript runs. */
function Glyph({ letter, group, color, delay, from }: { letter: Letter; group: number; color: string; delay: number; from: number }) {
  return (
    <svg
      viewBox={`0 0 ${letter.w} ${WORDMARK_HEIGHT}`}
      style={{ width: `${(letter.w / group) * 100}%`, '--delay': `${delay}s`, '--from': `${from}px` } as React.CSSProperties}
      className="glyph-in h-full shrink-0 overflow-visible"
      aria-hidden
    >
      <g transform={letter.transform}>
        <path d={letter.d} fill={color} />
      </g>
    </svg>
  );
}

/**
 * The Spotr wordmark drawn from traced vectors, with an empty slot where the "o" bubble
 * goes. The live 3D bubble positions itself over `slotRef`. On scroll the two halves part.
 */
export default function Wordmark({
  slotRef,
  leftX,
  rightX,
  opacity,
  fallback,
}: {
  slotRef: React.RefObject<HTMLDivElement | null>;
  /** Omitted when the hero's scroll effects run in CSS. */
  leftX?: MotionValue<string>;
  rightX?: MotionValue<string>;
  opacity?: MotionValue<number>;
  fallback?: React.ReactNode;
}) {
  return (
    <div className="relative flex w-full" style={{ aspectRatio: `${TOTAL} / ${WORDMARK_HEIGHT}` }}>
      <motion.div className="hero-left flex h-full" style={{ x: leftX, opacity, width: pct(LEFT) }}>
        <div className="flex h-full w-full">
          <Glyph letter={LETTERS.s} group={LEFT} color="#fff" delay={0.15} from={-60} />
          <Glyph letter={LETTERS.p} group={LEFT} color="#fff" delay={0.25} from={-40} />
        </div>
      </motion.div>
      <div ref={slotRef} className="relative h-full shrink-0" style={{ width: pct(BUBBLE_SLOT) }}>
        {fallback}
      </div>
      <motion.div className="hero-right flex h-full" style={{ x: rightX, opacity, width: pct(RIGHT) }}>
        <div className="flex h-full w-full">
          <Glyph letter={LETTERS.t} group={RIGHT} color="#fff" delay={0.25} from={40} />
          <Glyph letter={LETTERS.r} group={RIGHT} color="#b4f22e" delay={0.35} from={60} />
        </div>
      </motion.div>
    </div>
  );
}
