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
  const prefix = parse({ text: wakePhrase });
  const metricText = wakePhrase.trim().replace(/^(?:log|record|save|add)\s+/i, '');
  const quantityText = metricText.replace(/[\s-]*(?:reps?|repetitions?)$/i, '');
  // Whole numeric syntax matters, including zero/fractions and incomplete decimal/and fragments.
  // A loose fallback log can also parse a number inside "Coach Eight Reps"; that is not prefix meaning.
  const prefixIsNumeric = Boolean(parseWeightQuantity(quantityText, 'kg') ||
    parseWeightQuantity(`${quantityText} one`, 'kg') || parseSpokenInteger(quantityText) !== undefined);
  const lastWord = quantityText.match(/[a-z]+$/i)?.[0];
  const hasWeightUnit = Boolean(lastWord && parseWeightQuantity(quantityText, 'kg') &&
    parseSpokenInteger(lastWord) === undefined && parseSpokenInteger(`one ${lastWord}`) === undefined);
  const completeMetricPrefix = prefixIsNumeric && (quantityText !== metricText || hasWeightUnit);
  const explicitMetricCommand = prefixIsNumeric && metricText !== wakePhrase.trim();
  const prefixHasStrongMeaning = Boolean(prefix && (!('intent' in prefix) ||
    ('exercise' in prefix.intent && prefix.intent.exercise) ||
    (prefix.intent.kind !== 'log' && !prefix.inferredCorrection))) || completeMetricPrefix || explicitMetricCommand;
  const prefixHasMeaning = prefixIsNumeric || prefixHasStrongMeaning;
  const prefixDelimited = /[,;:.!?]\s*$/.test(result.text.slice(0, result.text.length - stripped.text.length));
  // Workout-like prefixes retain rejection; inert assistant names can only disturb command anchoring.
  if (bare && 'multipleSets' in bare) {
    const explicitCorrection = prefixed && 'intent' in prefixed && prefixed.intent.kind === 'correct' && !prefixed.inferredCorrection;
    // "Eight reps, ten reps" is still two sets; "Zero, actually six reps" is an addressed correction.
    const numericAddress = prefixDelimited && quantityText === metricText;
    if (prefixHasStrongMeaning || (prefixIsNumeric && !explicitCorrection && !numericAddress)) return result;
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
    if ('metrics' in bare.intent && 'metrics' in prefixed.intent && prefixHasMeaning && !prefixDelimited) {
      const before = bare.intent.metrics, after = prefixed.intent.metrics;
      // Protect a numeric span, not a number fused across an explicit address delimiter.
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
