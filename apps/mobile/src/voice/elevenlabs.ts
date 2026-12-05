import type { CloudVoiceId, Transcript } from '@spotr/domain';
import { fetch as expoFetch } from 'expo/fetch';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { getActivationDeviceId } from '../ui/storage';
import { elevenLabsTranscript } from './confidence';
import type { ProxyStatus } from './presentation';

export type CloudSettings = { endpoint: string };
const streams = new Map<string, ReadableStreamDefaultReader<Uint8Array>>();

/** Clips of Spotr's fixed phrases, kept on disk so they play with no network round trip. */
const phraseFiles = new Set<string>();
const phraseFetches = new Map<string, Promise<string>>();
const phraseFile = (text: string, voiceId?: CloudVoiceId | null) => new File(Paths.cache,
  `spotr-phrase-${voiceId ?? 'default'}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.mp3`);

/**
 * Like synthesize, but a fixed phrase ("How many reps?") is fetched once per voice and then
 * played from disk. Other text is synthesized as usual.
 */
export function synthesizePhrase(settings: CloudSettings, text: string, phrases: ReadonlySet<string>,
  voiceId?: CloudVoiceId | null, signal?: AbortSignal) {
  if (Platform.OS === 'web' || !phrases.has(text)) return synthesize(settings, text, voiceId, signal);
  const file = phraseFile(text, voiceId);
  if (file.exists && file.size) { phraseFiles.add(file.uri); return Promise.resolve(file.uri); }
  let fetching = phraseFetches.get(file.uri);
  if (!fetching) {
    fetching = (async () => {
      const response = await request(settings, 'speak', JSON.stringify({ text, voiceId }), 'application/json');
      if (!response.ok) throw new Error('ElevenLabs speech failed.');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (file.exists) file.delete();
      await file.write(bytes);
      phraseFiles.add(file.uri);
      return file.uri;
    })().finally(() => phraseFetches.delete(file.uri));
    phraseFetches.set(file.uri, fetching);
  }
  return fetching;
}

/** Fetches any fixed phrases not yet on disk, so the first question is instant too. */
export async function warmPhrases(settings: CloudSettings, phrases: ReadonlySet<string>, voiceId?: CloudVoiceId | null) {
  if (Platform.OS === 'web') return;
  for (const text of phrases) {
    try { await synthesizePhrase(settings, text, phrases, voiceId); } catch { return; }
  }
}

export function deleteAudio(uri: string) {
  if (phraseFiles.has(uri)) return;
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

function voiceUrl(endpoint: string, route: string, keyterms: readonly string[] = []) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('The voice service needs an HTTPS URL.');
  }
  url.pathname = `/api/voice/${route}`;
  url.search = '';
  for (const term of keyterms) url.searchParams.append('keyterms', term);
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

async function request(settings: CloudSettings, route: string, body?: BodyInit, contentType = 'application/json',
  signal = AbortSignal.timeout(15_000), keyterms?: readonly string[]) {
  const device = await getActivationDeviceId();
  return send(voiceUrl(settings.endpoint, route, keyterms), {
    method: 'POST', body, signal,
    headers: { 'X-Spotr-Device-Id': device, 'Content-Type': contentType },
  });
}

/** Claude reads a spoken sentence against the workout state (POST /api/voice/understand). */
export async function understandCommand(settings: CloudSettings, text: string, context: unknown, signal?: AbortSignal) {
  const response = await request(settings, 'understand', JSON.stringify({ text, context }), 'application/json',
    signal ?? AbortSignal.timeout(12_000));
  if (!response.ok) throw new Error(response.status === 503 ? 'Command reading is not set up.' : 'Could not read that command.');
  return await response.json() as import('./understand').Understood;
}

export async function realtimeTicket(settings: CloudSettings): Promise<{ token: string; zeroRetention: boolean }> {
  const response = await request(settings, 'realtime-token');
  if (response.status === 429) throw new Error('The cloud voice service has reached its daily request limit.');
  if (!response.ok) throw new Error('ElevenLabs could not start realtime transcription.');
  const { token, zeroRetention } = await response.json();
  if (typeof token !== 'string' || !token) throw new Error('The voice service returned an invalid session.');
  return { token, zeroRetention: zeroRetention !== false };
}

export async function transcribeAudio(settings: CloudSettings, uri: string, keyterms?: readonly string[]): Promise<Transcript> {
  const audio = Platform.OS === 'web' ? await (await fetch(uri)).blob() : new File(uri);
  const contentType = audio.type || (uri.endsWith('.wav') ? 'audio/wav' : 'audio/mp4');
  const response = await request(settings, 'transcribe', audio, contentType, undefined, keyterms);
  if (response.status === 503) throw new Error('ElevenLabs voice service is not configured yet.');
  if (response.status === 429) throw new Error('The cloud voice service has reached its daily request limit. Try again later or type a command.');
  if (!response.ok) throw new Error('ElevenLabs transcription failed. Check the voice service settings and try again.');
  const payload: { text: string; words?: { text: string; type: string; logprob?: number }[] } = await response.json();
  return elevenLabsTranscript(payload.text, payload.words);
}

export async function synthesize(settings: CloudSettings, text: string, voiceId?: CloudVoiceId | null, signal?: AbortSignal) {
  const response = await request(settings, 'speak', JSON.stringify({ text, voiceId }), 'application/json', signal);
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
