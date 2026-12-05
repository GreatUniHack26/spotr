import type { Transcript } from '@spotr/domain';

export const defaultWakePhrase = 'hey spotr';
const wakeAliases = [defaultWakePhrase, 'hey spotter', 'hey spot r'];
const parts = (text: string) => [...text.matchAll(/[a-z0-9]+/gi)];
const normalize = (text: string) => parts(text).map(word => word[0].toLowerCase()).join(' ');

export function normalizeWakePhrase(text: string) {
  return normalize(text.slice(0, 60)) || defaultWakePhrase;
}

export function afterWakePhrase(transcript: Transcript, phrase: string): Transcript | null {
  const normalized = normalizeWakePhrase(phrase);
  const patterns = (normalized === defaultWakePhrase ? wakeAliases : [normalized]).map(value => value.split(' '));
  const tokens = parts(transcript.text);
  for (let start = 0; start < tokens.length; start++) {
    const pattern = patterns.find(words => words.every((word, index) => tokens[start + index]?.[0].toLowerCase() === word));
    if (!pattern) continue;
    const end = start + pattern.length;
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
    return { text, words };
  }
  return null;
}
