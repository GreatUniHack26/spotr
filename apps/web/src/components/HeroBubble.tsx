'use client';

import Image from 'next/image';
import { motion, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useRef } from 'react';

/** Bubble width as a share of the image (the render has glow around it). */
const BUBBLE_IN_IMAGE = 0.77;
/** Bubble width as a share of the wordmark slot, matching the 3D scene. */
const BUBBLE_IN_SLOT = 0.94;
const IMAGE_IN_SLOT = BUBBLE_IN_SLOT / BUBBLE_IN_IMAGE;
/**
 * Largest scroll scale. The bubble is laid out at this size and scaled *down*, so Safari
 * rasterises it once at full size; scaling a small layer up makes WebKit re-draw it on
 * every scroll frame.
 */
const MAX_SCALE = 3.2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Still render of the 3D bubble (captured from the live scene). It is the hero's first
 * paint everywhere, and the whole bubble on phones. On scroll it follows the same path
 * as the 3D one: out of the slot, toward the centre, growing.
 */
export default function HeroBubble({
  slot,
  stage,
  progress,
  hidden,
  css = false,
}: {
  slot: React.RefObject<HTMLElement | null>;
  stage: React.RefObject<HTMLElement | null>;
  progress: MotionValue<number>;
  hidden: boolean;
  /** Scroll path runs as a CSS scroll-driven animation (see globals.css) instead of motion values. */
  css?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const path = useRef({ dx: 0, dy: 0, scale: 2 });

  useEffect(() => {
    const measure = () => {
      const s = slot.current?.getBoundingClientRect();
      const st = stage.current?.getBoundingClientRect();
      if (!s || !st || s.width === 0) return;
      const bubble = s.width * BUBBLE_IN_SLOT;
      path.current = {
        dx: st.left + st.width / 2 - (s.left + s.width / 2),
        dy: st.top + st.height * 0.44 - (s.top + s.height / 2),
        scale: Math.min(MAX_SCALE, (st.height * 0.62) / bubble, (st.width * 0.7) / bubble),
      };
      // End point of the CSS version of the path.
      el.current?.style.setProperty('--bubble-dx', `${path.current.dx}px`);
      el.current?.style.setProperty('--bubble-dy', `${path.current.dy}px`);
      el.current?.style.setProperty('--bubble-end', `${path.current.scale / MAX_SCALE}`);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [slot, stage]);

  const k = useTransform(progress, (p) => smooth(clamp01(p / 0.75)));
  const x = useTransform(k, (v) => v * path.current.dx);
  const y = useTransform(k, (v) => v * path.current.dy);
  const scale = useTransform(k, (v) => (1 + v * (path.current.scale - 1)) / MAX_SCALE);

  return (
    <motion.div
      ref={el}
      aria-hidden
      // Centring uses the CSS `translate` property (Tailwind), so it doesn't clash with
      // the scroll-driven `transform` that motion writes.
      className={`hero-bubble pointer-events-none absolute top-1/2 left-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 will-change-transform ${hidden ? 'opacity-0' : 'opacity-100'}`}
      style={
        css
          ? { width: `${IMAGE_IN_SLOT * MAX_SCALE * 100}%`, '--bubble-start': `${1 / MAX_SCALE}` } as React.CSSProperties
          : { width: `${IMAGE_IN_SLOT * MAX_SCALE * 100}%`, x, y, scale }
      }
    >
      <div className="bubble-in relative h-full w-full">
        <Image
          src="/render/bubble-hero.webp"
          alt=""
          fill
          priority
          sizes="(max-width: 900px) 95vw, 50vw"
          className="object-contain"
        />
      </div>
    </motion.div>
  );
}
