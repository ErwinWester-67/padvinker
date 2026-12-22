// Tests voor de losse regels in account.js (geen netwerk).
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteError, inChunks, listRow } from '../js/account.js';
import { listFilter } from '../js/sync.js';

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
