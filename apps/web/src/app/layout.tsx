import type { Metadata, Viewport } from 'next';
import './globals.css';

// Absolute base for link previews. On Vercel, falls back to the project's production domain.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3100');

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'Spotr — Say the set. It’s logged.',
  description:
    'Hands-free workout logging through your earbuds. Call out your sets and Spotr logs them, even with your phone locked. Join early access.',
  openGraph: {
    title: 'Spotr — Say the set. It’s logged.',
    description: 'Hands-free workout logging through your earbuds. Join early access.',
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  colorScheme: 'dark',
};

/**
 * Marks touch devices before first paint with a `touch` class on <html>. Phones and tablets
 * get the still bubble and no background blur. maxTouchPoints is checked as well as the
 * media query because Safari can report a fine pointer (e.g. "Request Desktop Website").
 */
const TOUCH_SCRIPT = `try{if(navigator.maxTouchPoints>0||matchMedia('(pointer: coarse)').matches)document.documentElement.classList.add('touch')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TOUCH_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
