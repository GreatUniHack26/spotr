'use client';

import Image from 'next/image';
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from 'motion/react';
import { useEffect, useState } from 'react';
import LiquidGlass from './LiquidGlass';
import Magnetic from './Magnetic';

const LINKS = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#try', label: 'Try it' },
  { href: '#demo', label: 'Demo' },
];

const spring = { type: 'spring', stiffness: 420, damping: 34 } as const;

/**
 * Liquid glass nav that reacts to the page: a glass pill follows the hovered link,
 * the current section stays highlighted, it tucks away while scrolling down and comes
 * back on the way up, and a lime hairline tracks reading progress.
 */
export default function Nav() {
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });
  const [hidden, setHidden] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    const vh = window.innerHeight;
    setPastHero(y > vh * 1.15);
    // Hide only when moving down with intent, and never near the top.
    if (y > vh * 0.6 && y - prev > 6) setHidden(true);
    else if (prev - y > 6 || y < vh * 0.6) setHidden(false);
  });

  // Highlight the section in the middle of the screen.
  useEffect(() => {
    const els = LINKS.map((l) => document.querySelector(l.href)).filter(Boolean) as Element[];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(`#${e.target.id}`);
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const pill = hovered ?? active;

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: hidden && !open ? -110 : 0, opacity: 1 }}
      transition={{ y: { type: 'spring', stiffness: 300, damping: 32 }, opacity: { duration: 0.8, delay: 0.3 } }}
      className="fixed inset-x-0 top-3 z-50 flex justify-center px-4 sm:top-4"
    >
      <LiquidGlass
        as="nav"
        radius={open ? 28 : 999}
        bezel={16}
        strength={38}
        className="relative w-full max-w-4xl overflow-hidden transition-[border-radius] duration-300"
      >
        <div className="flex items-center justify-between py-1.5 pl-3 pr-1.5 sm:pl-4">
          <a href="#top" aria-label="Spotr home" className="flex h-9 shrink-0 items-center overflow-hidden">
            <motion.span
              className="block"
              animate={{ width: pastHero ? 'auto' : 0, opacity: pastHero ? 1 : 0, marginLeft: pastHero ? 4 : 0 }}
              transition={spring}
            >
              <Image src="/wordmark.png" alt="Spotr" width={1340} height={420} className="h-6 w-auto max-w-none mix-blend-screen" />
            </motion.span>
          </a>

          <ul className="hidden items-center text-[13px] md:flex" onMouseLeave={() => setHovered(null)}>
            {LINKS.map((l) => {
              const isPill = pill === l.href;
              return (
                <li key={l.href} className="relative">
                  {isPill && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={spring}
                      className="absolute inset-0 rounded-full bg-white/[0.09] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.25),inset_1px_1px_1px_-0.5px_rgba(255,255,255,0.5)]"
                    />
                  )}
                  <a
                    href={l.href}
                    onMouseEnter={() => setHovered(l.href)}
                    className={`relative block px-4 py-2 transition-colors ${isPill ? 'text-white' : 'text-white/60 hover:text-white'}`}
                  >
                    {l.label}
                  </a>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-1">
            <Magnetic strength={0.25}>
              <a
                href="#join"
                className="block rounded-full bg-white px-4 py-2 text-[13px] font-medium text-black transition-colors hover:bg-lime"
              >
                Get early access
              </a>
            </Magnetic>
            <button
              type="button"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="grid h-9 w-9 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 md:hidden"
            >
              <span className="relative block h-3 w-4">
                <motion.span
                  className="absolute left-0 top-0 h-[1.5px] w-full rounded bg-current"
                  animate={open ? { rotate: 45, y: 5.25 } : { rotate: 0, y: 0 }}
                  transition={spring}
                />
                <motion.span
                  className="absolute bottom-0 left-0 h-[1.5px] w-full rounded bg-current"
                  animate={open ? { rotate: -45, y: -5.25 } : { rotate: 0, y: 0 }}
                  transition={spring}
                />
              </span>
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.ul
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden px-3 md:hidden"
            >
              {LINKS.map((l, i) => (
                <motion.li
                  key={l.href}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 + i * 0.04 }}
                >
                  <a
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className={`block rounded-2xl px-3 py-3 text-[17px] font-medium ${active === l.href ? 'text-lime' : 'text-white/85'}`}
                  >
                    {l.label}
                  </a>
                </motion.li>
              ))}
              <li className="h-2" />
            </motion.ul>
          )}
        </AnimatePresence>

        {/* Reading progress */}
        <motion.span
          aria-hidden
          className="absolute inset-x-6 bottom-0 h-px origin-left bg-lime/80"
          style={{ scaleX: progress }}
        />
      </LiquidGlass>
    </motion.header>
  );
}
