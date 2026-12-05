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
  // An addressed greeting explicitly invokes the assistant, even when its name is an exercise.
  if (/^(?:hey|hello|hi|yo|ok|okay)\s+/i.test(wakePhrase.trim())) return stripped;
  const bare = parse(result);
  const prefixed = parse(stripped);
  // A phrase that itself triggers a set-type rejection (for example "warm up") is ambiguous, not disposable filler.
  if (bare && 'multipleSets' in bare) {
    const phrase = parse({ text: wakePhrase });
    if (phrase && 'multipleSets' in phrase) return result;
  }
  // Keep exercise clarification, not a silent switch to the active exercise.
  if (bare && 'options' in bare) {
    const remaining = prefixed && ('options' in prefixed ? prefixed.options :
      'intent' in prefixed && 'exercise' in prefixed.intent && prefixed.intent.exercise ? [prefixed.intent.exercise] : []);
    if (remaining?.length !== bare.options.length || remaining.some(candidate => !bare.options.some(option => option.id === candidate.id))) return result;
  }
  if (bare && 'intent' in bare) {
    if (!prefixed || !('intent' in prefixed)) return result;
    if (bare.exerciseNeedsConfirmation && !prefixed.exerciseNeedsConfirmation) return result;
    if ('exercise' in bare.intent && bare.intent.exercise &&
      (!('exercise' in prefixed.intent) || prefixed.intent.exercise?.id !== bare.intent.exercise.id)) return result;
    // Explicit actions beat generic, unnamed logs; never remove an explicitly named exercise first.
    if (bare.intent.kind !== prefixed.intent.kind) return bare.intent.kind === 'log' ? stripped : result;
  }
  // Parser errors are not valid bare commands; wake-prefix metrics are not set metrics.
  return stripped;
}
