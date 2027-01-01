// Winkelen als tegels: over hoeveel tegels loopt de naam van een plek (m.flowSpan, v1.20.1)?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowSpan } from '../js/model.js';

test('Naam loopt over alle tegels van de plek', () => {
  assert.equal(flowSpan(0, 3, 5), 3);
  assert.equal(flowSpan(6, 2, 5), 2, 'tweede rij, tweede kolom');
});

test('Naam stopt aan het einde van de rij', () => {
  assert.equal(flowSpan(3, 4, 5), 2);
  assert.equal(flowSpan(4, 4, 5), 1, 'begint in de laatste kolom');
  assert.equal(flowSpan(1, 9, 2), 1, 'telefoon met twee kolommen');
});

test('Eén product of één kolom: één tegel', () => {
  assert.equal(flowSpan(2, 1, 5), 1);
  assert.equal(flowSpan(3, 4, 1), 1);
});
