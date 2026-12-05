import { decideTranscript as decide, defaultConfidence, type Metrics, type Parsed, type Transcript } from '@spotr/domain';
import { normalizeConfidence } from './recognizer.ts';

type ElevenLabsWord = { text: string; type: string; logprob?: number };

const elevenLabsConfidence = { ...defaultConfidence, confirmAt: 25, checkAt: 40 };

export function elevenLabsTranscript(text: string, words?: ElevenLabsWord[]): Transcript {
  return {
    text,
    words: words?.filter(word => word.type === 'word').map(word => ({
      text: word.text, confidence: normalizeConfidence(Math.exp(word.logprob ?? NaN)),
    })),
    confidenceSource: 'elevenlabs',
  };
}

export function decideTranscript(parsed: Parsed, transcript: Transcript, previous?: Metrics) {
  return decide(parsed, transcript, previous, transcript.confidenceSource === 'elevenlabs' ? elevenLabsConfidence : defaultConfidence);
}
