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
  icons: { icon: '/icon.png', apple: '/icon.png' },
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
