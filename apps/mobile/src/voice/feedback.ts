import type { AudioStatus } from 'expo-audio';

type Playback = { stop(): void | Promise<void> };

export function watchClipStatus(finish: () => void, playbackChanged: (playing: boolean) => void) {
  let played = false;
  return (status: Pick<AudioStatus, 'playing' | 'didJustFinish' | 'error' | 'timeControlStatus' | 'isBuffering'>) => {
    if (status.didJustFinish || status.error) finish();
    else if (status.playing) {
      played = true;
      playbackChanged(true);
    } else if (played && !status.isBuffering && status.timeControlStatus === 'paused') playbackChanged(false);
  };
}

export function createVoiceFeedback({
  duck, playClip, playSpeech, removeClip,
}: {
  duck(kind: 'clip' | 'speech'): Promise<() => void | Promise<void>>;
  playClip(uri: string, finish: () => void, playbackChanged: (playing: boolean) => void): Playback;
  playSpeech(text: string, finish: () => void, options: FeedbackSpeechOptions): Playback;
  removeClip(uri: string): void;
}) {
  let version = 0;
  let pending = Promise.resolve();
  let release: (() => Promise<void>) | undefined;
  let audible = false;
  let playbackFinished = false;
  let lastPrompt: { text: string; endedAt: number | null } | undefined;

  function queue(action: () => Promise<void>) {
    pending = pending.then(action).catch(() => {});
    return pending;
  }

  async function finish() {
    const cleanup = release;
    try { await cleanup?.(); } finally { release = undefined; audible = false; }
  }

  function stop() {
    version++;
    return queue(finish);
  }

  async function speak(text: string, synthesize?: () => Promise<string>, options: FeedbackSpeechOptions = {}) {
    void stop();
    const request = version;
    let uri: string | undefined;
    try { uri = await synthesize?.(); } catch { /* Fall back to system speech. */ }
    await queue(async () => {
      if (request !== version) {
        if (uri) removeClip(uri);
        return;
      }
      async function start(kind: 'clip' | 'speech', clip?: string) {
        let restore: (() => void | Promise<void>) | undefined;
        let playback: Playback | undefined;
        async function setAudible(playing: boolean) {
          if (audible === playing) return;
          audible = playing;
          if (playing) {
            try { restore = await duck(kind); } catch { /* Feedback can still play without ducking. */ }
          } else {
            if (lastPrompt?.endedAt === null) lastPrompt.endedAt = Date.now();
            const unduck = restore;
            restore = undefined;
            await unduck?.();
          }
        }
        const cleanup = async () => {
          try { await playback?.stop(); } finally {
            try { if (clip) removeClip(clip); } finally { await setAudible(false); }
          }
        };
        release = cleanup;
        playbackFinished = false;
        const done = () => {
          if (release !== cleanup || playbackFinished) return;
          playbackFinished = true;
          if (lastPrompt?.endedAt === null) lastPrompt.endedAt = Date.now();
          void queue(async () => { if (release === cleanup) await finish(); });
        };
        const playbackChanged = (playing: boolean) => {
          void queue(async () => {
            if (release !== cleanup) return;
            if (playing && !playbackFinished) lastPrompt = { text, endedAt: null };
            await setAudible(playing);
          });
        };
        try {
          await setAudible(true);
          if (request !== version) { await finish(); return; }
          lastPrompt = { text, endedAt: null };
          playback = clip ? playClip(clip, done, playbackChanged) : playSpeech(text, done, options);
        } catch (error) {
          await finish();
          throw error;
        }
      }
      if (uri) {
        try { await start('clip', uri); return; } catch { /* Fall back to system speech. */ }
      }
      if (request === version) await start('speech');
    });
  }

  return {
    speak, stop, isPlaying: () => audible && !playbackFinished,
    echoPrompt(now = Date.now()) {
      // Recognition finalises up to a few seconds after the audio, so the echo check lasts 4 s.
      if (lastPrompt && (lastPrompt.endedAt === null || now - lastPrompt.endedAt < 4000)) return lastPrompt.text;
    },
  };
}

export const voiceFeedback = {
  beep: { kind: 'tone' },
  check_me: { kind: 'tone' },
  confirmed: { kind: 'tone' },
  confirm: (command: string) => ({ kind: 'speech', text: `Confirm: ${command}?` } as const),
  confirmationReply: { kind: 'speech', text: 'Confirm or discard?' },
  exerciseChoice: { kind: 'speech', text: 'Which exercise?' },
  reask: { kind: 'speech', text: 'Say that again?' },
} as const;

export type VoiceFeedback = Exclude<
  typeof voiceFeedback[keyof typeof voiceFeedback], typeof voiceFeedback.confirm
> | ReturnType<typeof voiceFeedback.confirm>;

export type FeedbackSpeechOptions = { voiceIdentifier?: string | null };

export async function playSavedFeedback(
  save: () => Promise<void>,
  play: (feedback: VoiceFeedback) => void,
  review: 'confirmed' | 'check_me' | 'unreviewed',
) {
  await save();
  play(voiceFeedback[review === 'unreviewed' ? 'beep' : review]);
}

export function createFeedbackEchoGuard() {
  let quietUntil = 0;
  return {
    played(now = Date.now()) { quietUntil = now + 300; },
    blocksRecognition(now = Date.now()) { return now < quietUntil; },
  };
}

export function localWebVoice<T extends { voiceURI: string; lang: string; localService: boolean }>(
  voices: readonly T[], identifier?: string | null,
) {
  return voices.find(voice => voice.localService && voice.voiceURI === identifier) ??
    voices.find(voice => voice.localService && voice.lang.startsWith('en'));
}
