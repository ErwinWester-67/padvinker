// Tests voor de koppeling met de Productgids (gid): migratie, gidsproducten,
// varianten en "Aangepast en eigen". Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { GIDS } from '../js/gids.js';
import { catalogItem } from '../js/catalog.js';

const liveP = (s) => Object.values(s.products).filter((p) => !p.deleted);

test('migratie: naam uit de gids krijgt gid en de categorie uit de gids', () => {
  const s = m.newState();
  const p = m.addProduct(s, { name: 'Melk', cat: 'anders' }, 1000);
  s.products[p.id].todo = true; // oud veld van Nakijken
  const out = m.normalizeState(s, undefined, GIDS);
  const q = out.products[p.id];
  assert.equal(q.gid, catalogItem('Melk').name);
  assert.equal(q.cat, catalogItem('Melk').cat);
  assert.ok(!('todo' in q));
  assert.equal(q.updatedAt, 1001); // vaste tijd: elk toestel maakt hetzelfde
});

test('migratie: twee producten voor hetzelfde gidsartikel worden er één', () => {
  const s = m.newState();
  const a = m.addProduct(s, { name: 'Slamix', cat: 'groente-fruit' }, 1000);
  const b = m.addProduct(s, { name: 'Gemengde sla', cat: 'groente-fruit' }, 1000); // alias van Slamix
  s.products[b.id].useCount = 5;
  m.addToList(s, a.id, {}, 1000);
  const out = m.normalizeState(s, undefined, GIDS);
  const left = liveP(out);
  assert.equal(left.length, 1);
  assert.equal(left[0].id, b.id); // meest gekocht blijft
  assert.equal(Object.values(out.list).filter((i) => !i.deleted)[0].productId, b.id);
});

test('migratie: eigen product zonder like krijgt een zekere gok, en is daarna stabiel', () => {
  const s = m.newState();
  const p = m.addProduct(s, { name: 'Melk halfvol bio', cat: 'anders' }, 1000);
  const once = m.normalizeState(s, undefined, GIDS);
  assert.ok(!once.products[p.id].gid);
  assert.equal(once.products[p.id].like, catalogItem('Halfvolle melk').name);
  const twice = m.normalizeState(once, undefined, GIDS);
  assert.deepEqual(twice, once); // nog een keer omzetten verandert niets
});

test('addGidsProduct: één product per gidsartikel, ook na hernoemen', () => {
  const s = m.newState();
  const item = catalogItem('Slamix');
  const a = m.addGidsProduct(s, item);
  m.updateProduct(s, a.id, { name: 'Sla van de markt' });
  const b = m.addGidsProduct(s, item);
  assert.equal(a.id, b.id);
  assert.ok(m.isAdjusted(s.products[a.id]));
  const before = m.resetToGids(s, a.id);
  assert.equal(before.name, 'Sla van de markt');
  assert.equal(s.products[a.id].name, item.name);
  assert.ok(!m.isAdjusted(s.products[a.id]));
});

test('addVariant: eigen product dat op het gidsartikel lijkt; in Aangepast en eigen', () => {
  const s = m.newState();
  const item = catalogItem('Slamix');
  m.addGidsProduct(s, item);
  const v = m.addVariant(s, item, 'Slamix Italiaans');
  assert.equal(v.like, item.name);
  assert.ok(!v.gid);
  assert.equal(v.cat, item.cat);
  assert.deepEqual(m.adjustedAndOwn(s).map((p) => p.name), ['Slamix Italiaans']);
});

test('filterOwn: zoekt in Aangepast en eigen op naam, gidsnaam en lijkt op', async () => {
  const { filterOwn } = await import('../js/search.js');
  const s = m.newState();
  const item = catalogItem('Slamix');
  const g = m.addGidsProduct(s, item);
  m.updateProduct(s, g.id, { name: 'Sla van de markt' });
  m.addVariant(s, item, 'Rucola-mix');
  m.addProduct(s, { name: 'Kattenvoer merk X', cat: 'anders' });
  const list = m.adjustedAndOwn(s);
  const names = (t) => filterOwn(list, t).map((p) => p.name).sort();
  assert.equal(filterOwn(list, '').length, 3); // leeg: alles
  assert.deepEqual(names('slamix'), ['Rucola-mix', 'Sla van de markt']); // gid en lijkt op
  assert.deepEqual(names('rucola'), ['Rucola-mix']);
  assert.deepEqual(names('kat'), ['Kattenvoer merk X']);
  assert.deepEqual(names('xyzzy'), []);
});

test('boughtProducts: alleen gekocht, vaakst eerst, dan op naam', () => {
  const s = m.newState();
  const a = m.addProduct(s, { name: 'Brood', cat: 'brood' });
  const b = m.addProduct(s, { name: 'Appels', cat: 'groente-fruit' });
  m.addProduct(s, { name: 'Nooit gekocht', cat: 'anders' });
  const c = m.addProduct(s, { name: 'Melk', cat: 'zuivel' });
  m.updateProduct(s, a.id, { useCount: 3 });
  m.updateProduct(s, b.id, { useCount: 3 });
  m.updateProduct(s, c.id, { useCount: 9 });
  assert.deepEqual(m.boughtProducts(s).map((p) => p.name), ['Melk', 'Appels', 'Brood']);
});
