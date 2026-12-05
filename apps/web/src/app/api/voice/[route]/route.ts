import { voiceHandler } from '@/server/voice';

// The ElevenLabs proxy for the Spotr app. See src/server/voice.ts.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export { voiceHandler as GET, voiceHandler as POST, voiceHandler as OPTIONS };
