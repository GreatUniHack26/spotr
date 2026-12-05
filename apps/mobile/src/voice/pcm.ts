export const sampleRate = 16_000;

export type PcmInput = {
  start(push: (samples: Float32Array) => void, fail: (error: Error) => void): Promise<() => void | Promise<void>>;
};

export function pcm16(samples: Float32Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, value < 0 ? value * 32768 : value * 32767, true);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0;
    out += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] +
      (i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') +
      (i + 2 < bytes.length ? alphabet[c & 63] : '=');
  }
  return out;
}

export function silenceDetector(silenceMs: number) {
  let speech = 0;
  let quiet = 0;
  return {
    reset() { speech = quiet = 0; },
    push(samples: Float32Array) {
      if (!samples.length) return false;
      const duration = samples.length * 1000 / sampleRate;
      const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
      if (rms >= 0.012) {
        speech += duration;
        quiet = 0;
      } else if (speech >= 180) {
        quiet += duration;
        if (quiet >= silenceMs) {
          this.reset();
          return true;
        }
      } else speech = 0;
      return false;
    },
  };
}
