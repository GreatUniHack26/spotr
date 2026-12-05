import { afterWakePhrase, type Transcript } from '@spotr/domain';
import type { InputSource } from './presentation';

export { afterWakePhrase, defaultWakePhrase, normalizeWakePhrase } from '@spotr/domain';

export function commandTranscript(transcript: Transcript, source: InputSource, phrase: string): Transcript {
  return source === 'voice' ? afterWakePhrase(transcript, phrase) ?? transcript : transcript;
}
