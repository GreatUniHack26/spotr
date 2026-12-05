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
    <motion.div ref={ref} style={reduced ? undefined : { rotate, y }} className="mx-auto mb-10 w-[min(52vw,260px)]">
      <motion.div
        animate={reduced ? undefined : { y: [0, -10, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Image
          src="/render/bubble.png"
          alt=""
          width={860}
          height={860}
          sizes="260px"
          className="h-auto w-full mix-blend-screen"
        />
      </motion.div>
    </motion.div>
  );
}
