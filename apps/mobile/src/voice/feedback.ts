import type { AudioStatus } from 'expo-audio';

type Playback = { stop(): void | Promise<void> };

export function watchClipStatus(finish: () => void) {
  let played = false;
  return (status: Pick<AudioStatus, 'playing' | 'didJustFinish' | 'error' | 'timeControlStatus' | 'isBuffering'>) => {
    played ||= status.playing;
    if (status.didJustFinish || status.error ||
      (played && !status.playing && !status.isBuffering && status.timeControlStatus === 'paused')) finish();
  };
}

export function createVoiceFeedback({
  duck, playClip, playSpeech, removeClip,
}: {
  duck(kind: 'clip' | 'speech'): Promise<() => void | Promise<void>>;
  playClip(uri: string, finish: () => void): Playback;
  playSpeech(text: string, finish: () => void): Playback;
  removeClip(uri: string): void;
}) {
  let version = 0;
  let pending = Promise.resolve();
  let release: (() => Promise<void>) | undefined;

  function queue(action: () => Promise<void>) {
    pending = pending.then(action).catch(() => {});
    return pending;
  }

  async function finish() {
    const cleanup = release;
    try { await cleanup?.(); } finally { release = undefined; }
  }

  function stop() {
    version++;
    return queue(finish);
  }

  async function speak(text: string, synthesize?: () => Promise<string>) {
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
        const cleanup = async () => {
          try { await playback?.stop(); } finally {
            try { if (clip) removeClip(clip); } finally { await restore?.(); }
          }
        };
        release = cleanup;
        const done = () => { void queue(async () => { if (release === cleanup) await finish(); }); };
        try {
          try { restore = await duck(kind); } catch { /* Feedback can still play without ducking. */ }
          if (request !== version) { await finish(); return; }
          playback = clip ? playClip(clip, done) : playSpeech(text, done);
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

  return { speak, stop, isPlaying: () => release !== undefined };
}
