import type { Transcript } from '@spotr/domain';
import { afterWakePhrase } from '../voice/wake.ts';

/** Android has no local continuous adapter yet; retain its working single-command path. */
export function continuousVoiceEntry(preferred: boolean, platform: string, cloudPcmReady: boolean) {
  return preferred && (platform !== 'android' || cloudPcmReady);
}

/** A deliberately tapped single-command mic accepts both bare and wake-prefixed speech. */
export function singleCommandTranscript(result: Transcript, wakePhrase: string, bareIsCommand: boolean) {
  // An exercise name can itself be the wake phrase. Never rewrite a valid bare command.
  if (bareIsCommand) return result;
  const stripped = afterWakePhrase(result, wakePhrase, { leadingOnly: true });
  return stripped?.text.trim() ? stripped : result;
}
