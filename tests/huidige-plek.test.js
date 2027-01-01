// Huidige plek in Winkelen (m.currentBlocks, v1.20.0): welk blok van de route valt op?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';

const NOW = 1_800_000_000_000;

// Winkel met drie plekken: Groente (sla, prei), Brood (brood), Zuivel (melk, boter).
// checked = { productId: hoeveel minuten geleden afgevinkt }
function setup(checked = {}) {
  const s = m.newState();
  s.stores.w = { id: 'w', name: 'Winkel', updatedAt: 1, spots: [{ id: 'g', name: 'Groente' }, { id: 'b', name: 'Brood' }, { id: 'z', name: 'Zuivel' }] };
  for (const [id, spot] of [['sla', 'g'], ['prei', 'g'], ['brood', 'b'], ['melk', 'z'], ['boter', 'z']]) {
    s.products[id] = { id, name: id, cat: 'anders', updatedAt: 1 };
    s.placement[`w|${id}`] = { storeId: 'w', productId: id, spotId: spot, pos: null, updatedAt: 1 };
    const ago = checked[id];
    s.list[id] = { id, productId: id, qty: '', checked: ago != null, checkedAt: ago == null ? null : NOW - ago * 60000,
      storeId: ago == null ? null : 'w', spotId: null, updatedAt: 1 };
  }
  return s;
}
// Namen van de plekken die opvallen. lastId = laatst afgevinkt, route = plek bij Route vastleggen.
function now(s, lastId, route = null, change = {}) {
  const all = m.listItems(s);
  const open = all.filter((i) => !i.checked);
  const last = lastId ? { ...all.find((i) => i.id === lastId), ...change } : null;
  const blocks = m.listBlocks(s, 'w', open, 'route');
  return m.currentBlocks(s, 'w', open, { routeSpotId: route, last }, NOW).map((i) => blocks[i].label);
}

test('huidige plek: nog niets afgevinkt = geen', () => {
  assert.deepEqual(now(setup(), null), []);
});
test('huidige plek: de plek van het laatst afgevinkte product', () => {
  assert.deepEqual(now(setup({ sla: 1 }), 'sla'), ['Groente']);
  assert.deepEqual(now(setup({ boter: 1 }), 'boter'), ['Zuivel']);
  assert.deepEqual(now(setup({ melk: 1 }), 'melk'), ['Zuivel']);
});
test('huidige plek: daar niets meer te halen = de volgende plek', () => {
  assert.deepEqual(now(setup({ sla: 2, prei: 1 }), 'prei'), ['Brood']);
  assert.deepEqual(now(setup({ sla: 3, prei: 2, brood: 1 }), 'brood'), ['Zuivel']);
});
test('huidige plek: laatste plek leeg = geen, ook als er eerder nog iets ligt', () => {
  assert.deepEqual(now(setup({ melk: 2, boter: 1 }), 'boter'), []);
});
test('huidige plek: alles gehaald = geen', () => {
  assert.deepEqual(now(setup({ sla: 5, prei: 4, brood: 3, melk: 2, boter: 1 }), 'boter'), []);
});
test('huidige plek: Route vastleggen gaat voor', () => {
  assert.deepEqual(now(setup({ sla: 1 }), 'sla', 'z'), ['Zuivel']);
  assert.deepEqual(now(setup({ brood: 1 }), 'brood', 'b'), []); // daar ligt niets meer
});
test('huidige plek: net vastgelegde plek telt, ook al hoort het product nog ergens anders', () => {
  assert.deepEqual(now(setup({ sla: 1 }), 'sla', null, { spotId: 'z' }), ['Zuivel']);
});
test('huidige plek: langer dan 4 uur geleden of een andere winkel = geen', () => {
  assert.deepEqual(now(setup({ sla: 239 }), 'sla'), ['Groente']);
  assert.deepEqual(now(setup({ sla: 241 }), 'sla'), []);
  assert.deepEqual(now(setup({ sla: 1 }), 'sla', null, { storeId: 'x' }), []);
});
