import { useRef } from 'react';
import { useAudioPlayer } from 'expo-audio';

export function useFeedbackTone() {
  const player = useAudioPlayer(require('../../assets/command-beep.wav'), { keepAudioSessionActive: true });
  const version = useRef(0);
  return {
    prepare() {},
    async play() {
      const current = ++version.current;
      await player.seekTo(0).catch(() => {});
      if (current === version.current) player.play();
    },
    stop() {
      version.current++;
      player.pause();
    },
  };
}
