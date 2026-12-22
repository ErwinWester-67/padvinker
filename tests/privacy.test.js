// Tests voor de opschriften en uitleg van de opslag (privacy.js).
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { privacyParagraphs, storageLabel } from '../js/privacy.js';

test('storageLabel: Padvinker-opslag zonder projectadres', () => {
  const l = storageLabel({ shared: true, name: 'Gezin Jansen' }, 'x.supabase.co');
  assert.equal(l.main, '☁️ Padvinker-opslag · Gezin Jansen');
  assert.doesNotMatch(l.detail, /supabase\.co/);
});

test('storageLabel: eigen opslag met projectadres', () => {
  assert.equal(storageLabel({ shared: false, name: 'Ons gezin' }, 'x.supabase.co').main, '☁️ Eigen opslag · Ons gezin');
  assert.equal(storageLabel({ shared: false, name: '' }, 'x.supabase.co').main, '☁️ Eigen opslag');
  assert.match(storageLabel({ shared: false }, 'x.supabase.co').detail, /x\.supabase\.co/);
});

test('storageLabel: gezin nog onbekend', () => {
  assert.equal(storageLabel(null, 'x.supabase.co').main, '☁️ Gedeeld met je gezin');
});

test('privacyParagraphs: rol + naam, of alleen de rol', () => {
  assert.match(privacyParagraphs('Erwin Wester').join(' '), /De beheerder van Padvinker \(Erwin Wester\) kan technisch wel alles inzien/);
  assert.match(privacyParagraphs(null).join(' '), /De beheerder van Padvinker kan technisch/);
  assert.equal(privacyParagraphs('X').length, 3);
});
