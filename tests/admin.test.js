// Tests voor de beheertegel 🏘 Gezinnen (ui-admin.js): alleen de losse regels.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatBytes, usageLines, householdDetail, ownerInviteMail } from '../js/ui-admin.js';

test('formatBytes', () => {
  assert.equal(formatBytes(0), '1 kB');
  assert.equal(formatBytes(300 * 1024), '300 kB');
  assert.equal(formatBytes(12 * 1024 * 1024), '12 MB');
  assert.equal(formatBytes(1.5 * 1024 ** 3), '1,5 GB');
});

test('usageLines: percentage van het gratis plan, rood vanaf 80%', () => {
  const l = usageLines({ db_bytes: 50 * 1024 * 1024, foto_bytes: 900 * 1024 * 1024, fotos: 1, households: 1, members: 3 });
  assert.equal(l[0].pct, 10);
  assert.equal(l[1].pct, 88);
  assert.match(l[1].text, /1 foto$/);
  assert.equal(l[2].text, '1 gezin · 3 leden');
  assert.equal(l[2].pct, null);
});

test('householdDetail: aangemeld, uitgenodigd of leeg', () => {
  assert.match(householdDetail({ owner_email: 'p@x.nl', members: 1, updated_at: '2026-12-22T10:00:00Z' }), /^p@x\.nl · 1 lid · bijgewerkt 22 dec/);
  assert.equal(householdDetail({ owner_email: null, invited_owner: 'a@x.nl' }), 'a@x.nl · uitgenodigd, nog niet aangemeld');
  assert.equal(householdDetail({ owner_email: null, invited_owner: null }), 'Geen gezinshoofd en geen uitnodiging');
});

test('ownerInviteMail: Padvinker-opslag, geen persoonsnaam, link erin', () => {
  const { subject, body } = ownerInviteMail('https://x/#koppel=abc', 'Gezin Jansen');
  assert.equal(subject, 'Uitnodiging voor Padvinker');
  assert.match(body, /Padvinker-opslag/);
  assert.match(body, /gezinshoofd/);
  assert.match(body, /https:\/\/x\/#koppel=abc/);
  assert.doesNotMatch(body, /Erwin/);
  assert.doesNotMatch(body, /\n\n\n/, 'geen dubbele lege regels');
  assert.match(ownerInviteMail('L', 'Gezin Jansen', { again: true }).body, /eigen wachtwoord/);
});

test('householdDetail: aantal foto\'s (database 2.1)', () => {
  assert.match(householdDetail({ owner_email: 'p@x.nl', members: 2, fotos: 14 }), /2 leden · 14 foto's/);
  assert.match(householdDetail({ owner_email: 'p@x.nl', members: 2, fotos: 1 }), /· 1 foto$/);
  assert.doesNotMatch(householdDetail({ owner_email: 'p@x.nl', members: 2 }), /foto/);
});
