// Tests voor de pure functies van de introductie (js/intro.js): zelftest-advies
// en de teller "heen en weer lopen" van de demo. Draaien: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitScore, fitAdvice, backtracks, DEMO_ITEMS } from '../js/intro.js';

test('fitAdvice: vaste winkel en grote lijst = goed', () => {
  assert.equal(fitAdvice({ same: 'ja', size: 'groot', together: 'nee' }), 'goed');
  assert.equal(fitAdvice({ same: 'ja', size: 'midden', together: 'ja' }), 'goed');
});
test('fitAdvice: middenweg = beetje', () => {
  assert.equal(fitAdvice({ same: 'ja', size: 'klein', together: 'nee' }), 'beetje');
  assert.equal(fitAdvice({ same: 'nee', size: 'groot', together: 'nee' }), 'beetje');
});
test('fitAdvice: wisselende winkel en kleine lijst = niet', () => {
  assert.equal(fitAdvice({ same: 'nee', size: 'klein', together: 'nee' }), 'niet');
  assert.equal(fitAdvice({ same: 'nee', size: 'klein', together: 'ja' }), 'niet');
});
test('fitScore: maximaal 5', () => {
  assert.equal(fitScore({ same: 'ja', size: 'groot', together: 'ja' }), 5);
});
test('backtracks: demo-lijst loopt terug, gesorteerd niet', () => {
  assert.ok(backtracks(DEMO_ITEMS) >= 3);
  const sorted = [...DEMO_ITEMS].sort((a, b) => a.aisle - b.aisle);
  assert.equal(backtracks(sorted), 0);
});
