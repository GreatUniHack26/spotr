'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useReducedMotion, type MotionValue } from 'motion/react';

const GlassScene = dynamic(() => import('./GlassScene'), { ssr: false });

let webgl: boolean | undefined;
export function hasWebGL() {
  if (webgl === undefined) {
    try {
      const c = document.createElement('canvas');
      webgl = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

/**
 * The live glass scene is for desktops. Phones, tablets, weak CPUs and data-saver users
 * get the still render instead: it looks the same and costs no JavaScript.
 */
function wants3D() {
  // Set before first paint by app/layout.tsx for any touch screen (phones, tablets).
  if (document.documentElement.classList.contains('touch')) return false;
  if (!hasWebGL()) return false;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const narrow = window.matchMedia('(max-width: 900px)').matches;
  const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  return !coarse && !narrow && !weak && !saveData;
}

const noSubscribe = () => () => {};

/**
 * Full-bleed canvas for the glass bubble. The bubble positions itself over `anchor`
 * and reacts to `progress`; pointer events come from `eventSource`.
 * The 3D chunk loads only after the page is idle, so it never delays first paint.
 */
export default function Hero3D({
  className = '',
  anchor,
  progress,
  eventSource,
  onReady,
}: {
  className?: string;
  anchor?: React.RefObject<HTMLElement | null>;
  progress?: MotionValue<number>;
  eventSource?: React.RefObject<HTMLElement | null>;
  onReady?: () => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion() ?? false;
  const enabled = useSyncExternalStore(noSubscribe, wants3D, () => false);
  const [idle, setIdle] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    const start = () => setIdle(true);
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(start, 600);
    return () => clearTimeout(t);
  }, [enabled]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [idle]);

  if (!enabled || !idle) return null;
  return (
    <div ref={wrap} className={`transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'} ${className}`}>
      <GlassScene
        reducedMotion={reduced}
        active={active}
        anchor={anchor}
        progress={progress}
        eventSource={eventSource}
        onReady={() => {
          setReady(true);
          onReady?.();
        }}
      />
    </div>
  );
}
