class SpotrPcm extends AudioWorkletProcessor {
  phase = 0;
  batch = new Float32Array(1600);
  offset = 0;
  sum = 0;
  count = 0;

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (const sample of input) {
      this.phase += 16000;
      this.sum += sample;
      this.count++;
      while (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.batch[this.offset++] = this.count ? this.sum / this.count : sample;
        this.sum = this.count = 0;
        if (this.offset === this.batch.length) {
          this.port.postMessage(this.batch, [this.batch.buffer]);
          this.batch = new Float32Array(1600);
          this.offset = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('spotr-pcm', SpotrPcm);
