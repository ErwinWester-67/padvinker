// Tests voor js/search.js (Zoeken-pagina). Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { CATEGORIES, GROUPS, catColor } from '../js/categories.js';
import { searchAll, inCategory, atSpot, matchingCategories, filterByCat, groupOf, countGroups, filterByGroup, inGroup } from '../js/search.js';

// Kleine voorbeelddata: eigen producten met aantallen, één winkel met plekken.
function sample() {
  const s = m.newState();
  const add = (name, cat, useCount = 0) => { const p = m.addProduct(s, { name, cat }); p.useCount = useCount; return p; };
  add('IJsbergsla', 'groente-fruit', 12);
  add('Rucola', 'groente-fruit', 5);
  add('Veldsla', 'groente-fruit', 5);
  add('Kipsalade', 'maaltijden', 1);
  add('Hagelslag puur', 'beleg', 7);
  add('Muesli', 'ontbijt', 3);
  const bier = add('Bier', 'alcohol', 2);
  const st = m.addStore(s, 'Jumbo');
  m.addSpot(s, st.id, 'Gangpad 4');
  const bijBier = m.addSpot(s, st.id, 'Bij het bier');
  m.assignSpot(s, st.id, bier.id, bijBier.id);
  return { s, storeId: st.id, bijBier };
}

test('searchAll: lege tekst → null', () => {
  assert.equal(searchAll(sample().s, '  '), null);
});

test('searchAll: eigen treffers meest gekocht eerst, gelijk aantal A–Z', () => {
  const r = searchAll(sample().s, 'sla');
  // Hagelslag bevat 'sla' en is vaker gekocht dan Veldsla; Kipsalade past niet.
  assert.deepEqual(r.own.map((p) => p.name), ['IJsbergsla', 'Hagelslag puur', 'Veldsla']);
});

test('searchAll: "sla" is geen categorie zelf; chips tonen waar treffers zitten', () => {
  const r = searchAll(sample().s, 'sla');
  assert.equal(r.catHits.length, 0);
  const ids = r.cats.map((c) => c.id);
  assert.ok(ids.includes('groente-fruit'));
  assert.ok(ids.includes('beleg'));
  assert.ok(r.catalog.every((c) => !['IJsbergsla', 'Veldsla'].includes(c.name)), 'geen dubbel met eigen producten');
});

test('searchAll: "ontbijt" past op de categorie zelf', () => {
  const r = searchAll(sample().s, 'ontbijt');
  assert.equal(r.catHits[0].cat.id, 'ontbijt');
  assert.ok(r.catHits[0].n > 1);
});

test('matchingCategories: naamdeel vanaf 3 letters, en merken', () => {
  assert.deepEqual(matchingCategories('vlees').map((c) => c.id), ['vlees', 'vleeswaren']);
  assert.deepEqual(matchingCategories('on'), []);
  assert.deepEqual(matchingCategories("Kellogg's").map((c) => c.id), ['ontbijt']);
});

test('searchAll: hagelslag → eigen product, categorie Houdbaar beleg in de chips', () => {
  const r = searchAll(sample().s, 'hagelslag');
  assert.equal(r.own[0].name, 'Hagelslag puur');
  assert.equal(r.cats[0].id, 'beleg');
});

test('searchAll: tikfout → Bedoelde je', () => {
  const r = searchAll(sample().s, 'komkomer');
  assert.equal(r.own.length + r.catalog.length, 0);
  assert.ok(r.spelling.some((x) => x.name.toLowerCase() === 'komkommer'));
});

test('searchAll: plekken in de gekozen winkel', () => {
  const { s, storeId, bijBier } = sample();
  const r = searchAll(s, 'bier', storeId);
  assert.equal(r.spotHits.length, 1);
  assert.equal(r.spotHits[0].spot.id, bijBier.id);
  assert.equal(r.spotHits[0].n, 1);
  assert.deepEqual(searchAll(s, 'gangpad 4', storeId).spotHits.map((x) => x.spot.name), ['Gangpad 4']);
  assert.equal(searchAll(s, 'bier').spotHits.length, 0, 'zonder winkel geen plekken');
  assert.deepEqual(atSpot(s, storeId, bijBier.id).map((p) => p.name), ['Bier']);
});

test('inCategory: eigen eerst (meest gekocht), dan ken-ik-al-lijst zonder dubbels', () => {
  const r = inCategory(sample().s, 'groente-fruit');
  assert.deepEqual(r.own.map((p) => p.name), ['IJsbergsla', 'Rucola', 'Veldsla']);
  assert.ok(r.catalog.length > 10);
  assert.ok(!r.catalog.some((c) => c.name === 'Rucola'));
  assert.equal(r.count, r.own.length + r.catalog.length);
});

test('filterByCat: alleen die categorie, null = alles', () => {
  const r = searchAll(sample().s, 'sla');
  const all = [...r.own, ...r.catalog];
  assert.equal(filterByCat(all, null).length, all.length);
  assert.ok(filterByCat(all, 'beleg').every((x) => x.cat === 'beleg'));
});

test('kleurgroepen: elke categorie heeft een groep met een kleur', () => {
  for (const c of CATEGORIES) assert.ok(GROUPS[c.group]?.color, c.id);
  assert.equal(catColor('kaas'), catColor('zuivel'));
  assert.notEqual(catColor('kaas'), catColor('vlees'));
  assert.equal(catColor('bestaat-niet'), GROUPS['non-food'].color);
});

test('groepen: groupOf, countGroups, filterByGroup en inGroup', () => {
  assert.equal(groupOf('kaas'), 'koeling');
  assert.equal(groupOf(null), 'non-food');
  const r = searchAll(sample().s, 'sla');
  const hits = [...r.own, ...r.catalog];
  const counts = countGroups(hits);
  assert.equal(counts.length, Object.keys(GROUPS).length, 'alle groepen, ook zonder treffers');
  assert.equal(counts.reduce((a, c) => a + c.n, 0), hits.length);
  assert.ok(counts.find((c) => c.id === 'vers').n >= 2);
  assert.ok(filterByGroup(hits, 'vers').every((x) => groupOf(x.cat) === 'vers'));
  assert.equal(filterByGroup(hits, null).length, hits.length);
  const g = inGroup(sample().s, 'vers');
  assert.deepEqual(g.own.map((p) => p.name), ['IJsbergsla', 'Rucola', 'Veldsla']);
  assert.ok(g.catalog.length > 50 && g.catalog.every((c) => c.cat === 'groente-fruit'));
});
