// "Nieuw in Padvinker" (version.js, v1.20.0): welke punten krijgt iemand na een update?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION, NEWS, NEWS_MAX, compareVersions, newsSince, olderNews } from '../js/version.js';

const N = [
  { version: '1.22.0', points: ['a', 'b', 'c'], guide: '#nieuw' },
  { version: '1.20.0', points: ['d', 'e', 'f'], guide: '#oud' },
  { version: '1.9.0', points: ['g'], guide: '#heel-oud' },
];

test('compareVersions: getallen, geen tekst', () => {
  assert.ok(compareVersions('1.9.0', '1.20.0') < 0);
  assert.ok(compareVersions('2.0.0', '1.99.9') > 0);
  assert.equal(compareVersions('1.20.0', '1.20'), 0);
  assert.ok(compareVersions(null, '1.0.0') < 0);
});

test('Eén versie gemist: alleen dat nieuws', () => {
  assert.deepEqual(newsSince('1.20.0', N), { version: '1.22.0', points: ['a', 'b', 'c'], guide: '#nieuw' });
});

test('Versies overgeslagen: samen, nieuwste eerst, hooguit 5', () => {
  assert.deepEqual(newsSince('1.11.0', N).points, ['a', 'b', 'c', 'd', 'e']);
});

test('Nog nooit gezien: het nieuwste, hooguit 5', () => {
  assert.equal(newsSince(null, N).points.length, NEWS_MAX);
});

test('Al gezien, of alleen reparaties sindsdien: niets', () => {
  assert.equal(newsSince('1.22.0', N), null);
  assert.equal(newsSince('1.22.3', N), null);
  assert.equal(newsSince('1.20.0', [{ version: '1.20.1', points: [], guide: '' }, N[1]]), null);
});

test('Vorige versie: één stap terug, bij de oudste niets', () => {
  assert.equal(olderNews('1.22.0', N).version, '1.20.0');
  assert.equal(olderNews('1.20.0', N).version, '1.9.0');
  assert.equal(olderNews('1.9.0', N), null);
  // Een versie met alleen reparaties wordt overgeslagen.
  assert.equal(olderNews('1.22.0', [N[0], { version: '1.21.0', points: [], guide: '' }, N[1]]).version, '1.20.0');
});

test('De echte NEWS: nieuwste eerst, hooguit 5 punten, hoofdstuk bestaat', () => {
  const guide = readFileSync(new URL('../handleiding.html', import.meta.url), 'utf8');
  assert.ok(compareVersions(NEWS[0].version, VERSION) <= 0, 'geen nieuws van een versie die nog niet uit is');
  NEWS.forEach((n, i) => {
    if (i) assert.ok(compareVersions(NEWS[i - 1].version, n.version) > 0);
    assert.ok(n.points.length <= NEWS_MAX);
    assert.ok(guide.includes(`id="${n.guide.slice(1)}"`), n.guide);
  });
});
