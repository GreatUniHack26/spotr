import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

// Link preview for Slack, iMessage, X etc. Generated at build time.
export const alt = 'Spotr: say the set, it’s logged. Hands-free workout logging through your earbuds.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const wordmark = `data:image/png;base64,${await readFile(join(process.cwd(), 'public/wordmark.png'), 'base64')}`;

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          // Plain black: the wordmark PNG has a black background of its own.
          background: '#000',
          color: '#f5f5f7',
        }}
      >
        <img src={wordmark} alt="" width={900} height={282} style={{ marginBottom: 36 }} />
        <div style={{ display: 'flex', fontSize: 46, fontWeight: 600, letterSpacing: -1.5 }}>
          Say the set.&nbsp;<span style={{ color: '#b4f22e' }}>It’s logged.</span>
        </div>
        <div style={{ display: 'flex', marginTop: 18, fontSize: 26, color: 'rgba(255,255,255,0.55)' }}>
          Hands-free workout logging through your earbuds · Early access
        </div>
      </div>
    ),
    size,
  );
}
