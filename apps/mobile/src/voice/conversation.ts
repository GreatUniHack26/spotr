import { afterWakePhrase, normalizeSpokenNumbers, type Transcript } from '@spotr/domain';
import { confirmationReply } from './session.ts';

const silenceMs = 20_000;
const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const endPhrases = new Set(['that s all', 'thats all', 'that is all', 'stop listening', 'thanks spotr', 'thanks spotter']);

export function isPromptEcho(text: string, prompt: string) {
  const heard = normalizeSpokenNumbers(text);
  const spoken = normalizeSpokenNumbers(prompt);
  return heard.length > 0 && spoken.some((_, i) => heard.every((word, j) => (
    spoken[i + j] === word || (j === heard.length - 1 && spoken[i + j]?.startsWith(word))
  )));
}

export function isUnexpectedPromptEcho(text: string, prompt: string, awaitingConfirmation: boolean) {
  return !(awaitingConfirmation && confirmationReply(text)) && isPromptEcho(text, prompt);
}

export function createConversation(onChange: (active: boolean) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = false;
  function close() {
    clearTimeout(timer);
    if (!active) return;
    active = false;
    onChange(false);
  }
  function touch() {
    clearTimeout(timer);
    timer = setTimeout(close, silenceMs);
    if (!active) {
      active = true;
      onChange(true);
    }
  }
  return {
    close,
    isActive: () => active,
    partial(text: string, prompt: string | undefined, stopSpeech: () => void, awaitingConfirmation = false) {
      if (!active || !words(text).length || (prompt && isUnexpectedPromptEcho(text, prompt, awaitingConfirmation))) return false;
      if (prompt) stopSpeech();
      touch();
      return true;
    },
    final(transcript: Transcript, wakePhrase: string) {
      const woken = afterWakePhrase(transcript, wakePhrase);
      if (!woken && !active) return null;
      const command = woken ?? transcript;
      if (endPhrases.has(words(command.text).join(' '))) {
        close();
        return null;
      }
      touch();
      return command.text.trim() ? command : null;
    },
  };
}
