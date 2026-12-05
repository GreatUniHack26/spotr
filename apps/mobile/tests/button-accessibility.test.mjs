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
const source = readFileSync(new URL('../src/ui/components.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const exports = {};
runInNewContext(outputText, {
  exports,
  require: name => name === 'react-native' ? web :
    ['expo-router', 'react-native-safe-area-context', './Glass'].includes(name) ? {} : require(name),
});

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
