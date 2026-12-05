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

/**
 * Removes Spotr's own words from the start of a sentence, keeping what the user said after
 * them: "hey what are we training today we're doing push" → "we're doing push".
 */
export function stripPromptEcho(text: string, prompt: string) {
  const spoken = normalizeSpokenNumbers(prompt);
  const parts = text.trim().split(/\s+/);
  const heard = parts.map(part => normalizeSpokenNumbers(part)[0] ?? '');
  let best = 0;
  for (let i = 0; i < spoken.length; i++) {
    let n = 0;
    while (n < heard.length && spoken[i + n] !== undefined && heard[n] === spoken[i + n]) n++;
    best = Math.max(best, n);
  }
  return best ? parts.slice(best).join(' ') : text.trim();
}

export function isUnexpectedPromptEcho(text: string, prompt: string, awaitingConfirmation: boolean) {
  return !(awaitingConfirmation && confirmationReply(text)) && isPromptEcho(text, prompt);
}

// How the iPhone hears the wake word anywhere in a sentence ("…log that, spotter").
const wakeAnywhere = /(?:^|[\s,.!?])(?:(?:hey|hi|hello|ok(?:ay)?|yo)[\s,]+)?(?:spotter|spotr|spottr|spotted|sporter|spotty|harry potter|hey potter)\b[\s,.!?:]*/gi;

/**
 * The wake word said anywhere in the sentence, not only first: the command is what follows
 * it, or what came before it when nothing follows ("did 85 for six, log that spotter").
 * Text "" means the wake word alone. Null when the sentence has no wake word.
 */
export function afterWakeWordAnywhere(transcript: Transcript): Transcript | null {
  const matches = [...transcript.text.matchAll(wakeAnywhere)];
  const last = matches.at(-1);
  if (!last) return null;
  const end = last.index! + last[0].length;
  const after = transcript.text.slice(end).trim();
  const before = transcript.text.slice(0, last.index).replace(wakeAnywhere, ' ').trim();
  const text = after || (before.split(/\s+/).length >= 2 ? before : '');
  return { ...transcript, text, words: undefined };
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
      const woken = afterWakePhrase(transcript, wakePhrase) ?? afterWakeWordAnywhere(transcript);
      if (!woken && !active) return null;
      const command = woken ?? transcript;
      // "Hey Spotr" on its own: listen for the command that follows, no wake phrase needed.
      if (woken && !woken.text.trim()) {
        touch();
        return null;
      }
      close();
      if (endPhrases.has(words(command.text).join(' '))) return null;
      return command.text.trim() ? command : null;
    },
  };
}
