import { useCallback, useEffect, useRef } from 'react';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

export function useFeedbackTone() {
  const current = useRef<{ player: AudioPlayer; keepSession: boolean; removeListener(): void } | null>(null);
  const version = useRef(0);
  const release = useCallback(() => {
    version.current++;
    const tone = current.current;
    current.current = null;
    if (!tone) return;
    tone.removeListener();
    tone.player.pause();
    tone.player.remove();
  }, []);
  useEffect(() => release, [release]);

  function stop() {
    version.current++;
    if (current.current?.keepSession) current.current.player.pause();
    else release();
  }

  return {
    prepare() {},
    async play(keepSession: boolean, onPlay: () => void) {
      if (current.current?.keepSession !== keepSession) release();
      if (!current.current) {
        const player = createAudioPlayer(require('../../assets/command-beep.wav'), { keepAudioSessionActive: keepSession });
        const listener = player.addListener('playbackStatusUpdate', status => {
          if (status.didJustFinish && !keepSession && current.current?.player === player) release();
        });
        current.current = { player, keepSession, removeListener: () => listener.remove() };
      }
      const { player } = current.current;
      const playback = ++version.current;
      await player.seekTo(0).catch(() => {});
      if (playback === version.current) {
        onPlay();
        player.play();
      }
    },
    stop,
    release,
  };
}
