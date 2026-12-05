import { defaultCloudVoiceId, isCloudVoiceId } from './cloudVoices';
import { createVoiceHandler } from './handler.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const handler = createVoiceHandler({ env: process.env, defaultCloudVoiceId, isCloudVoiceId });
export { handler as GET, handler as POST, handler as OPTIONS };
