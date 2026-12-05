'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Liquid glass surface. On Chromium, the backdrop is bent at the edges by an SVG
 * displacement map built for the element's exact size and corner radius, so content
 * behind it lenses like a thick glass rim. Other browsers get a frosted fallback.
 */
// Only Chromium applies SVG filters inside backdrop-filter. The lens is a full-screen
// filter pass per glass element, so touch devices (phones, tablets) get the frosted look.
const isChromium = () =>
  /Chrome|Chromium|Edg\//.test(navigator.userAgent) &&
  !/Firefox/.test(navigator.userAgent) &&
  window.matchMedia('(pointer: fine)').matches &&
  !document.documentElement.classList.contains('touch');
const noSubscribe = () => () => {};

export default function LiquidGlass({
  children,
  className = '',
  radius = 28,
  bezel = 22,
  strength = 46,
  as: Tag = 'div',
  ...rest
}: {
  children?: React.ReactNode;
  className?: string;
  /** Corner radius in px; use a large number for a pill. */
  radius?: number;
  /** Width of the refracting rim in px. */
  bezel?: number;
  /** Displacement scale in px. */
  strength?: number;
  as?: 'div' | 'nav' | 'section' | 'form';
} & React.HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);
  const id = useId().replace(/:/g, '');
  const [map, setMap] = useState<{ url: string; w: number; h: number } | null>(null);
  const supported = useSyncExternalStore(noSubscribe, isChromium, () => false);

  useEffect(() => {
    const el = ref.current;
    if (!supported || !el) return;
    const build = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width < 2 || height < 2) return;
      setMap({ url: displacementMap(width, height, Math.min(radius, height / 2, width / 2), bezel), w: width, h: height });
    };
    // ResizeObserver fires once on observe, which builds the first map.
    const ro = new ResizeObserver(build);
    ro.observe(el);
    return () => ro.disconnect();
  }, [supported, radius, bezel]);

  const live = supported && map;
  const Comp = Tag as React.ElementType;

  return (
    <Comp
      ref={ref}
      {...rest}
      className={`liquid-glass ${className}`}
      style={{
        borderRadius: radius,
        ...(live ? { backdropFilter: `url(#${id}) blur(1.5px) saturate(1.6) brightness(1.08)` } : null),
        ...rest.style,
      }}
    >
      {live && (
        <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
          <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
      {children}
    </Comp>
  );
}

/**
 * Encodes, per pixel, a vector pointing inward from the nearest edge (R = x, G = y,
 * 128 = none). Strength rises toward the edge with a convex profile, which samples
 * the backdrop from further inside: the magnified, bent look of a glass rim.
 */
function displacementMap(w: number, h: number, r: number, bezel: number) {
  const scale = Math.min(1, 320 / Math.max(w, h)); // map resolution; SVG scales it up
  const W = Math.max(8, Math.round(w * scale));
  const H = Math.max(8, Math.round(h * scale));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const hw = w / 2;
  const hh = h / 2;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = (i + 0.5) / scale - hw;
      const y = (j + 0.5) / scale - hh;
      // Signed distance to a rounded rectangle and its outward normal.
      const qx = Math.abs(x) - (hw - r);
      const qy = Math.abs(y) - (hh - r);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outside = Math.hypot(ox, oy);
      const sd = outside + Math.min(Math.max(qx, qy), 0) - r;
      let nx = 0;
      let ny = 0;
      if (outside > 0) {
        nx = (ox / outside) * Math.sign(x);
        ny = (oy / outside) * Math.sign(y);
      } else if (qx > qy) {
        nx = Math.sign(x);
      } else {
        ny = Math.sign(y);
      }
      const d = -sd; // distance inside from the edge
      let m = 0;
      if (d >= 0 && d < bezel) {
        const t = 1 - d / bezel;
        m = t * t * (3 - 2 * t); // smooth convex falloff
      }
      const k = (j * W + i) * 4;
      img.data[k] = 128 - nx * m * 127;
      img.data[k + 1] = 128 - ny * m * 127;
      img.data[k + 2] = 128;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}
