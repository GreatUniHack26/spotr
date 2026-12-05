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

function isLiteDevice() {
  return window.matchMedia('(max-width: 768px)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;
}

const noSubscribe = () => () => {};

/**
 * Full-bleed canvas for the glass bubble. The bubble positions itself over `anchor`
 * and reacts to `progress`; pointer events come from `eventSource`.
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
  const canRender = useSyncExternalStore(noSubscribe, hasWebGL, () => false);
  const lite = useSyncExternalStore(noSubscribe, isLiteDevice, () => false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (!canRender) return null;
  return (
    <div ref={wrap} className={`transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'} ${className}`}>
      <GlassScene
        lite={lite}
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
