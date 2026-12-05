import type { LocalContinuousOptions } from './local-continuous.ts';
import { hasLocalRecognition, localSpeechConstructor, localSpeechTranscript } from './local.web.ts';
import type { Capture, SpeechRecognizer } from './recognizer.ts';
import { afterWakePhrase, defaultWakePhrase } from './wake.ts';

export function createLocalContinuousRecognizer({
  wakePhrase = defaultWakePhrase, signal, isFeedbackPlaying, conversation, onCommand,
}: LocalContinuousOptions): SpeechRecognizer {
  return {
    async start({ onTranscript, onEnd }) {
      const Recognition = localSpeechConstructor();
      if (!Recognition || !await hasLocalRecognition() || signal?.aborted) return null;
      const recognition = new Recognition();
      if (!('processLocally' in recognition)) return null;
      recognition.lang = 'en-US';
      recognition.processLocally = true;
      recognition.continuous = true;
      recognition.interimResults = !!conversation;
      let active = false;
      let closed = false;
      let ready = false;
      let retries = 0;
      let failed = false;
      let finalized = false;
      let armedUntil = 0;
      let restart: ReturnType<typeof setTimeout> | undefined;
      let stopWait: (() => void) | undefined;
      let stopping: ReturnType<Capture['stop']> | undefined;
      let resolveStartup: (capture: Capture | null) => void = () => {};
      const startup = new Promise<Capture | null>(resolve => { resolveStartup = resolve; });
      const startupTimeout = setTimeout(cancel, 5000);

      function stop() {
        return stopping ??= (async () => {
          closed = true;
          clearTimeout(startupTimeout);
          clearTimeout(restart);
          signal?.removeEventListener('abort', cancel);
          try {
            if (active) {
              let timeout: ReturnType<typeof setTimeout> | undefined;
              try {
                await new Promise<void>(resolve => {
                  stopWait = resolve;
                  timeout = setTimeout(resolve, 2000);
                  recognition.abort();
                });
              } finally {
                clearTimeout(timeout);
              }
            }
          } finally {
            recognition.onstart = recognition.onresult = recognition.onend = recognition.onerror = null;
            resolveStartup(null);
          }
          return { transcript: null, uri: null };
        })();
      }

      function cancel() {
        void stop().catch(() => {});
      }

      function terminate() {
        if (closed) return;
        void stop().then(() => { if (ready) onEnd?.(); }, () => { if (ready) onEnd?.(); });
      }

      function begin() {
        if (closed) return;
        failed = false;
        finalized = false;
        try {
          recognition.start();
          active = true;
        } catch {
          terminate();
        }
      }

      recognition.onstart = () => {
        if (closed) return;
        clearTimeout(startupTimeout);
        ready = true;
        resolveStartup({ stop });
      };
      recognition.onresult = ({ results, resultIndex }) => {
        if (closed) return;
        if (!conversation && isFeedbackPlaying?.()) { armedUntil = 0; return; }
        for (let i = resultIndex; i < results.length; i++) {
          const result = results[i];
          if (conversation && !conversation.acceptSpeech(result[0]?.transcript ?? '', result.isFinal)) continue;
          if (!result.isFinal) continue;
          const transcript = localSpeechTranscript(result);
          if (!transcript.text) continue;
          retries = 0;
          finalized = true;
          if (conversation) {
            const command = conversation.command(transcript);
            if (command) { onTranscript(command.text); onCommand(command); }
            continue;
          }
          const now = Date.now();
          const activated = afterWakePhrase(transcript, wakePhrase);
          if (activated && !activated.text.trim()) {
            armedUntil = now + 5000;
            continue;
          }
          const command = activated ?? (armedUntil > now ? transcript : null);
          armedUntil = 0;
          if (command) {
            onTranscript(command.text);
            onCommand(command);
          }
        }
      };
      recognition.onerror = ({ error }) => {
        if (closed || error === 'no-speech') return;
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          terminate();
          return;
        }
        failed = true;
        armedUntil = 0;
      };
      recognition.onend = () => {
        active = false;
        if (closed) { stopWait?.(); return; }
        if (failed && retries >= 3) { terminate(); return; }
        const delay = failed ? 250 * 2 ** retries++ : conversation && finalized ? 0 : 250;
        restart = setTimeout(begin, delay);
      };
      signal?.addEventListener('abort', cancel, { once: true });
      begin();
      return startup;
    },
  };
}
