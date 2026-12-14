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

// ---------- Kopie terugzetten (restoreState) ----------
test('terugzetten: de kopie wordt de nieuwe state, met een nieuw wismoment', () => {
  const backup = JSON.stringify(oldCopy(1000));
  const out = m.restoreState(backup, 5000);
  assert.equal(out.resetAt, 5000);
  assert.deepEqual(Object.values(out.products).map((p) => p.name), ['Melk']);
  assert.equal(Object.values(out.list).length, 1);
  assert.equal(Object.values(out.stores).length, 1);
  assert.ok(Object.values(out.products).every((p) => p.updatedAt > 5000));
});

test('terugzetten: overleeft samenvoegen met een oudere kopie van een ander toestel', () => {
  const backup = JSON.stringify(oldCopy(1000));
  const other = m.newState();
  m.addProduct(other, { name: 'Kaas', cat: 'kaas' }, 4000); // nieuwer dan de kopie, ouder dan terugzetten
  const out = m.merge(other, m.restoreState(backup, 5000));
  assert.deepEqual(Object.values(out.products).map((p) => p.name), ['Melk']);
});

test('terugzetten: verwijderde records vallen weg, ongeldige tekst geeft een melding', () => {
  const s = oldCopy(1000);
  const gone = m.addProduct(s, { name: 'Weg', cat: 'zuivel' }, 1000);
  m.deleteProduct(s, gone.id, 1100);
  const out = m.restoreState(s, 5000);
  assert.ok(!Object.values(out.products).some((p) => p.name === 'Weg'));
  assert.throws(() => m.restoreState('geen json', 5000), /geen kopie van Padvinker/);
  assert.throws(() => m.restoreState('{"a":1}', 5000), /geen kopie van Padvinker/);
});
