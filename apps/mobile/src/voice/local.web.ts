import type { Transcript } from '@spotr/domain';
import type { SpeechRecognizer } from './recognizer';

type LocalSpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };

type LocalSpeech = {
  lang: string;
  processLocally: boolean;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<LocalSpeechResult> }) => void) | null;
  onstart: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type LocalSpeechConstructor = {
  new (): LocalSpeech;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
};

export function localSpeechConstructor() {
  const web = globalThis as typeof globalThis & { SpeechRecognition?: LocalSpeechConstructor; webkitSpeechRecognition?: LocalSpeechConstructor };
  return web.SpeechRecognition ?? web.webkitSpeechRecognition;
}

export async function hasLocalRecognition() {
  return await localSpeechConstructor()?.available?.({ langs: ['en-US'], processLocally: true }) === 'available';
}

export const localRecognizer: SpeechRecognizer = {
  async start({ onTranscript, onEnd }) {
    const Recognition = localSpeechConstructor();
    if (!Recognition || !await hasLocalRecognition()) return null;
    const recognition = new Recognition();
    if (!('processLocally' in recognition)) return null;
    recognition.lang = 'en-US';
    recognition.processLocally = true;
    recognition.interimResults = true;
    let transcript: Transcript | null = null;
    let done = false;
    let resolveEnd: () => void = () => {};
    const ended = new Promise<void>(resolve => { resolveEnd = resolve; });
    recognition.onresult = event => {
      const text = Array.from(event.results, result => result[0]?.transcript ?? '').join(' ').trim();
      if (text) {
        transcript = { text };
        onTranscript(text);
      }
    };
    recognition.onend = () => { done = true; resolveEnd(); onEnd?.(); };
    recognition.start();
    return {
      async stop() {
        if (!done) recognition.stop();
        let timeout: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([ended, new Promise<void>(resolve => { timeout = setTimeout(resolve, 2000); })]);
        clearTimeout(timeout);
        if (!done) recognition.abort();
        recognition.onresult = recognition.onend = null;
        return { transcript, uri: null };
      },
    };
  },
};
