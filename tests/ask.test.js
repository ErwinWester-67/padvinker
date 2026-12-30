// Het eigen vraagvenster (js/ask.js): nergens meer een venster van de browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const files = readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js'));

test('geen confirm, prompt of alert van de browser meer', () => {
  for (const f of files) {
    const code = read(`js/${f}`).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /(?<![.\w])(window\.)?(confirm|prompt|alert)\(/, f);
  }
});

test('elke ask(…) wordt afgewacht of doorgegeven, anders telt elk antwoord als ja', () => {
  for (const f of files.filter((x) => x !== 'ask.js')) {
    for (const line of read(`js/${f}`).replace(/\/\/.*$/gm, '').split('\n')) {
      if (/(?<![.\w])(ask|askSave)\(/.test(line)) assert.match(line, /await (ask|askSave)\(/, `${f}: ${line.trim()}`);
    }
  }
});

test('ask.js staat in de lijst van de service worker (werkt zonder internet)', () => {
  assert.match(read('sw.js'), /'js\/ask\.js'/);
});
