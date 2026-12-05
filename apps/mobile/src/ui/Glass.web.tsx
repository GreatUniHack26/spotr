import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

/** Same edge-refraction material as Ali's landing page, with a frosted fallback. */
export function Glass({ children, style, radius = 28 }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `glass-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [map, setMap] = useState<{ url: string; w: number; h: number } | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !/Chrome|Chromium|Edg\//.test(navigator.userAgent)) return;
    const observer = new ResizeObserver(() => {
      // SVG userSpaceOnUse uses layout pixels, not the transformed screen box.
      const w = element.offsetWidth, h = element.offsetHeight;
      if (w >= 2 && h >= 2) setMap({ url: displacementMap(w, h, Math.min(radius, w / 2, h / 2)), w, h });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [radius]);
  return <div ref={ref} style={{
    display: 'flex', flexDirection: 'column', position: 'relative', boxSizing: 'border-box', isolation: 'isolate',
    background: 'linear-gradient(180deg,rgba(255,255,255,.07),transparent 55%),rgba(255,255,255,.035)',
    backdropFilter: map ? `url(#${id}) blur(1.5px) saturate(1.6) brightness(1.08)` : 'blur(18px) saturate(170%)',
    WebkitBackdropFilter: 'blur(18px) saturate(170%)',
    boxShadow: 'inset 0 0 0 .5px rgba(255,255,255,.22),inset 1.5px 1.5px 1px -1px rgba(255,255,255,.55),inset -1px -1px 1px -.5px rgba(255,255,255,.18)',
    borderRadius: radius, ...StyleSheet.flatten(style),
  } as CSSProperties}>
    {map && <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
      <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="40" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>}
    {children}
  </div>;
}

function displacementMap(w: number, h: number, r: number) {
  const scale = Math.min(1, 320 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(8, Math.round(w * scale));
  canvas.height = Math.max(8, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(canvas.width, canvas.height);
  for (let j = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++) {
    const x = (i + .5) / scale - w / 2, y = (j + .5) / scale - h / 2;
    const qx = Math.abs(x) - (w / 2 - r), qy = Math.abs(y) - (h / 2 - r);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), outside = Math.hypot(ox, oy);
    const distance = -(outside + Math.min(Math.max(qx, qy), 0) - r);
    const nx = outside > 0 ? ox / outside * Math.sign(x) : qx > qy ? Math.sign(x) : 0;
    const ny = outside > 0 ? oy / outside * Math.sign(y) : qx > qy ? 0 : Math.sign(y);
    const t = distance >= 0 && distance < 22 ? 1 - distance / 22 : 0;
    const m = t * t * (3 - 2 * t), k = (j * canvas.width + i) * 4;
    img.data[k] = 128 - nx * m * 127; img.data[k + 1] = 128 - ny * m * 127;
    img.data[k + 2] = 128; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}
