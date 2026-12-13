// Tests voor import.js (plakken). Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePages, headingOf, parseLine, spotTemplate } from '../js/import.js';

test('headingOf: # en dubbele punt', () => {
  assert.equal(headingOf('# Gangpad 2'), 'Gangpad 2');
  assert.equal(headingOf('## bij het bier'), 'Bij het bier');
  assert.equal(headingOf('Bij de kassa:'), 'Bij de kassa');
  assert.equal(headingOf('Melk 2 liter'), null);
  assert.equal(headingOf('// uitleg:'), null);
  assert.equal(headingOf('#'), null);
});

test('parsePages: koppen worden plekken, uitleg wordt overgeslagen', () => {
  const pages = parsePages('// uitleg\nMelk\n# Groente\nBoerenkool\nSpitskool 1 stuk\n\nGangpad 2:\n- Brood\n# Leeg\n');
  assert.deepEqual(pages.map((p) => [p.title, p.rows.map((r) => r.name)]),
    [['', ['Melk']], ['Groente', ['Boerenkool', 'Spitskool']], ['Gangpad 2', ['Brood']]]);
  assert.equal(pages[1].rows[1].qty, '1 stuk');
  assert.equal(parseLine('// niets'), null);
});

test('spotTemplate: terug te lezen als dezelfde plekken', () => {
  const groups = [{ spot: 'Groente', names: ['Appels', 'Peren'] }, { spot: 'Bij het bier', names: ['Bier 6'] }];
  const pages = parsePages(spotTemplate('Jumbo', groups));
  assert.deepEqual(pages.map((p) => [p.title, p.rows.map((r) => r.name)]), [['Groente', ['Appels', 'Peren']], ['Bij het bier', ['Bier']]]);
  assert.equal(parsePages(spotTemplate()).length, 3, 'voorbeeld');
});
