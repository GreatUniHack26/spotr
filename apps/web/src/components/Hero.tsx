'use client';

import Image from 'next/image';
import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import Hero3D from './three/Hero3D';
import WaitlistForm from './WaitlistForm';
import Wordmark from './Wordmark';

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * The hero is the logo: a giant traced wordmark whose "o" is the live 3D glass bubble.
 * Scrolling parts the letters and lifts the bubble out of its slot, growing it until it
 * hands off to the next section.
 */
export default function Hero() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });

  const leftX = useTransform(scrollYProgress, [0, 0.7], ['0vw', '-38vw']);
  const rightX = useTransform(scrollYProgress, [0, 0.7], ['0vw', '38vw']);
  const lettersOpacity = useTransform(scrollYProgress, [0.25, 0.65], [1, 0]);
  const introOpacity = useTransform(scrollYProgress, [0, 0.18], [1, 0]);
  const introY = useTransform(scrollYProgress, [0, 0.18], [0, -30]);
  const lineOpacity = useTransform(scrollYProgress, [0.5, 0.75], [0, 1]);
  const lineY = useTransform(scrollYProgress, [0.5, 0.75], [40, 0]);

  return (
    <section id="top" ref={section} className="relative" style={{ height: '230svh' }}>
      <div ref={stage} className="sticky top-0 h-svh overflow-hidden">
        <h1 className="sr-only">Spotr. Say the set, it’s logged.</h1>

        <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 pt-10">
          <div className="w-[min(92vw,1320px,calc((100svh-330px)*2.95))]">
            <Wordmark
              slotRef={slot}
              leftX={leftX}
              rightX={rightX}
              opacity={lettersOpacity}
              fallback={
                <Image
                  src="/icon.png"
                  alt=""
                  fill
                  sizes="25vw"
                  priority
                  className={`object-contain mix-blend-screen transition-opacity duration-700 ${ready ? 'opacity-0' : 'opacity-100'}`}
                />
              }
            />
          </div>

          <motion.div style={{ opacity: introOpacity, y: introY }} className="mt-[5svh] flex w-full flex-col items-center text-center">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1.2, ease, delay: 0.7 }}
              className="text-[clamp(1.4rem,3vw,2.4rem)] font-semibold tracking-[-0.03em]"
            >
              Say the set. <span className="text-lime">It’s logged.</span>
            </motion.p>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1.2, ease, delay: 0.9 }}
              className="mt-3 max-w-md text-[16px] leading-relaxed text-white/55 sm:text-[17px]"
            >
              Hands-free workout logging through your earbuds. Even with your phone locked.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1.2, ease, delay: 1.05 }}
              className="mt-7 w-full"
            >
              <WaitlistForm align="center" />
            </motion.div>
          </motion.div>
        </div>

        <Hero3D
          className="pointer-events-none absolute inset-0 z-0"
          anchor={slot}
          progress={scrollYProgress}
          eventSource={stage}
          onReady={() => setReady(true)}
        />

        <motion.p
          style={{ opacity: lineOpacity, y: lineY }}
          className="pointer-events-none absolute inset-x-0 bottom-[11svh] z-20 px-6 text-center text-[clamp(2rem,5.5vw,4.6rem)] font-semibold leading-[1.02] tracking-[-0.045em]"
        >
          Your earbuds are
          <br />
          the <span className="text-lime">spotter.</span>
        </motion.p>
      </div>
    </section>
  );
}
