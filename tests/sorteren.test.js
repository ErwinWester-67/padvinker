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

// Karretjes: state met één product per aantal keer gekocht; geeft het aantal karretjes per product.
function carts(counts) {
  const s = m.newState();
  counts.forEach((useCount, i) => { s.products[i] = { id: String(i), name: `P${i}`, useCount, updatedAt: 1 }; });
  const ranks = m.buyRanks(s);
  return counts.map((n) => m.buyCarts(n, ranks));
}
test('karretjes: rangschikking 10% goud, 30% zilver, 60% brons', () => {
  assert.deepEqual(carts([100, 90, 80, 70, 60, 50, 40, 30, 20, 10]), [4, 3, 3, 2, 2, 2, 1, 1, 1, 1]);
  assert.deepEqual(carts([0, 5]), [0, 1]); // nooit gekocht telt niet mee
  assert.deepEqual(carts([]), []);
});
test('karretjes: één keer gekocht is altijd één karretje', () => {
  assert.deepEqual(carts(Array(20).fill(1)), Array(20).fill(1));
  assert.deepEqual(carts([9, ...Array(19).fill(1)]), [4, ...Array(19).fill(1)]);
});
test('karretjes: even vaak gekocht is evenveel karretjes', () => {
  assert.deepEqual(carts(Array(20).fill(7)), Array(20).fill(1)); // niemand springt eruit
  // Drie keer 50 past niet in de top 10% (1 van 10), wel in de top 30%.
  assert.deepEqual(carts([50, 50, 50, 9, 8, 7, 6, 5, 4, 3]), [3, 3, 3, 2, 2, 2, 1, 1, 1, 1]);
});
test('karretjes: goud pas vanaf 10 gekochte producten', () => {
  assert.equal(carts([99, 8, 7, 6, 5, 4, 3, 2, 1])[0], 3);
  assert.equal(carts([99])[0], 1);
});
test('karretjes: ook na een jaar boodschappen hooguit 10% goud en 30% zilver of goud', () => {
  // 300 producten, van bijna elke week tot een paar keer per jaar.
  const got = carts(Array.from({ length: 300 }, (_, i) => 1 + Math.floor(50 * (i / 300) ** 2)));
  const share = (n) => got.filter((c) => c >= n).length / got.length;
  assert.ok(share(4) > 0 && share(4) <= 0.1);
  assert.ok(share(3) <= 0.3 && share(2) <= 0.6);
  assert.equal(Math.min(...got), 1);
});
