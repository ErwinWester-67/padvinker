// Tests voor foto's in de gedeelde opslag (photos.js), met een nep-Supabase:
// geen netwerk.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoPaths, supabasePhotos } from '../js/photos.js';

// Nep-Supabase met een bucket "fotos" als Map (pad -> blob). `zichtbaar`
// bepaalt welke paden dit account mag lezen (zoals de regels in de database).
function fakeClient(files, zichtbaar = () => true) {
  const log = { uploads: [], removes: [] };
  const bucket = {
    upload: async (pad, blob) => { log.uploads.push(pad); files.set(pad, blob); return { error: null }; },
    download: async (pad) => (files.has(pad) && zichtbaar(pad)
      ? { data: files.get(pad), error: null }
      : { data: null, error: { message: 'Object not found', statusCode: '404' } }),
    remove: async (paden) => { log.removes.push(paden); paden.forEach((p) => files.delete(p)); return { error: null }; },
  };
  return {
    log,
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    storage: { from: () => bucket },
  };
}
const remoteFor = (c, info) => supabasePhotos({
  client: async () => c, backend: () => ({ url: 'https://x.supabase.co' }), household: () => info,
});

test('photoPaths: map per gezin, anders hoofdmap', () => {
  assert.deepEqual(photoPaths('p1', { household: 'h1' }), { main: 'h1/p1.jpg', old: 'p1.jpg' });
  assert.deepEqual(photoPaths('p1', { household: null }), { main: 'p1.jpg', old: null });
  assert.deepEqual(photoPaths('p1', null), { main: 'p1.jpg', old: null });
});

test('id: wacht op het gezin; per gezin een eigen id', async () => {
  const c = fakeClient(new Map());
  assert.equal(await remoteFor(c, null).id(), null, 'gezin nog onbekend → wachten');
  assert.equal(await remoteFor(c, { household: null }).id(), 'https://x.supabase.co', 'vóór 2.0: zoals vroeger');
  assert.equal(await remoteFor(c, { household: 'h1' }).id(), 'https://x.supabase.co|h1');
});

test('2.0: uploaden in de map van het gezin', async () => {
  const c = fakeClient(new Map());
  await remoteFor(c, { household: 'h1' }).upload('p1', 'blob');
  assert.deepEqual(c.log.uploads, ['h1/p1.jpg']);
});

test('2.0: downloaden valt terug op de oude plek', async () => {
  const files = new Map([['p1.jpg', 'oud'], ['h1/p2.jpg', 'nieuw']]);
  const r = remoteFor(fakeClient(files), { household: 'h1' });
  assert.equal(await r.download('p2'), 'nieuw');
  assert.equal(await r.download('p1'), 'oud');
  assert.equal(await r.download('p3'), null);
});

test('2.0: oude foto van een ander gezin is niet te zien', async () => {
  const files = new Map([['p1.jpg', 'van gezin A']]);
  const c = fakeClient(files, (pad) => pad.startsWith('h2/'));   // gezin B ziet alleen eigen map
  assert.equal(await remoteFor(c, { household: 'h2' }).download('p1'), null);
});

test('2.0: weghalen op beide plekken', async () => {
  const files = new Map([['p1.jpg', 'oud'], ['h1/p1.jpg', 'nieuw']]);
  const c = fakeClient(files);
  await remoteFor(c, { household: 'h1' }).remove('p1');
  assert.deepEqual(c.log.removes, [['h1/p1.jpg', 'p1.jpg']]);
  assert.equal(files.size, 0);
});

test('vóór 2.0: alles in de hoofdmap', async () => {
  const files = new Map();
  const c = fakeClient(files);
  const r = remoteFor(c, { household: null });
  await r.upload('p1', 'blob');
  assert.equal(await r.download('p1'), 'blob');
  await r.remove('p1');
  assert.deepEqual(c.log.uploads, ['p1.jpg']);
  assert.deepEqual(c.log.removes, [['p1.jpg']]);
});
