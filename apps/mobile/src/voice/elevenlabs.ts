import type { Transcript } from '@spotr/domain';
import { fetch as expoFetch } from 'expo/fetch';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { normalizeConfidence } from './recognizer';

export type CloudSettings = { endpoint: string; token: string };

export function deleteAudio(uri: string) {
  if (Platform.OS === 'web') URL.revokeObjectURL(uri);
  else {
    const file = new File(uri);
    if (file.exists) file.delete();
  }
}

function request(settings: CloudSettings, route: string, body: BodyInit, contentType: string) {
  const url = new URL(settings.endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('The voice service needs an HTTPS URL.');
  }
  url.pathname = `/voice/${route}`;
  url.search = '';
  const send = Platform.OS === 'web' ? fetch : expoFetch;
  return send(url.toString(), {
    method: 'POST', body, signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': contentType },
  });
}

export async function transcribeAudio(settings: CloudSettings, uri: string): Promise<Transcript> {
  const audio = Platform.OS === 'web' ? await (await fetch(uri)).blob() : new File(uri);
  const contentType = audio.type || (uri.endsWith('.wav') ? 'audio/wav' : 'audio/mp4');
  const response = await request(settings, 'transcribe', audio, contentType);
  if (response.status === 503) throw new Error('ElevenLabs voice service is not configured yet.');
  if (!response.ok) throw new Error('ElevenLabs transcription failed. Check the voice service settings and try again.');
  const payload: { text: string; words?: { text: string; type: string; logprob?: number }[] } = await response.json();
  return {
    text: payload.text,
    words: payload.words?.filter(word => word.type === 'word').map(word => ({
      text: word.text, confidence: normalizeConfidence(Math.exp(word.logprob ?? NaN)),
    })),
  };
}

export async function synthesize(settings: CloudSettings, text: string) {
  const response = await request(settings, 'speak', JSON.stringify({ text }), 'application/json');
  if (!response.ok) throw new Error('ElevenLabs speech failed.');
  if (Platform.OS === 'web') return URL.createObjectURL(await response.blob());
  const file = new File(Paths.cache, `spotr-voice-${Date.now()}.mp3`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await file.write(bytes);
  return file.uri;
}
