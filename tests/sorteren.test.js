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
