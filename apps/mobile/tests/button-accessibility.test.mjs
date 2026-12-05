import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as web from 'react-native-web';
import ts from 'typescript';

const require = createRequire(import.meta.url);
// Exercise the real raised button as well as its public wrapper; native-only
// scene/voice dependencies are irrelevant to this rendered accessibility contract.
function loadUi(file) {
  const source = readFileSync(new URL(`../src/ui/${file}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: name => {
      if (name === 'react-native') return web;
      if (name === 'expo-linear-gradient') return { LinearGradient: web.View };
      if (name === './colors') return loadUi('colors.ts');
      if (name === './surfaces') return loadUi('surfaces.ts');
      if (name === './RaisedButton') return loadUi('RaisedButton.tsx');
      if (name === './MotionProvider') return { useMotion: () => ({ reducedMotion: true }) };
      if (name === './haptics') return { feedback() {} };
      if (name === './motion') return { MotionPressable: web.Pressable };
      if (name.startsWith('./') || ['expo-router', 'react-native-safe-area-context'].includes(name)) return {};
      return require(name);
    },
  });
  return exports;
}
const exports = loadUi('components.tsx');

test('shared buttons expose selected and busy states in React Native Web markup', () => {
  const render = accessibilityState => renderToStaticMarkup(createElement(exports.Button, {
    label: 'Preset',
    onPress: () => {},
    accessibilityState,
  }));
  const selected = render({ selected: true, busy: true });
  assert.match(selected, /role="button"/);
  assert.match(selected, /aria-pressed="true"/);
  assert.match(selected, /aria-busy="true"/);
  const unselected = render({ selected: false, busy: false });
  assert.match(unselected, /aria-pressed="false"/);
  assert.match(unselected, /aria-busy="false"/);
  assert.doesNotMatch(render(undefined), /aria-(?:pressed|busy)=/);
});

test('Routines back and Voice buttons have at least 48×48 layout targets', () => {
  const voice = {};
  const voiceSource = readFileSync(new URL('../src/app/voice.tsx', import.meta.url), 'utf8');
  runInNewContext(ts.transpileModule(voiceSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    exports: voice,
    require: name => {
      if (name === 'react-native') return { ...web, useWindowDimensions: () => ({ height: 800 }) };
      if (name === 'react') return {
        useState: initial => [initial], useRef: current => ({ current }), useEffect: () => {}, useCallback: fn => fn,
      };
      if (name === 'expo-router') return { useFocusEffect: () => {} };
      if (name === 'react-native-safe-area-context') return { SafeAreaView: web.View };
      if (name === '../App') return { useWorkout: () => ({ preferences: {}, events: [], input: 'test', status: 'Ready.' }) };
      if (name === '../ui/components') return exports;
      if (name === '../ui/motion') return { MotionPressable: web.Pressable };
      if (name === '../ui/preferences') return { canOpenWorkout: () => true };
      return name.startsWith('../') ? {} : require(name);
    },
  });
  function* controls(node) {
    if (Array.isArray(node)) {
      for (const child of node) yield* controls(child);
    } else if (node?.props) {
      if (typeof node.type === 'function' && node.type !== web.Pressable && ['VoiceControls', 'Pressable'].includes(node.type.name)) {
        yield* controls(node.type(node.props));
        return;
      }
      if (node.type === web.Pressable) yield node.props;
      yield* controls(node.props.children);
    }
  }
  const targets = [
    ...controls(exports.Back({ label: 'Workout' })),
    ...controls(voice.default()),
  ];
  assert.deepEqual(targets.map(props => props.accessibilityLabel),
    [undefined, 'Voice settings', 'Start voice agent', 'Send message', 'Start listening', 'End voice session', undefined]);
  for (const props of targets) {
    const style = web.StyleSheet.flatten(props.style);
    const name = props.accessibilityLabel ?? props.children.props.children;
    assert.ok((style.minWidth ?? style.width) >= 48, `${name} width`);
    assert.ok((style.minHeight ?? style.height) >= 48, `${name} height`);
  }
});
