import { parseSpokenInteger, parseWeightQuantity, type parseCommandResult, type Transcript } from '@spotr/domain';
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
  // Numeric syntax still matters when zero/fractions are invalid standalone reps.
  // Completing a fragment with "one" recognizes "zero point"/"one hundred and" using the same grammar.
  const prefixHasMeaning = Boolean(parse({ text: wakePhrase }) || parseWeightQuantity(wakePhrase, 'kg') ||
    parseWeightQuantity(`${wakePhrase} one`, 'kg') || parseSpokenInteger(wakePhrase) !== undefined);
  // Workout-like prefixes retain rejection; inert assistant names can only disturb command anchoring.
  if (bare && 'multipleSets' in bare) {
    if (prefixHasMeaning) return result;
  }
  // Keep the clarification result type, including an unresolved target with no options.
  if (bare && 'options' in bare) {
    if (!prefixed || !('options' in prefixed) || prefixed.options.length !== bare.options.length ||
      prefixed.options.some(candidate => !bare.options.some(option => option.id === candidate.id))) return result;
  }
  if (bare && 'intent' in bare) {
    if (!prefixed || !('intent' in prefixed)) return result;
    if (bare.exerciseNeedsConfirmation && !prefixed.exerciseNeedsConfirmation) return result;
    if ('exercise' in bare.intent && bare.intent.exercise &&
      (!('exercise' in prefixed.intent) || prefixed.intent.exercise?.id !== bare.intent.exercise.id)) return result;
    if ('metrics' in bare.intent && 'metrics' in prefixed.intent && prefixHasMeaning) {
      const before = bare.intent.metrics, after = prefixed.intent.metrics;
      // Protect a meaningful numeric/command prefix, not a number inside an inert assistant name.
      if (before.reps !== undefined && after.reps !== undefined && before.reps !== after.reps) return result;
      if (before.weight && after.weight &&
        (before.weight.value !== after.weight.value || before.weight.unit !== after.weight.unit)) return result;
    }
    // Explicit actions beat generic, unnamed logs; never remove an explicitly named exercise first.
    if (bare.intent.kind !== prefixed.intent.kind) return bare.intent.kind === 'log' ? stripped : result;
  }
  // Otherwise prefer the prefix without treating its metrics as part of the command.
  return stripped;
}
