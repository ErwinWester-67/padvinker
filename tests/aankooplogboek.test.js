// Aankooplogboek (product.bought, v1.20.0): de laatste 20 dagen waarop je iets kocht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';

const DAY = 24 * 60 * 60 * 1000;
const T = new Date(2027, 0, 10, 12).getTime(); // 10 januari 2027, 12 uur op dit toestel

// Product op de lijst, afvinken op tijdstip at, daarna Klaar op tijdstip done.
function buy(s, ids, at, done = at + 60000) {
  ids.forEach((id, n) => m.setChecked(s, m.addToList(s, id).id, true, at + n));
  return m.finishShopping(s, {}, done);
}
const setup = (...names) => {
  const s = m.newState();
  return { s, ids: names.map((n) => m.addProduct(s, { name: n, cat: 'anders' }).id) };
};

test('Klaar schrijft de dag bij; samen gekocht = dezelfde dag', () => {
  const { s, ids: [melk, brood, kaas] } = setup('Melk', 'Brood', 'Kaas');
  buy(s, [melk, brood], T);
  buy(s, [melk], T + DAY);
  assert.deepEqual(s.products[melk].bought, ['2027-01-10', '2027-01-11']);
  assert.deepEqual(s.products[brood].bought, ['2027-01-10']);
  assert.equal(s.products[kaas].bought, undefined, 'niet gekocht: geen leeg veld');
});

test('De dag van afvinken telt, niet die van Klaar', () => {
  const { s, ids: [melk] } = setup('Melk');
  buy(s, [melk], T, T + DAY);
  assert.deepEqual(s.products[melk].bought, ['2027-01-10']);
});

test('Net na middernacht hoort bij de nieuwe dag (tijd van het toestel)', () => {
  assert.equal(m.dayOf(new Date(2027, 2, 5, 0, 5).getTime()), '2027-03-05');
  assert.equal(m.dayOf(new Date(2027, 2, 5, 23, 55).getTime()), '2027-03-05');
});

test('Twee keer op één dag: één dag in het logboek, Terugzetten laat de eerste staan', () => {
  const { s, ids: [melk] } = setup('Melk');
  buy(s, [melk], T);
  const rec = buy(s, [melk], T + 3600000);
  assert.deepEqual(s.products[melk].bought, ['2027-01-10']);
  assert.equal(s.products[melk].useCount, 2);
  m.undoFinish(s, rec, T + 2 * 3600000);
  assert.deepEqual(s.products[melk].bought, ['2027-01-10']);
  assert.equal(s.products[melk].useCount, 1);
});

test('Hooguit 20 dagen; Terugzetten haalt de oudste weer terug', () => {
  const { s, ids: [melk] } = setup('Melk');
  for (let n = 0; n < 20; n++) buy(s, [melk], T + n * DAY);
  const before = [...s.products[melk].bought];
  assert.equal(before.length, 20);
  const rec = buy(s, [melk], T + 20 * DAY);
  assert.equal(s.products[melk].bought.length, 20);
  assert.equal(s.products[melk].bought.at(-1), '2027-01-30');
  assert.equal(s.products[melk].bought[0], '2027-01-11');
  m.undoFinish(s, rec, T + 21 * DAY);
  assert.deepEqual(s.products[melk].bought, before);
});

test('Samenvoegen: dagen van beide, zonder dubbele; Terugzetten herstelt allebei', () => {
  const { s, ids: [a, b] } = setup('Melk', 'Halfvolle melk');
  buy(s, [a, b], T);
  buy(s, [b], T + DAY);
  const rec = m.mergeProducts(s, a, b, T + 2 * DAY);
  assert.deepEqual(s.products[a].bought, ['2027-01-10', '2027-01-11']);
  m.undoMerge(s, rec, T + 3 * DAY);
  assert.deepEqual(s.products[a].bought, ['2027-01-10']);
  assert.deepEqual(s.products[b].bought, ['2027-01-10', '2027-01-11']);
});

test('Samenvoegen zonder logboek maakt geen leeg veld', () => {
  const { s, ids: [a, b] } = setup('Melk', 'Halfvolle melk');
  m.undoMerge(s, m.mergeProducts(s, a, b, T), T + 1);
  assert.equal('bought' in s.products[a], false);
});

test('Sync: het logboek komt op het andere toestel, ook na opslaan en normaliseren', () => {
  const { s, ids: [melk] } = setup('Melk');
  const ander = structuredClone(s);
  buy(s, [melk], T + DAY * 400);
  const samen = m.merge(m.normalizeState(ander), m.normalizeState(JSON.parse(JSON.stringify(s))));
  assert.deepEqual(samen.products[melk].bought, s.products[melk].bought);
  assert.equal(samen.products[melk].bought.length, 1);
});

test('Opnieuw beginnen: logboek weg, ook na sync met een oude kopie', () => {
  const { s, ids: [melk] } = setup('Melk');
  buy(s, [melk], T);
  const leeg = m.merge(m.resetState(T + DAY), s);
  assert.deepEqual(leeg.products, {});
});
