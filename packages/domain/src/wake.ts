import type { Transcript } from './voice.ts';

export const defaultWakePhrase = 'hey spotr';
const parts = (text: string) => [...text.matchAll(/[a-z0-9]+/gi)];
// The wake phrase must open the utterance, after at most two fillers ("okay, hey spotr…").
const filler = /^(?:alright|okay|ok|so|um|uh|oh|right|yo|hello|hi|hey|and)$/;
const maxLeadingFillers = 2;
const normalize = (text: string) => parts(text).map(word => word[0].toLowerCase()).join(' ');
// "harry potter" and "hey potter" are how the iPhone recognizer heard "hey spotter" in testing.
const defaultAliases = ['hey spot her', 'hey spotted', 'a spotter', 'hey sporter', 'harry potter', 'hey potter', 'hey spotty'].map(alias => alias.split(' '));
const leadingFillers = new Set(['oh', 'uh', 'um', 'okay', 'ok']);
const phoneticKey = (word: string) => word
  .replace(/([b-df-hj-np-tv-z])\1+/g, '$1')
  .replace(/([aeiou])[td](?:e?r|ra)$/, '$1tr');

function matchesWakeWord(expected: string, heard: string) {
  const key = phoneticKey(expected);
  return heard === expected || (key.length >= 5 && phoneticKey(heard) === key);
}

export function normalizeWakePhrase(text: string) {
  return normalize(text.slice(0, 60)) || defaultWakePhrase;
}

export function afterWakePhrase(transcript: Transcript, phrase: string, { leadingOnly = false } = {}): Transcript | null {
  const normalized = normalizeWakePhrase(phrase);
  const phraseWords = normalized.split(' ');
  const wakeWord = phraseWords.pop()!;
  const tokens = parts(transcript.text);
  const heard = tokens.map(token => token[0].toLowerCase());
  for (let start = 0; start < tokens.length && start <= (leadingOnly ? 0 : maxLeadingFillers); start++) {
    if (start > 0 && !filler.test(heard[start - 1])) break;
    const alias = normalized === defaultWakePhrase
      ? defaultAliases.find(words => words.every((word, index) => heard[start + index] === word) &&
        (words[0] !== 'a' || heard.slice(0, start).every(word => leadingFillers.has(word))))
      : undefined;
    if (!alias && !phraseWords.every((word, index) => heard[start + index] === word)) continue;
    const wakeIndex = start + phraseWords.length;
    const candidate = heard[wakeIndex];
    if (!candidate) continue;
    const split = candidate.length >= 4 && heard[wakeIndex + 1] === 'r' &&
      matchesWakeWord(wakeWord, candidate + 'r');
    if (!alias && !split && !matchesWakeWord(wakeWord, candidate)) continue;
    const end = alias ? start + alias.length : wakeIndex + (split ? 2 : 1);
    const last = tokens[end - 1];
    const text = transcript.text.slice(last.index! + last[0].length).replace(/^(?:[\s,:;!?]|\.(?!\d)|-(?![.\d]))+/, '');
    let words: Transcript['words'];
    if (transcript.words && normalize(transcript.words.map(word => word.text).join(' ')) === normalize(transcript.text)) {
      let consumed = 0;
      words = transcript.words.filter(word => {
        const include = consumed >= end;
        consumed += parts(word.text).length;
        return include;
      });
    }
    return { ...transcript, text, words };
  }
  return null;
}
