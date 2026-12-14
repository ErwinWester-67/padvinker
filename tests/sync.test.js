// Tests voor de synchronisatie (sync.js) met een nep-adapter: geen netwerk.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { createSync } from '../js/sync.js';

// Geheugen in plaats van localStorage (voor de sync-meta).
function memStorage() {
  const d = {};
  return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); } };
}

// Nep-adapter: pull geeft `remote`, push telt mee.
function fakeAdapter(remote) {
  const pushes = [];
  return {
    pushes,
    ready: async () => ({ ok: true, id: 'test' }),
    pull: async () => ({ state: remote, version: 1 }),
    push: async (state, version) => { pushes.push(state); return { ok: true, version: version + 1 }; },
    subscribe: () => () => {},
  };
}

test('beveiliging: gedeelde lijst met een hoger schema → niets versturen, status update', async () => {
  globalThis.document ??= { hidden: true };
  const local = m.newState();
  m.addProduct(local, { name: 'Kaas' }, 1);
  const remote = { ...m.newState(), schema: m.SCHEMA_VERSION + 1 };
  const adapter = fakeAdapter(remote);
  let state = local;
  const sync = createSync({ adapter, getState: () => state, setState: (s) => { state = s; }, storage: memStorage() });
  await sync.syncNow();
  sync._stop();
  assert.equal(adapter.pushes.length, 0, 'geen push');
  assert.equal(sync.status().kind, 'update');
  assert.equal(state, local, 'eigen state onveranderd');
});

test('zelfde schema: gewoon samenvoegen en versturen', async () => {
  globalThis.document ??= { hidden: true };
  const local = m.newState();
  m.addProduct(local, { name: 'Kaas' }, 1);
  const adapter = fakeAdapter(m.newState());
  let state = local;
  const sync = createSync({ adapter, getState: () => state, setState: (s) => { state = s; }, storage: memStorage() });
  await sync.syncNow();
  sync._stop();
  assert.equal(adapter.pushes.length, 1);
  assert.equal(sync.status().kind, 'ok');
});
