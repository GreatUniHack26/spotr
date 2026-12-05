import { useEffect, useRef } from 'react';

export function useFeedbackTone() {
  const context = useRef<AudioContext | null>(null);
  const tone = useRef<OscillatorNode | null>(null);
  useEffect(() => () => { void context.current?.close().catch(() => {}); }, []);

  function stop() {
    tone.current?.stop();
    tone.current = null;
  }

  return {
    prepare() {
      if (typeof AudioContext === 'undefined') return;
      context.current ??= new AudioContext();
      if (context.current.state === 'suspended') void context.current.resume().catch(() => {});
    },
    async play(_keepSession: boolean, onPlay: () => void) {
      const audio = context.current;
      if (audio?.state !== 'running') return;
      stop();
      const start = audio.currentTime;
      const end = start + 0.12;
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      oscillator.frequency.value = 740;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(0.12, start + 0.01);
      envelope.gain.exponentialRampToValueAtTime(0.001, end);
      oscillator.connect(envelope).connect(audio.destination);
      oscillator.onended = () => {
        if (tone.current === oscillator) tone.current = null;
        oscillator.disconnect();
        envelope.disconnect();
      };
      tone.current = oscillator;
      onPlay();
      oscillator.start(start);
      oscillator.stop(end);
    },
    stop,
    release: stop,
  };
}
