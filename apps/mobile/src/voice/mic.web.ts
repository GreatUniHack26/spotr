import { sampleRate, type PcmInput } from './pcm';

export const supportsPcm = () => typeof AudioWorkletNode !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export const microphone: PcmInput = {
  async start(push, fail) {
    const context = new AudioContext({ sampleRate });
    let stream: MediaStream | undefined;
    let node: AudioWorkletNode | undefined;
    const stop = () => {
      node?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
      return context.close().catch(() => {});
    };
    try {
      const mic = navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
        .then(value => { stream = value; return value; });
      const [audio] = await Promise.all([mic, context.resume()]);
      await context.audioWorklet.addModule('/voice-pcm-worklet.js');
      node = new AudioWorkletNode(context, 'spotr-pcm');
      node.port.onmessage = event => push(event.data as Float32Array);
      node.onprocessorerror = () => fail(new Error('The microphone audio processor stopped.'));
      context.createMediaStreamSource(audio).connect(node).connect(context.destination);
      return stop;
    } catch (error) {
      await stop();
      throw error;
    }
  },
};
