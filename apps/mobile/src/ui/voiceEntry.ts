import type { parseCommandResult, Transcript } from '@spotr/domain';
import { afterWakePhrase } from '../voice/wake.ts';

/** Android has no local continuous adapter yet; retain its working single-command path. */
export function continuousVoiceEntry(preferred: boolean, platform: string, cloudPcmReady: boolean) {
  return preferred && (platform !== 'android' || cloudPcmReady);
}

/** A deliberately tapped single-command mic accepts both bare and wake-prefixed speech. */
export function singleCommandTranscript(result: Transcript, wakePhrase: string,
  parse: (transcript: Transcript) => ReturnType<typeof parseCommandResult>) {
  const stripped = afterWakePhrase(result, wakePhrase, { leadingOnly: true });
  if (!stripped?.text.trim()) return result;
  const bare = parse(result);
  const prefixed = parse(stripped);
  // Keep exercise clarification, not a silent switch to the active exercise.
  if (bare && 'options' in bare) {
    const remaining = prefixed && ('options' in prefixed ? prefixed.options :
      'intent' in prefixed && 'exercise' in prefixed.intent && prefixed.intent.exercise ? [prefixed.intent.exercise] : []);
    if (!remaining?.length || remaining.some(candidate => !bare.options.some(option => option.id === candidate.id))) return result;
  }
  if (bare && 'intent' in bare) {
    // An exercise name or an action such as "actually" can itself be the wake phrase.
    if (!prefixed || !('intent' in prefixed) || bare.intent.kind !== prefixed.intent.kind) return result;
    if ('exercise' in bare.intent && bare.intent.exercise &&
      (!('exercise' in prefixed.intent) || prefixed.intent.exercise?.id !== bare.intent.exercise.id)) return result;
  }
  // Parser errors are not valid bare commands; wake-prefix metrics are not set metrics.
  return stripped;
}
