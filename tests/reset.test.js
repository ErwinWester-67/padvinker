// Tests voor Opnieuw beginnen (resetState + merge met resetAt).
// Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';

// Een state met een paar records, zoals een toestel die voor de reset had.
function oldCopy(t) {
  const s = m.newState();
  const p = m.addProduct(s, { name: 'Melk', cat: 'zuivel' }, t);
  m.addToList(s, p.id, {}, t);
  m.addStore(s, 'Jumbo', t);
  return s;
}

test('reset: een oude kopie van een ander toestel komt niet terug', () => {
  const old = oldCopy(1000);
  const wiped = m.resetState(2000);
  const out = m.merge(wiped, old);
  assert.equal(out.resetAt, 2000);
  assert.deepEqual(out.products, {});
  assert.deepEqual(out.list, {});
  assert.deepEqual(out.stores, {});
  // andersom samenvoegen geeft hetzelfde
  assert.deepEqual(m.merge(old, wiped), out);
});

test('reset: wat na de reset is toegevoegd blijft staan', () => {
  const s = m.resetState(2000);
  const kaas = m.addProduct(s, { name: 'Kaas', cat: 'kaas' }, 3000);
  const out = m.merge(s, oldCopy(1000));
  assert.deepEqual(Object.keys(out.products), [kaas.id]);
});

test('reset: een tweede reset wint van de eerste', () => {
  const a = m.resetState(2000);
  m.addProduct(a, { name: 'Kaas' }, 3000);
  const b = m.resetState(4000);
  const out = m.merge(a, b);
  assert.equal(out.resetAt, 4000);
  assert.deepEqual(out.products, {});
});

test('reset: oude data zonder resetAt werkt zoals voorheen', () => {
  const a = oldCopy(1000);
  delete a.resetAt;
  const b = m.newState();
  delete b.resetAt;
  m.addProduct(b, { name: 'Brood' }, 1500);
  const out = m.merge(a, b);
  assert.equal(out.resetAt, 0);
  assert.equal(Object.keys(out.products).length, 2);
});
