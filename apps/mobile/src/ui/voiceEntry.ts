import { parseSpokenInteger, parseWeightQuantity, type parseCommandResult, type Transcript } from '@spotr/domain';
import { afterWakePhrase } from '../voice/wake.ts';

const loggingLead = /^(?:log|record|save|add|(?:(?:i|we)\s+(?:(?:have|ve)\s+)?)?(?:did|got|finished|completed|performed|logged))\s+/i;
const singleSetLead = /^(?:(?:a(?:\s+single)?|one|1)\s+)?set\s+of\s+/i;

/** Android has no local continuous adapter yet; retain its working single-command path. */
export function continuousVoiceEntry(preferred: boolean, platform: string, cloudPcmReady: boolean) {
  return preferred && (platform !== 'android' || cloudPcmReady);
}

/** Match the whole quantity, not a number embedded in an assistant name. */
function numericMetricPrefix(text: string) {
  const quantityText = text.replace(/[\s-]*(?:reps?|repetitions?)$/i, '');
  // Include zero/fractions and incomplete decimal/and fragments at the wake boundary.
  if (!quantityText.trim() || (!parseWeightQuantity(quantityText, 'kg') &&
    !parseWeightQuantity(`${quantityText} one`, 'kg') && parseSpokenInteger(quantityText) === undefined)) return undefined;
  const lastWord = quantityText.match(/[a-z]+$/i)?.[0];
  const hasWeightUnit = Boolean(lastWord && parseWeightQuantity(quantityText, 'kg') &&
    parseSpokenInteger(lastWord) === undefined && parseSpokenInteger(`one ${lastWord}`) === undefined);
  return { labelled: quantityText !== text || hasWeightUnit };
}

/** Keep plain numeric addresses distinct from incomplete and complete workout syntax. */
function workoutPrefixKind(text: string) {
  // Remove only anchored logging grammar; unrelated name words must still prevent a numeric match.
  const metricText = text.trim().replace(loggingLead, '').replace(singleSetLead, '');
  const parts = metricText.split(/\s+(?:at|with|for)(?:\s+|$)/i);
  const first = numericMetricPrefix(parts[0]);
  if (!first) return undefined;
  if (parts.length === 1) return first.labelled || metricText !== text.trim() ? 'metric' : 'quantity';
  if (parts.length === 2) {
    if (numericMetricPrefix(parts[1]) || (!parts[1] && first.labelled)) return 'metric';
    if (!parts[1]) return 'partialMetric';
  }
  return undefined;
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
  const prefixKind = workoutPrefixKind(wakePhrase);
  const prefixIsNumeric = prefixKind !== undefined;
  const prefixHasStrongMeaning = Boolean(prefix && (!('intent' in prefix) ||
    ('exercise' in prefix.intent && prefix.intent.exercise) ||
    (prefix.intent.kind !== 'log' && !prefix.inferredCorrection))) || prefixKind === 'metric';
  const prefixHasMeaning = prefixIsNumeric || prefixHasStrongMeaning;
  const prefixDelimited = /[,;:.!?]\s*$/.test(result.text.slice(0, result.text.length - stripped.text.length));
  // Workout-like prefixes retain rejection; inert assistant names can only disturb command anchoring.
  if (bare && 'multipleSets' in bare) {
    const explicitCorrection = prefixed && 'intent' in prefixed && prefixed.intent.kind === 'correct' && !prefixed.inferredCorrection;
    // A real anchored log starts a new command; a loose numeric fallback inside a name does not.
    const explicitLog = prefixKind === 'partialMetric' && prefixed && 'intent' in prefixed && prefixed.intent.kind === 'log' &&
      (loggingLead.test(stripped.text) || singleSetLead.test(stripped.text)) &&
      (prefixed.intent.exercise || workoutPrefixKind(stripped.text) === 'metric');
    // "Eight reps, ten reps" is still two sets; "Zero, actually six reps" is an addressed correction.
    const numericAddress = prefixDelimited && prefixKind === 'quantity';
    if (prefixHasStrongMeaning || (prefixIsNumeric && !explicitCorrection && !explicitLog && !numericAddress)) return result;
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
