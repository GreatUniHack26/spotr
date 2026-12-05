import { afterWakePhrase, normalizeSpokenNumbers, type Transcript } from '@spotr/domain';
import { confirmationReply } from './session.ts';

/** How long Spotr waits for an answer after asking a question. */
const replyMs = 12_000;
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
    timer = setTimeout(close, replyMs);
    if (!active) {
      active = true;
      onChange(true);
    }
  }
  return {
    close,
    isActive: () => active,
    /** Spotr just asked a question: accept the answer without the wake phrase. */
    expectReply: touch,
    partial(text: string, prompt: string | undefined, stopSpeech: () => void, awaitingConfirmation = false) {
      if (!active || !words(text).length || (prompt && isUnexpectedPromptEcho(text, prompt, awaitingConfirmation))) return false;
      if (prompt) stopSpeech();
      touch();
      return true;
    },
    /**
     * A final transcript. Returns the command to handle, or null. With the wake phrase it's
     * always a command; without it, only while Spotr is waiting for a reply. Either way the
     * window closes: background talk after a logged set is never treated as a command.
     */
    final(transcript: Transcript, wakePhrase: string) {
      const woken = afterWakePhrase(transcript, wakePhrase);
      if (!woken && !active) return null;
      const command = woken ?? transcript;
      close();
      if (endPhrases.has(words(command.text).join(' '))) return null;
      return command.text.trim() ? command : null;
    },
  };
}
