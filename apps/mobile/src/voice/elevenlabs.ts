import type { Transcript } from '@spotr/domain';
import { fetch as expoFetch } from 'expo/fetch';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { ProxyStatus } from './presentation';
import { normalizeConfidence } from './recognizer';

export type CloudSettings = { endpoint: string; token: string };
const streams = new Map<string, ReadableStreamDefaultReader<Uint8Array>>();

export function deleteAudio(uri: string) {
  if (Platform.OS === 'web') {
    void streams.get(uri)?.cancel().catch(() => {});
    streams.delete(uri);
    URL.revokeObjectURL(uri);
  }
  else {
    const file = new File(uri);
    if (file.exists) file.delete();
  }
}

function voiceUrl(endpoint: string, route: string) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('The voice service needs an HTTPS URL.');
  }
  url.pathname = `/voice/${route}`;
  url.search = '';
  return url.toString();
}

const send = Platform.OS === 'web' ? fetch : expoFetch;

export async function getProxyStatus(endpoint: string): Promise<ProxyStatus> {
  try {
    const response = await send(voiceUrl(endpoint, 'status'), { signal: AbortSignal.timeout(5_000) });
    const { status } = await response.json();
    if (response.ok && status === 'ready') return 'ready';
    if (response.status === 503 && status === 'not-configured') return 'not-configured';
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

function request(settings: CloudSettings, route: string, body?: BodyInit, contentType = 'application/json') {
  return send(voiceUrl(settings.endpoint, route), {
    method: 'POST', body, signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': contentType },
  });
}

export async function realtimeTicket(settings: CloudSettings): Promise<{ token: string; zeroRetention: boolean }> {
  const response = await request(settings, 'realtime-token');
  if (response.status === 401) throw new Error('ElevenLabs did not accept the tester access token.');
  if (response.status === 429) throw new Error('ElevenLabs has reached the tester request limit.');
  if (!response.ok) throw new Error('ElevenLabs could not start realtime transcription.');
  const { token, zeroRetention } = await response.json();
  if (typeof token !== 'string' || !token) throw new Error('The voice service returned an invalid session.');
  return { token, zeroRetention: zeroRetention !== false };
}

export async function transcribeAudio(settings: CloudSettings, uri: string): Promise<Transcript> {
  const audio = Platform.OS === 'web' ? await (await fetch(uri)).blob() : new File(uri);
  const contentType = audio.type || (uri.endsWith('.wav') ? 'audio/wav' : 'audio/mp4');
  const response = await request(settings, 'transcribe', audio, contentType);
  if (response.status === 503) throw new Error('ElevenLabs voice service is not configured yet.');
  if (response.status === 401) throw new Error('ElevenLabs did not accept the tester access token.');
  if (response.status === 429) throw new Error('ElevenLabs has reached the tester request limit. Try again later or type a command.');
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
  if (Platform.OS === 'web') {
    const mime = 'audio/mpeg';
    if (response.body && typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(mime)) {
      const source = new MediaSource();
      const uri = URL.createObjectURL(source);
      const reader = response.body.getReader();
      streams.set(uri, reader);
      source.addEventListener('sourceopen', () => {
        void (async () => {
          const buffer = source.addSourceBuffer(mime);
          while (streams.has(uri)) {
            const { done, value } = await reader.read();
            if (done || !streams.has(uri)) break;
            await new Promise<void>((resolve, reject) => {
              buffer.addEventListener('updateend', () => resolve(), { once: true });
              try { buffer.appendBuffer(new Uint8Array(value)); } catch (error) { reject(error); }
            });
          }
          if (source.readyState === 'open') source.endOfStream();
        })().catch(() => {
          if (source.readyState === 'open') source.endOfStream('decode');
        }).finally(() => streams.delete(uri));
      }, { once: true });
      return uri;
    }
    return URL.createObjectURL(await response.blob());
  }
  const file = new File(Paths.cache, `spotr-voice-${Date.now()}.mp3`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await file.write(bytes);
  return file.uri;
}
