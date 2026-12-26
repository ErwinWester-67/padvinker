// Tests voor de beloningspagina's (js/reward.js): alleen de pure functies.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { rewardStep, routeShare } from '../js/reward.js';

test('rewardStep: 1e en 3e keer een beloning, daarna niets', () => {
  assert.deepEqual(rewardStep(null, 5, 5), { step: 1, count: 1 });
  assert.deepEqual(rewardStep(1, 4, 8), { step: null, count: 2 });
  assert.deepEqual(rewardStep(2, 4, 10), { step: 3, count: 3 });
  assert.deepEqual(rewardStep(3, 4, 12), { step: null, count: 4 });
});

test('rewardStep: lege keer telt niet; uitgezet = wel tellen, niet tonen', () => {
  assert.deepEqual(rewardStep(null, 0, 0), { step: null, count: null });
  assert.deepEqual(rewardStep(2, 0, 9), { step: null, count: 2 });
  assert.deepEqual(rewardStep(null, 5, 5, true), { step: null, count: 1 });
});

test('rewardStep: bestaande gebruiker (al meer geleerd) krijgt geen melding', () => {
  assert.deepEqual(rewardStep(null, 5, 40), { step: null, count: 3 });
});

test('routeShare: deel van je producten met een bekende plaats', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  assert.equal(routeShare(s, st.id), null, 'nog geen producten');
  const ps = ['Melk', 'Brood', 'Kaas', 'Appels'].map((name) => m.addProduct(s, { name }));
  const weg = m.addProduct(s, { name: 'Verwijderd' });
  weg.deleted = true; // telt niet mee
  assert.equal(routeShare(s, st.id), 0);
  m.learnCheck(s, m.startVisit(st.id, 4), ps[0].id);
  assert.equal(routeShare(s, st.id), 25);
  const g1 = m.addSpot(s, st.id, 'Gang 1');
  m.setProductSpot(s, st.id, ps[1].id, g1.id);
  assert.equal(routeShare(s, st.id), 50);
});
