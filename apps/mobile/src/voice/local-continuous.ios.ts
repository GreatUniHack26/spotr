import type { Transcript } from '@spotr/domain';
import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import type { LocalContinuousOptions } from './local-continuous.ts';
import { allowRecordingHaptics } from './recordingHaptics';
import { normalizeLocalConfidence, type Capture, type SpeechRecognizer } from './recognizer';
import { afterWakePhrase, defaultWakePhrase, normalizeWakePhrase } from './wake';

const stopTimeoutMs = 2500;
/** Silence that ends a command already complete as heard ("hey spotr bench 80 for 8"). */
const completeSilenceMs = 400;
// 'aborted' isn't here: Spotr only aborts after closing the session, so an abort it didn't ask
// for comes from iOS taking the mic (Siri finishing, a call) and listening should resume.
const permanentErrors = new Set(['bad-grammar', 'language-not-supported', 'not-allowed', 'service-not-allowed']);
/** Restarts after errors keep a workout listening through Siri, calls and route changes. */
const maxRetries = 20;
const maxBackoffMs = 3000;

export function createLocalContinuousRecognizer({
  wakePhrase = defaultWakePhrase, keyterms, silenceMs = 900, signal, isFeedbackPlaying, conversation, onCommand,
}: LocalContinuousOptions): SpeechRecognizer {
  const phrase = normalizeWakePhrase(wakePhrase);
  let inUse = false;
  return {
    async start({ onTranscript, onEnd }) {
      if (inUse || signal?.aborted || !requireOptionalNativeModule('ExpoSpeechRecognition')) return null;
      inUse = true;
      try {
        const { ExpoSpeechRecognitionModule: native } = await import('expo-speech-recognition');
        if (!native.supportsOnDeviceRecognition() || !native.isRecognitionAvailable() ||
          !(await native.getMicrophonePermissionsAsync()).granted || signal?.aborted ||
          await native.getStateAsync() !== 'inactive' || signal?.aborted) {
          inUse = false;
          return null;
        }
        return startSession(native);
      } catch (error) {
        inUse = false;
        throw error;
      }

      function startSession(native: typeof ExpoSpeechRecognitionModule) {
        let closed = false;
        let running = false;
        let settling = false;
        let failed = false;
        let terminal = false;
        let armedUntil = 0;
        let retries = 0;
        let lastPartial = '';
        let feedbackUtterance = false;
        let lastFinal: { text: string; start: number } | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let startupTimer: ReturnType<typeof setTimeout> | undefined;
        let acknowledgeStop: (() => void) | undefined;
        let stopping: ReturnType<Capture['stop']> | undefined;
        let ready = false;
        let resolveStartup: (capture: Capture | null) => void = () => {};
        const startup = new Promise<Capture | null>(resolve => { resolveStartup = resolve; });

        function begin() {
          const ducking = ready && native.getAudioSessionCategoryAndOptionsIOS().categoryOptions.includes('duckOthers');
          running = true;
          settling = failed = false;
          lastPartial = '';
          feedbackUtterance = false;
          lastFinal = undefined;
          native.start({
            lang: 'en-US', continuous: true, interimResults: true, maxAlternatives: 1,
            requiresOnDeviceRecognition: true, contextualStrings: keyterms ?? [phrase],
            // No voice processing and no voiceChat mode: both make iOS duck other apps' audio for
            // as long as the mic is open, and music should only dip while Spotr talks. Echo
            // cancellation isn't needed because speech is ignored while Spotr talks (no barge-in).
            iosVoiceProcessingEnabled: false,
            recordingOptions: { persist: false },
            iosCategory: {
              category: 'playAndRecord',
              mode: 'default',
              // allowBluetooth (HFP) lets the AirPods mic be the input, so the phone can stay in a pocket.
              categoryOptions: ['defaultToSpeaker', 'allowBluetooth', ducking ? 'duckOthers' : 'mixWithOthers'],
            },
          });
        }

        /** Starts recognition again; if iOS still holds the mic, tries again with backoff. */
        function restart(delay: number) {
          timer = setTimeout(() => {
            if (closed) return;
            try { begin(); } catch {
              running = false;
              if (retries >= maxRetries) { terminate(); return; }
              restart(Math.min(250 * 2 ** retries++, maxBackoffMs));
            }
          }, delay);
        }

        function stop() {
          return stopping ??= (async () => {
            closed = true;
            clearTimeout(timer);
            clearTimeout(startupTimer);
            signal?.removeEventListener('abort', cancel);
            try {
              if (running) {
                await new Promise<void>(resolve => {
                  timer = setTimeout(resolve, stopTimeoutMs);
                  acknowledgeStop = resolve;
                  native.abort();
                });
              }
              return { transcript: null, uri: null };
            } finally {
              clearTimeout(timer);
              listeners.forEach(listener => listener.remove());
              inUse = false;
              resolveStartup(null);
            }
          })();
        }

        function terminate() {
          if (closed) return;
          void stop().then(() => { if (ready) onEnd?.(); }, () => { if (ready) onEnd?.(); });
        }

        function cancel() {
          void stop().catch(() => {});
        }

        const listeners = [
          native.addListener('start', () => {
            if (closed) return;
            allowRecordingHaptics();
            retries = 0;
            if (ready) return;
            clearTimeout(startupTimer);
            ready = true;
            resolveStartup({ stop });
          }),
          native.addListener('result', ({ isFinal, results }) => {
            const result = results[0];
            const text = result?.transcript.trim();
            if (!running || closed || failed || !text) return;
            const suppress = conversation ? !conversation.acceptSpeech(text, isFinal) : isFeedbackPlaying?.() || feedbackUtterance;
            if (suppress) {
              armedUntil = 0;
              feedbackUtterance = !isFinal;
            }
            if (!isFinal) {
              if (settling || text === lastPartial) return;
              lastPartial = text;
              clearTimeout(timer);
              const complete = !suppress && conversation?.isComplete?.(text);
              timer = setTimeout(() => {
                settling = true;
                timer = setTimeout(terminate, stopTimeoutMs);
                native.stop();
              }, complete ? Math.min(completeSilenceMs, silenceMs) : silenceMs);
              return;
            }
            if (suppress) {
              if (!settling) clearTimeout(timer);
              return;
            }
            const start = result.segments[0]?.startTimeMillis;
            if (lastFinal && lastFinal.text === text && lastFinal.start === start) return;
            if (!settling) clearTimeout(timer);
            lastPartial = '';
            lastFinal = start === undefined ? undefined : { text, start };
            retries = 0;
            const transcript: Transcript = {
              text, recognition: 'on_device', words: result.segments.map(word => ({
                text: word.segment, confidence: normalizeLocalConfidence(word.confidence),
              })),
            };
            if (conversation) {
              const command = conversation.command(transcript);
              if (command) { onTranscript(command.text); onCommand(command); }
              return;
            }
            const activated = afterWakePhrase(transcript, phrase);
            const now = Date.now();
            if (activated && !activated.text.trim()) {
              armedUntil = now + 5000;
              return;
            }
            const command = activated ?? (armedUntil > now ? transcript : null);
            armedUntil = 0;
            if (command) {
              onTranscript(command.text);
              onCommand(command);
            }
          }),
          native.addListener('error', ({ error }) => {
            if (!running || closed || error === 'no-speech' || error === 'speech-timeout') return;
            failed = true;
            armedUntil = 0;
            terminal = permanentErrors.has(error);
          }),
          native.addListener('end', () => {
            if (!running) return;
            running = false;
            clearTimeout(timer);
            if (closed) { acknowledgeStop?.(); return; }
            if (terminal || (failed && retries >= maxRetries)) { terminate(); return; }
            restart(failed ? Math.min(250 * 2 ** retries++, maxBackoffMs) : 0);
          }),
        ];

        signal?.addEventListener('abort', cancel, { once: true });
        startupTimer = setTimeout(terminate, 5000);
        try { begin(); } catch (error) { cancel(); throw error; }
        return startup;
      }
    },
  };
}
