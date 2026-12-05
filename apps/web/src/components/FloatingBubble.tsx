'use client';

import Image from 'next/image';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';

/**
 * The Cycles render of the bubble (apps/web/blender/render_bubble.py), floating above the
 * final call to action. A still is sharper than a second live canvas and costs nothing.
 */
export default function FloatingBubble() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const rotate = useTransform(scrollYProgress, [0, 1], [-10, 10]);
  const y = useTransform(scrollYProgress, [0, 1], [40, -40]);

  return (
    <motion.div ref={ref} style={reduced ? undefined : { rotate, y }} className="mx-auto mb-6 w-[min(56vw,300px)]">
      <motion.div
        animate={reduced ? undefined : { y: [0, -10, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Image
          src="/render/bubble.png"
          alt=""
          width={1400}
          height={1400}
          sizes="300px"
          className="h-auto w-full scale-[1.9] mix-blend-screen"
        />
      </motion.div>
    </motion.div>
  );
}
