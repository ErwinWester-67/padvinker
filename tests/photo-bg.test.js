// Tests voor het wit maken van een zwarte fotorand (js/photo-bg.js).
// Draaien: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { whitenEdgeBlack } from '../js/photo-bg.js';

// Tekening → RGBA: '#' = echt zwart, 'j' = zwart na JPEG (#020202), 'd' = net geen zwart (#040404), 'r' = rood, '.' = wit.
const COLORS = { '#': [0, 0, 0], j: [2, 2, 2], d: [4, 4, 4], r: [200, 0, 0], '.': [255, 255, 255] };
const toData = (rows) => Uint8ClampedArray.from(rows.flatMap((r) => [...r].flatMap((c) => [...COLORS[c], 255])));
// Voert de functie uit en vergelijkt met de verwachte tekening.
function check(before, after, changed) {
  const data = toData(before);
  assert.equal(whitenEdgeBlack(data, before[0].length, before.length), changed);
  assert.deepEqual(data, toData(after));
}

test('zwarte rand wordt wit, zwart binnen het product blijft', () => {
  check(['#####', '#rrr#', '#r#r#', '#rrr#', '#####'],
    ['.....', '.rrr.', '.r#r.', '.rrr.', '.....'], true);
});
test('zwarte balken links en rechts, ook meer dan één pixel breed', () => {
  check(['##r##', '##r##'], ['..r..', '..r..'], true);
});
test('zwart na JPEG-compressie (#020202) telt als zwart', () => {
  check(['#jr', 'jjr'], ['..r', '..r'], true);
});
test('net geen zwart (#040404) blijft staan en houdt het vullen tegen', () => {
  check(['ddd', 'd#d', 'ddd'], ['ddd', 'd#d', 'ddd'], false);
});
test('foto zonder zwarte rand blijft gelijk', () => {
  check(['...', '.#.', '...'], ['...', '.#.', '...'], false);
});
