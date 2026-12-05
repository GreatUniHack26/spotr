import type { Transcript } from '@spotr/domain';
import { realtimeTicket, type CloudSettings } from './elevenlabs';
import { microphone } from './mic';
import { pcm16, sampleRate, silenceDetector } from './pcm';
import { normalizeConfidence } from './recognizer';
import { RealtimeSessionExpiredError } from './session';

export const defaultSilenceMs = 900;
const configuredSilenceMs = Number(process.env.EXPO_PUBLIC_VOICE_SILENCE_MS);
export const voiceSilenceMs = Number.isFinite(configuredSilenceMs) && configuredSilenceMs >= 500 && configuredSilenceMs <= 3000
  ? configuredSilenceMs : defaultSilenceMs;
export type RealtimeSession = { stop(cancel?: boolean): Promise<void> };
type Callbacks = {
  continuous: boolean;
  silenceMs?: number;
  keyterms: readonly string[];
  signal?: AbortSignal;
  isFeedbackPlaying?(): boolean;
  onLevel?(level: number): void;
  onPartial(text: string): void;
  onFinal(transcript: Transcript): void;
  onEnd(error?: Error): void;
};

export async function startRealtime(settings: CloudSettings, callbacks: Callbacks): Promise<RealtimeSession> {
  const { continuous, onPartial, onFinal, onEnd } = callbacks;
  const silenceMs = callbacks.silenceMs ?? voiceSilenceMs;
  const vad = silenceDetector(silenceMs);
  const buffer: Float32Array[] = [];
  let socket: WebSocket | undefined;
  let stopMic: (() => void | Promise<void>) | undefined;
  let micCleanup = Promise.resolve();
  let ready = false;
  let running = false;
  let finished = false;
  let committing = false;
  let commitTimeout: ReturnType<typeof setTimeout> | undefined;
  let finalTimeout: ReturnType<typeof setTimeout> | undefined;
  let fallbackText: string | undefined;
  let lastFinal = '';
  let startupError: Error | undefined;

  function stopMicrophone() {
    const stop = stopMic;
    stopMic = undefined;
    if (stop) {
      try { micCleanup = Promise.resolve(stop()); }
      catch (error) { micCleanup = Promise.reject(error); }
    }
    return micCleanup;
  }

  function end(error?: Error) {
    if (finished) return;
    finished = true;
    callbacks.signal?.removeEventListener('abort', cancel);
    clearTimeout(commitTimeout);
    clearTimeout(finalTimeout);
    const stopped = stopMicrophone();
    buffer.length = 0;
    socket?.close();
    if (running) void stopped.then(() => onEnd(error), failure => onEnd(failure instanceof Error ? failure : new Error('Microphone cleanup failed.')));
    else { startupError = error; void stopped.catch(() => {}); }
  }
  function cancel() { end(new Error('Voice session closed.')); }
  function deliver(transcript: Transcript) {
    clearTimeout(finalTimeout);
    clearTimeout(commitTimeout);
    fallbackText = undefined;
    committing = false;
    vad.reset();
    if (transcript.text.trim()) onFinal(transcript);
    if (!continuous) end();
  }
  function send(samples: Float32Array, commit = false) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 150_000) return end(new Error('Audio streaming is too slow. Check your connection.'));
    socket.send(JSON.stringify({
      message_type: 'input_audio_chunk', audio_base_64: pcm16(samples), commit, sample_rate: sampleRate,
    }));
  }
  function requestCommit() {
    if (committing || finished) return;
    committing = true;
    send(new Float32Array(1600), true);
    commitTimeout = setTimeout(() => {
      committing = false;
      if (!continuous) end();
    }, 2200);
  }
  function push(samples: Float32Array) {
    if (finished) return;
    if (samples.length && callbacks.onLevel) {
      const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
      callbacks.onLevel(Math.min(1, rms * 7));
    }
    if (!ready || !running) {
      if (buffer.length >= 30) buffer.shift();
      buffer.push(samples.slice());
      return;
    }
    send(samples);
    if (vad.push(samples)) requestCommit();
  }
  function receive(data: unknown) {
    if (finished || typeof data !== 'string') return;
    const payload = JSON.parse(data) as {
      message_type?: string; text?: string; words?: { type: string; text: string; logprob?: number }[];
    };
    const text = payload.text ?? '';
    if (payload.message_type === 'partial_transcript') {
      lastFinal = '';
      onPartial(text);
    } else if (payload.message_type === 'committed_transcript' && text) {
      fallbackText = text;
      clearTimeout(finalTimeout);
      finalTimeout = setTimeout(() => {
        if (!fallbackText) return;
        lastFinal = fallbackText;
        deliver({ text: fallbackText });
      }, 300);
    } else if (payload.message_type === 'committed_transcript_with_timestamps' && text && text !== lastFinal) {
      deliver({
        text,
        words: payload.words?.filter(word => word.type === 'word').map(word => ({
          text: word.text, confidence: normalizeConfidence(Math.exp(word.logprob ?? NaN)),
        })),
      });
    } else if (payload.message_type === 'session_time_limit_exceeded') {
      end(new RealtimeSessionExpiredError('The listening session expired. Tap Start listening to reconnect.'));
    } else if (payload.message_type?.endsWith('error') && payload.message_type !== 'insufficient_audio_activity') {
      end(new Error('ElevenLabs ended the realtime transcription session.'));
    }
  }
  callbacks.signal?.addEventListener('abort', cancel, { once: true });
  try {
    if (callbacks.signal?.aborted) throw new Error('Voice session closed.');
    let silence = new Float32Array(0);
    stopMic = await microphone.start(samples => {
      if (callbacks.isFeedbackPlaying?.()) {
        if (silence.length !== samples.length) silence = new Float32Array(samples.length);
        push(silence);
      } else push(samples);
    }, end);
    if (finished) throw startupError ?? new Error('The microphone stopped.');
    const ticket = await realtimeTicket(settings);
    if (finished) throw startupError ?? new Error('The microphone stopped.');
    const query = new URLSearchParams({
      token: ticket.token, model_id: 'scribe_v2_realtime', language_code: 'eng',
      audio_format: 'pcm_16000', commit_strategy: 'vad', include_timestamps: 'true',
      vad_silence_threshold_secs: String(Math.max(0.3, Math.min(3, silenceMs / 1000 - 0.2))),
      enable_logging: String(!ticket.zeroRetention),
    });
    for (const term of callbacks.keyterms) query.append('keyterms', term);
    socket = new WebSocket('wss://api.elevenlabs.io/v1/speech-to-text/realtime?' + query.toString());
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('ElevenLabs realtime connection timed out.')), 6000);
      const unavailable = () => {
        clearTimeout(timeout);
        if (running) end(new Error('ElevenLabs realtime connection closed.'));
        else reject(new Error('ElevenLabs realtime connection could not start.'));
      };
      socket!.onerror = socket!.onclose = unavailable;
      socket!.onmessage = event => {
        try {
          if (!ready && JSON.parse(event.data).message_type === 'session_started') {
            ready = true;
            clearTimeout(timeout);
            resolve();
          } else receive(event.data);
        } catch {
          unavailable();
        }
      };
    });
    if (finished) throw startupError ?? new Error('The microphone stopped.');
    running = true;
    for (const samples of buffer.splice(0)) push(samples);
    return {
      async stop(cancel) {
        if (continuous || cancel) end();
        else {
          void stopMicrophone().catch(error => end(error instanceof Error ? error : new Error('Microphone cleanup failed.')));
          requestCommit();
        }
        await micCleanup.catch(() => {});
      },
    };
  } catch (error) {
    await stopMicrophone().catch(() => {});
    end();
    throw error;
  }
}
