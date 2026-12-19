// Tests voor het sorteren van de lijst (sortList, listBlocks). Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';

// Lijst met producten uit drie categorieën, bewust door elkaar toegevoegd.
function setup() {
  const s = m.newState();
  for (const [name, cat] of [['Yoghurt', 'zuivel'], ['Appel', 'groente-fruit'], ['Brood', 'brood'], ['Banaan', 'groente-fruit'], ['Zeep', 'anders']]) {
    const p = m.addProduct(s, { name, cat }, 1000);
    m.addToList(s, p.id, {}, 1000);
  }
  return s;
}
const namen = (items) => items.map((i) => i.product.name);

test('sortList az: alfabetisch', () => {
  const s = setup();
  assert.deepEqual(namen(m.sortList(s, null, m.listItems(s), 'az')), ['Appel', 'Banaan', 'Brood', 'Yoghurt', 'Zeep']);
});

test('sortList soort: per categorie, "anders" laatst, binnen categorie op naam', () => {
  const s = setup();
  const n = namen(m.sortList(s, null, m.listItems(s), 'soort'));
  assert.equal(n[n.length - 1], 'Zeep');
  assert.ok(n.indexOf('Appel') + 1 === n.indexOf('Banaan'));
});

test('listBlocks az: één blok zonder kop; leeg geeft geen blokken', () => {
  const s = setup();
  const b = m.listBlocks(s, null, m.listItems(s), 'az');
  assert.equal(b.length, 1);
  assert.equal(b[0].label, '');
  assert.equal(b[0].items.length, 5);
  assert.deepEqual(m.listBlocks(s, null, [], 'az'), []);
});

test('listBlocks soort: een blok per categorie met de categorienaam als kop', () => {
  const s = setup();
  const b = m.listBlocks(s, null, m.listItems(s), 'soort');
  assert.equal(b.length, 4);
  assert.ok(b.every((x) => x.kind === 'cat' && x.label));
  assert.equal(b.reduce((n, x) => n + x.items.length, 0), 5);
});

// Plek vergeten (per product) en alle plekken wissen (per winkel).
test('forgetPlace: plek en geleerde volgorde weg voor één product; clearSpots: alle plekken, volgorde blijft', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const sp = m.addSpot(s, st.id, 'Gangpad 4');
  const a = m.addProduct(s, { name: 'Kaas', cat: 'kaas' }, 1);
  const b = m.addProduct(s, { name: 'Melk', cat: 'zuivel' }, 1);
  m.setProductSpot(s, st.id, a.id, sp.id, 2);
  m.setProductSpot(s, st.id, b.id, sp.id, 2);
  s.placement[Object.keys(s.placement).find((k) => s.placement[k].productId === b.id)].pos = 0.4;
  assert.ok(m.hasPlace(s, st.id, a.id));
  assert.equal(m.forgetPlace(s, st.id, a.id, 3), true);
  assert.ok(!m.hasPlace(s, st.id, a.id));
  assert.equal(m.forgetPlace(s, st.id, a.id, 4), false); // niets meer te vergeten
  assert.equal(m.spotCount(s, st.id), 1);
  m.clearSpots(s, st.id, 5);
  assert.equal(m.spotCount(s, st.id), 0);
  assert.equal(m.getPlacement(s, st.id, b.id).pos, 0.4); // volgorde blijft
});

// Erwins geval (v1.7.9): Crispy sticks (plek Vega, 2e plek) had een oude geleerde
// volgorde 0,05, van vóór de plek; Boerenkool (plek Groente en fruit, 1e plek) 0,10.
// De plek gaat voor: Groente en fruit eerst. Gokken (Bacon, lijkt op Ham) volgen de plek.
test('routefix: plek gaat voor geleerde volgorde; gok volgt de plek; procent en wissen', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const groente = m.addSpot(s, st.id, 'Groente en fruit');
  const vega = m.addSpot(s, st.id, 'Vega');
  const vlees = m.addSpot(s, st.id, 'Vlees');
  const crispy = m.addProduct(s, { name: 'Crispy sticks', cat: 'vlees' }, 1);
  const kool = m.addProduct(s, { name: 'Boerenkool', cat: 'groente-fruit' }, 1);
  const ham = m.addProduct(s, { name: 'Ham', cat: 'vlees' }, 1);
  const bacon = m.addProduct(s, { name: 'Bacon ham', cat: 'vlees' }, 1);
  const setPl = (p, spot, pos) => { m.setProductSpot(s, st.id, p.id, spot.id, 2); m.getPlacement(s, st.id, p.id).pos = pos; };
  setPl(crispy, vega, 0.05);
  setPl(kool, groente, 0.10);
  setPl(ham, vlees, 0.02); // oud, van vóór de plek
  const items = [crispy, kool, ham, bacon].map((p) => ({ productId: p.id, product: p }));
  // Zoals Winkelen het toont: sortForStore, dan placeGroups (gok achter de echte producten van die plek).
  const groups = m.placeGroups(s, st.id, m.sortForStore(s, st.id, items));
  assert.deepEqual(groups.map((g) => `${g.item.product.name}: ${g.label}`),
    ['Boerenkool: Groente en fruit', 'Crispy sticks: Vega', 'Ham: Vlees', 'Bacon ham: Vlees (gok)']);
  // Procent zoals gebruikt: Vega is 1/3..2/3 → 0,05 wordt net 33%.
  assert.equal(m.learnedPercent(s, st.id, crispy.id), 33);
  assert.equal(m.learnedPercent(s, st.id, bacon.id), null);
  assert.equal(m.clearLearnedOne(s, st.id, crispy.id, 3), true);
  assert.equal(m.getPlacement(s, st.id, crispy.id).pos, null);
  assert.equal(m.getPlacement(s, st.id, crispy.id).spotId, vega.id); // plek blijft
  assert.equal(m.clearLearnedOne(s, st.id, crispy.id, 4), false);
});

test('buyStars: rond het gemiddelde (gemiddeld 6×: 1–4 ★, 5–9 ★★, 10+ ★★★)', () => {
  const stars = [0, 1, 4, 5, 9, 10, 30].map((n) => m.buyStars(n, 6));
  assert.deepEqual(stars, [0, 1, 1, 2, 2, 3, 3]);
  assert.equal(m.buyStars(3, 0), 0);
  const s = m.newState();
  const a = m.addProduct(s, { name: 'A', cat: 'anders' });
  const b = m.addProduct(s, { name: 'B', cat: 'anders' });
  m.addProduct(s, { name: 'C', cat: 'anders' }); // nooit gekocht: telt niet mee
  m.updateProduct(s, a.id, { useCount: 2 });
  m.updateProduct(s, b.id, { useCount: 10 });
  assert.equal(m.boughtAverage(s), 6);
});
