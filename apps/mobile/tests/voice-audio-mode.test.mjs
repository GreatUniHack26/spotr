import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/src/voice/audioMode.ts')) {
      return { url: `spotr-audio-mode:${specifier}`, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const sources = {
      'spotr-audio-mode:react-native': `
        export const Platform = { OS: 'android' };
        export const AppState = { currentState: 'active' };
        export const TurboModuleRegistry = { get: () => null };
      `,
      'spotr-audio-mode:expo-audio': `
        export const { setAudioModeAsync, createAudioPlayer } = globalThis.__audioModeTest;
      `,
      'spotr-audio-mode:./local': 'export const loadNative = async () => null;',
    };
    return sources[url] ? { format: 'module', source: sources[url], shortCircuit: true } : next(url, context);
  },
});

const calls = [];
globalThis.__audioModeTest = {
  async setAudioModeAsync(mode) { calls.push(mode.interruptionMode); },
  createAudioPlayer(source, options) {
    calls.push({ source, ...options });
    return {
      play() { calls.push('request focus'); },
      remove() { calls.push('release focus'); },
    };
  },
};
const { duckAudio } = await import('../src/voice/audioMode.ts');

test('Android system speech in Expo Go holds audio focus without playing a sound', async () => {
  const restore = await duckAudio('speech', () => false);
  assert.deepEqual(calls, ['duckOthers', { source: null, keepAudioSessionActive: true }, 'request focus']);
  await restore();
  assert.deepEqual(calls.slice(3), ['release focus', 'mixWithOthers']);
});
