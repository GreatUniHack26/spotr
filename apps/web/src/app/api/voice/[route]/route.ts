import { voiceHandlerWith } from '@/server/voice';
import { claudeUnderstand } from '@/server/understand';

// The voice proxy for the Spotr app: ElevenLabs speech, and Claude Haiku reading spoken
// commands (/api/voice/understand, only when ANTHROPIC_API_KEY is set). See src/server/voice.ts.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const voiceHandler = voiceHandlerWith(process.env.ANTHROPIC_API_KEY?.trim() ? claudeUnderstand() : null);

export { voiceHandler as GET, voiceHandler as POST, voiceHandler as OPTIONS };
