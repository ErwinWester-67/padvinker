// Tests voor de synchronisatie (sync.js) met een nep-adapter: geen netwerk.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { createSync, supabaseAdapter, getHousehold, isMissingRpc, listFilter } from '../js/sync.js';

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

// ---------- Supabase-adapter met meerdere gezinnen (database 2.0) ----------

// Nep-Supabase-client. rpcs: { naam: () => ({ data, error }) }.
// Houdt bij welke filters (eq) pull/push gebruiken en welk realtime-filter.
function fakeClient(rpcs) {
  const log = { eqs: [], channelWhere: null };
  const query = () => {
    const q = {
      select: () => q,
      update: () => q,
      eq: (col, val) => { log.eqs.push([col, val]); return q; },
      single: async () => ({ data: { state: {}, version: 3 }, error: null }),
      then: (ok) => ok({ data: [{ version: 4 }], error: null }),   // await na .select('version')
    };
    return q;
  };
  return {
    log,
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    rpc: async (name) => (rpcs[name] ? rpcs[name]() : { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }),
    from: () => query(),
    channel: () => {
      const ch = { on: (_t, where) => { log.channelWhere = where; return ch; }, subscribe: () => ch };
      return ch;
    },
    removeChannel: () => {},
  };
}
const adapterFor = (c) => supabaseAdapter({ client: async () => c, backend: () => ({ url: 'https://x.supabase.co' }) });

test('isMissingRpc herkent een ontbrekende functie', () => {
  assert.equal(isMissingRpc({ code: 'PGRST202' }), true);
  assert.equal(isMissingRpc({ message: 'Could not find the function public.household_info' }), true);
  assert.equal(isMissingRpc({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isMissingRpc(null), false);
});

test('listFilter: gezin → household_id, anders rij 1', () => {
  assert.deepEqual(listFilter({ household: 'h1' }), ['household_id', 'h1']);
  assert.deepEqual(listFilter({ household: null }), ['id', 1]);
  assert.deepEqual(listFilter(null), ['id', 1]);
});

test('database 2.0: lijst en realtime via het gezin', async () => {
  const info = { role: 'member', household: 'h1', name: 'Jansen', admin: false, shared: true, beheerder: 'B' };
  const c = fakeClient({ household_info: () => ({ data: info, error: null }) });
  const a = adapterFor(c);
  const r = await a.ready();
  assert.deepEqual(r, { ok: true, id: 'https://x.supabase.co|u1' });
  assert.equal(getHousehold().household, 'h1');
  assert.equal(getHousehold().shared, true);
  await a.pull();
  await a.push({}, 3);
  assert.deepEqual(c.log.eqs, [['household_id', 'h1'], ['household_id', 'h1'], ['version', 3]]);
  const stop = a.subscribe(() => {});
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(c.log.channelWhere.filter, 'household_id=eq.h1');
  stop();
  a.reset();
  assert.equal(getHousehold(), null);
});

test('project van vóór 2.0: terugval op join_household en rij 1', async () => {
  const c = fakeClient({ join_household: () => ({ data: 'owner', error: null }) });
  const a = adapterFor(c);
  const r = await a.ready();
  assert.equal(r.ok, true);
  assert.equal(getHousehold().household, null);
  assert.equal(getHousehold().role, 'owner');
  await a.pull();
  assert.deepEqual(c.log.eqs, [['id', 1]]);
  const stop = a.subscribe(() => {});
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(c.log.channelWhere.filter, undefined);
  stop();
  a.reset();
});

test('geen toegang: niet klaar, geen gezin', async () => {
  const c = fakeClient({ household_info: () => ({ data: { role: 'geen-toegang' }, error: null }) });
  const a = adapterFor(c);
  assert.deepEqual(await a.ready(), { ok: false, kind: 'geen-toegang' });
  assert.equal(getHousehold(), null);
});

test('andere fout bij household_info wordt doorgegeven', async () => {
  const c = fakeClient({ household_info: () => ({ data: null, error: { code: '42501', message: 'permission denied' } }) });
  const a = adapterFor(c);
  await assert.rejects(a.ready(), { code: '42501' });   // Supabase-fout is een gewoon object
});
