// Controle op de koppeling artikel -> plaatje: elk genoemd artikel bestaat in
// catalog.js, elk plaatje bestaat als bestand, en een artikel staat maar bij één type.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { PLAATJES, gidsPlaatje } from '../js/gids-plaatjes.js';
import { CATALOG } from '../js/catalog.js';

test('elk plaatje bestaat en elk artikel staat in de gids, één keer', () => {
  const namen = new Set(CATALOG.map((c) => c.name.toLowerCase()));
  const gezien = new Set();
  for (const [type, lijst] of Object.entries(PLAATJES)) {
    assert.ok(existsSync(new URL(`../img/gids/${type}.webp`, import.meta.url)), `plaatje ontbreekt: ${type}`);
    for (const n of lijst) {
      assert.ok(namen.has(n.toLowerCase()), `${n} (${type}) staat niet in catalog.js`);
      assert.ok(!gezien.has(n), `${n} staat bij twee typen`);
      gezien.add(n);
    }
  }
});

test('gidsPlaatje: schrijfwijze maakt niet uit, onbekend geeft null', () => {
  assert.equal(gidsPlaatje('Wc-papier'), 'img/gids/wc-papier.webp');
  assert.equal(gidsPlaatje('wcpapier'), 'img/gids/wc-papier.webp');
  assert.equal(gidsPlaatje('iets onbekends'), null);
});
