// Tests voor de losse regels in account.js (geen netwerk).
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteError, inChunks, listRow, signUpOptions, fotoMapVol } from '../js/account.js';
import { listFilter } from '../js/sync.js';
import { makeLink, parseLink } from '../js/settings.js';

test('inviteError: al uitgenodigd door dit gezin is goed', () => {
  assert.equal(inviteError(null), null);
  assert.equal(inviteError({ code: '23505', message: 'duplicate key value violates unique constraint "invites_pkey"' }), null);
});

test('inviteError: adres hoort bij een ander gezin', () => {
  for (const message of ['Dit e-mailadres hoort al bij een gezin.', 'Dit e-mailadres is al uitgenodigd door een ander gezin.']) {
    assert.match(inviteError({ code: '23505', message }), /ander gezin/);
  }
});

test('inviteError: geen recht → alleen het gezinshoofd', () => {
  assert.equal(inviteError({ code: '42501', message: 'x' }), 'Alleen het gezinshoofd kan mensen uitnodigen.');
  assert.equal(inviteError({ message: 'new row violates row-level security policy' }), 'Alleen het gezinshoofd kan mensen uitnodigen.');
});

test('inChunks: porties van 100', () => {
  const list = Array.from({ length: 250 }, (_, i) => i);
  assert.deepEqual(inChunks(list).map((p) => p.length), [100, 100, 50]);
  assert.deepEqual(inChunks([]), []);
});

test('listRow is gelijk aan listFilter in sync.js', () => {
  for (const info of [null, { household: null }, { household: 'h1' }]) {
    assert.deepEqual(listRow(info), listFilter(info));
  }
});

// Uitnodigingscode (database 2.0): gaat mee in de koppellink en bij het
// aanmaken van een account als user_metadata.code naar de poortwachter.
const B = { url: 'https://abcdefghijklmnop.supabase.co', key: 'sb_publishable_test1234567890' };

test('koppellink: uitnodigingscode gaat heen en terug', () => {
  const link = makeLink(B, 'https://x.nl/padvinker/', 'Jan@Voorbeeld.nl', { inviteCode: 'Ab-_12' });
  const p = parseLink(link);
  assert.equal(p.email, 'jan@voorbeeld.nl');
  assert.equal(p.inviteCode, 'Ab-_12');
  assert.equal(p.login, false);
});

test('koppellink: zonder code of zonder e-mailadres geen code', () => {
  assert.equal(parseLink(makeLink(B, 'https://x.nl/', 'jan@voorbeeld.nl')).inviteCode, '');
  assert.equal(parseLink(makeLink(B, 'https://x.nl/', '', { inviteCode: 'abc' })).inviteCode, '');
});

test('signUpOptions: code alleen meesturen als die er is', () => {
  assert.equal(signUpOptions(''), undefined);
  assert.equal(signUpOptions(undefined), undefined);
  assert.deepEqual(signUpOptions('abc'), { data: { code: 'abc' } });
});

// Foto-limiet (database 2.1): alleen een NIEUWE foto in een volle map weigeren.
test('fotoMapVol: vol, niet vol, vervangen en geen limiet', () => {
  assert.equal(fotoMapVol({ fotos: 300, max: 300 }, true), true);
  assert.equal(fotoMapVol({ fotos: 299, max: 300 }, true), false);
  assert.equal(fotoMapVol({ fotos: 300, max: 300 }, false), false);   // vervangen mag
  assert.equal(fotoMapVol({ fotos: 999, max: null }, true), false);   // eigen opslag
  assert.equal(fotoMapVol(null, true), false);                        // onbekend: toelaten
});
