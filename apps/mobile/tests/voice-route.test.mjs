import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';
import { canOpenWorkout, defaultPreferences } from '../src/ui/preferences.ts';

test('a blocked Voice deep link redirects without registering session cleanup', () => {
  const { outputText } = ts.transpileModule(readFileSync(new URL('../src/app/voice.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const effects = [];
  const app = {
    preferences: { ...defaultPreferences, onboarded: true },
    activationRequired: true,
    endVoice() { assert.fail('A blocked route cannot close a voice session'); },
  };
  const Redirect = () => null;
  const imports = {
    'react/jsx-runtime': jsxRuntime,
    'expo-router': { Redirect },
    react: { useState: value => [value], useRef: current => ({ current }), useEffect: effect => effects.push(effect) },
    'react-native': {
      StyleSheet: { create: styles => styles },
      useWindowDimensions: () => ({ height: 750 }),
    },
    '../App': { useWorkout: () => app },
    '../ui/components': { colors: { quiet: '#555' } },
    '../ui/preferences': { canOpenWorkout },
  };
  const exports = {};
  runInNewContext(outputText, { exports, require: name => imports[name] ?? {} });
  const route = exports.default();
  assert.equal(route.type, Redirect);
  assert.equal(route.props.href, '/onboarding');
  assert.equal(effects.length, 0);
});
