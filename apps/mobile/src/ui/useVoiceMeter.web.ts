import { useEffect, useRef } from 'react';

// Local-only visualization. Never records, stores or uploads this audio stream.
export function useVoiceMeter(active: boolean, _readLevel: () => number) {
  const level = useRef(0);
  useEffect(() => {
    level.current = 0;
    if (!active || !navigator.mediaDevices?.getUserMedia) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let frame: number | undefined;
    void (async () => {
      try {
        const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (disposed) { audio.getTracks().forEach(track => track.stop()); return; }
        stream = audio;
        context = new AudioContext();
        await context.resume();
        if (disposed) return;
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(audio).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const sample = () => {
          if (disposed) return;
          analyser.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, n) => sum + n * n, 0) / samples.length);
          level.current = Math.min(1, rms * 7);
          frame = requestAnimationFrame(sample);
        };
        sample();
      } catch {
        // Visualization is optional; recognition owns permission/error messaging.
        level.current = 0;
      }
    })();
    return () => {
      disposed = true;
      level.current = 0;
      if (frame !== undefined) cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      void context?.close().catch(() => {});
    };
  }, [active]);
  return level;
}
