'use client';

import Image from 'next/image';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';
import { useScrollTimelineSupport } from '@/lib/scroll-timeline';

/**
 * A still of the 3D bubble (the same image the hero uses), floating above the final
 * call to action. A still is sharper than a second live canvas and costs nothing.
 */
export default function FloatingBubble() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const css = useScrollTimelineSupport();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const rotate = useTransform(scrollYProgress, [0, 1], [-10, 10]);
  const y = useTransform(scrollYProgress, [0, 1], [40, -40]);

  return (
    <motion.div
      ref={ref}
      style={reduced || css ? undefined : { rotate, y }}
      className={`mx-auto mb-10 w-[min(52vw,260px)] ${reduced ? '' : 'float-scroll'}`}
    >
      <div className="float-y">
        <Image
          src="/render/bubble-hero.webp"
          alt=""
          width={1200}
          height={1200}
          sizes="(max-width: 500px) 52vw, 260px"
          className="h-auto w-full"
        />
      </div>
    </motion.div>
  );
}
