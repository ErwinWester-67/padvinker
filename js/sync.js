// Padvinker - de lijst delen met het gezin.
//
// createSync(): ophalen, samenvoegen (model.merge: per record wint de nieuwste
// wijziging), opslaan met versiecontrole, live meeluisteren en offline
// doorwerken. Werkt met een "adapter" (nu Supabase, later eventueel Dropbox):
//   ready()            -> { ok, id } of { ok: false, kind: 'uit'|'inloggen'|'geen-toegang' }
//   pull()             -> { state, version }
//   push(state, ver)   -> { ok: true, version } of { conflict: true }
//   subscribe(cb)      -> stopfunctie; cb(version) bij een wijziging van een ander
import { KEY } from './env.js';
import * as m from './model.js';
import { catalogCat } from './catalog.js';
import { GIDS } from './gids.js';
import { getClient, dutch } from './account.js';
import { getBackend } from './settings.js';

const PUSH_DELAY = 1500;
const POLL_EVERY = 60000;
const MAX_TRIES = 5;

// ---------- Vergelijken op inhoud (volgorde van sleutels doet er niet toe) ----------
function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}
export const sameState = (a, b) => canon(a) === canon(b);

// Vaste sleutelvolgorde (zoals Postgres die niet bewaart), zodat het
// samenvoegen bij gelijke tijd op elk apparaat dezelfde winnaar kiest.
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = sortKeys(v[k]);
    return o;
  }
  return v;
}
// Gedeelde state kan van een apparaat met een oudere versie komen (schema 1):
// eerst omzetten naar het huidige schema, dan pas vergelijken of samenvoegen.
function normalize(s) {
  return sortKeys(m.merge(m.normalizeState(s, catalogCat, GIDS), m.newState()));
}
// Na het samenvoegen kan een product twee keer op de lijst staan (twee gezinsleden zetten het
// er tegelijk op, elk met een eigen regel): mergeDoubles maakt er op elk toestel dezelfde regel van.
const mergeAll = (a, b) => {
  const s = structuredClone(m.merge(sortKeys(a), sortKeys(b)));
  m.mergeDoubles(s);
  return sortKeys(s);
};

const isEmpty = (s) => ['products', 'stores', 'list', 'recipes'].every((c) => !Object.values(s[c] || {}).some((r) => !r.deleted));

function isNetworkError(err) {
  return (typeof navigator !== 'undefined' && navigator.onLine === false)
    || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(String(err?.message || err));
}

// ---------- De synchronisatie ----------
export function createSync({ adapter, getState, setState, onStatus = () => {}, askChoice, storage = localStorage }) {
  let status = { kind: 'uit', message: '', lastSync: null };
  let id = null;
  let running = null;       // lopende sync (Promise)
  let again = false;        // tijdens een sync kwam er nog een verzoek bij
  let pushTimer = null;
  let pollTimer = null;
  let unsubscribe = null;

  const metaKey = () => `${KEY}sync.${id}`;
  const readMeta = () => { try { return JSON.parse(storage.getItem(metaKey())) || {}; } catch { return {}; } };
  const writeMeta = (meta) => storage.setItem(metaKey(), JSON.stringify(meta));

  function setStatus(kind, message = '', extra = {}) {
    status = { ...status, kind, message, ...extra };
    onStatus(status);
  }

  async function once() {
    setStatus('bezig');            // meteen: het bolletje pulseert tijdens verbinden
    const r = await adapter.ready();
    if (!r.ok) {
      stopListening();
      id = null;
      setStatus(r.kind || 'uit');
      return;
    }
    if (id !== r.id) {
      stopListening();
      id = r.id;
    }
    if (!unsubscribe) startListening();
    setStatus('bezig', '', {});
    const meta = readMeta();

    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const remote = await adapter.pull();
      // Beveiliging: de gedeelde lijst komt van een nieuwere Padvinker (hoger
      // schema dan wij kennen). Dan niets samenvoegen en niets versturen, zodat
      // deze oude versie de nieuwe data niet kan beschadigen. De app vraagt om
      // bij te werken (app.js, showSyncStatus bij kind 'update').
      if ((remote.state?.schema || 0) > m.SCHEMA_VERSION) {
        setStatus('update', 'De gedeelde lijst is gemaakt met een nieuwere versie van Padvinker. Werk eerst de app bij.');
        return;
      }
      const remoteState = normalize(remote.state);
      const before = getState();
      let base = before;
      let replace = false;   // dit apparaat niet nog eens meenemen (gekozen of al uitgelijnd)

      // De eerste keer op dit apparaat: beide kanten hebben al iets? Dan vragen.
      if (!meta.firstDone) {
        if (!isEmpty(before) && !isEmpty(remoteState) && !sameState(before, remoteState) && askChoice) {
          const aligned = m.alignNames(before, remoteState);
          if ((await askChoice(aligned.only)) === 'remote') base = m.newState();
          else base = aligned.state;   // gelijke namen samengevoegd
          replace = true;
        }
        meta.firstDone = true;
      }

      const merged = mergeAll(base, remoteState);
      let version = remote.version;
      if (!sameState(merged, remoteState)) {
        const res = await adapter.push(merged, remote.version);
        if (res.conflict) continue;          // iemand anders was ons voor: opnieuw
        version = res.version;
      }
      // Wat er tijdens het versturen op dit apparaat gewijzigd is, blijft behouden.
      const now = getState();
      const next = replace ? merged : mergeAll(now, merged);
      const pending = !sameState(next, merged);   // nog niet verstuurd
      if (!sameState(next, now)) setState(next);
      writeMeta({ ...meta, version, dirty: pending, lastSync: Date.now() });
      setStatus('ok', '', { lastSync: Date.now() });
      if (pending) again = true;
      return;
    }
    throw new Error('Te veel gelijktijdige wijzigingen; probeer het zo opnieuw.');
  }

  async function syncNow() {
    if (running) { again = true; return running; }
    running = (async () => {
      do {
        again = false;
        try {
          await once();
        } catch (err) {
          if (isNetworkError(err)) setStatus('offline', 'Geen verbinding. Je wijzigingen worden later bijgewerkt.');
          else setStatus('fout', dutch(err));
          if (id) writeMeta({ ...readMeta(), dirty: true });
          again = false;
        }
      } while (again);
    })();
    try { await running; } finally { running = null; }
  }

  function startListening() {
    try {
      unsubscribe = adapter.subscribe((version) => {
        if (version == null || version !== readMeta().version) syncNow();
      });
    } catch { unsubscribe = null; }
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (!document.hidden) syncNow(); }, POLL_EVERY);
  }

  function stopListening() {
    if (unsubscribe) { try { unsubscribe(); } catch { /* al weg */ } }
    unsubscribe = null;
    clearInterval(pollTimer);
  }

  // Na een wijziging op dit apparaat: kort wachten, dan versturen.
  function localChanged() {
    if (id) writeMeta({ ...readMeta(), dirty: true });
    clearTimeout(pushTimer);
    pushTimer = setTimeout(syncNow, PUSH_DELAY);
  }

  // Opnieuw beginnen, bijv. na inloggen, uitloggen of een ander project.
  function restart() {
    stopListening();
    id = null;
    return syncNow();
  }

  return { syncNow, localChanged, restart, status: () => status, _stop: stopListening };
}

// ---------- Gezin (vanaf database 2.0) ----------
// Wat household_info teruggaf voor wie nu is ingelogd, of null (niet
// ingelogd, of een project van vóór 2.0). Velden:
//   role       'owner' | 'member'
//   household  id van het gezin (uuid), null bij een project van vóór 2.0
//   name       gezinsnaam
//   admin      true als dit de beheerder van de opslag is
//   shared     true bij de Padvinker-opslag (gedeeld project), false bij eigen opslag
//   beheerder  naam van de beheerder (alleen bij shared)
// photos.js gebruikt household voor de fotomap, Instellingen de rest.
let household = null;
export const getHousehold = () => household;

// Bestaat de functie niet in de database? Dan is het een project van vóór 2.0.
export function isMissingRpc(error) {
  return error?.code === 'PGRST202' || /could not find the function/i.test(String(error?.message || ''));
}

// Welke rij van de tabel list hoort bij dit gezin: vóór 2.0 altijd id = 1.
export const listFilter = (info) => (info?.household ? ['household_id', info.household] : ['id', 1]);

// ---------- Adapter: Supabase ----------
// opts alleen voor tests: { client: () => Promise<client>, backend: () => {url} }
export function supabaseAdapter(opts = {}) {
  const client = opts.client || getClient;
  const backend = opts.backend || getBackend;
  let roleFor = null;   // household_info / join_household maar één keer per gebruiker
  let channel = null;

  return {
    async ready() {
      const c = await client();
      if (!c) { household = null; return { ok: false, kind: 'uit' }; }
      const { data: { session } } = await c.auth.getSession();
      if (!session) { household = null; return { ok: false, kind: 'inloggen' }; }
      if (roleFor !== session.user.id) {
        household = null;
        let info;
        const res = await c.rpc('household_info');
        if (res.error && isMissingRpc(res.error)) {
          // Project van vóór 2.0: zoals vroeger, één gezin in lijst-rij 1.
          const { data: role, error } = await c.rpc('join_household');
          if (error) throw error;
          info = { role, household: null, name: '', admin: false, shared: false, beheerder: null };
        } else if (res.error) {
          throw res.error;
        } else {
          info = res.data || {};
        }
        if (info.role === 'geen-toegang') return { ok: false, kind: 'geen-toegang' };
        household = info;
        roleFor = session.user.id;
      }
      return { ok: true, id: `${backend().url}|${session.user.id}` };
    },

    async pull() {
      const c = await client();
      const [col, val] = listFilter(household);
      const { data, error } = await c.from('list').select('state,version').eq(col, val).single();
      if (error) throw error;
      return { state: data.state, version: Number(data.version) };
    },

    async push(state, version) {
      const c = await client();
      const [col, val] = listFilter(household);
      const { data, error } = await c.from('list')
        .update({ state, version: version + 1 })
        .eq(col, val).eq('version', version)
        .select('version');
      if (error) {
        if (error.code === '40001' || /versieconflict/i.test(error.message)) return { conflict: true };
        throw error;
      }
      if (!data || !data.length) return { conflict: true };
      return { ok: true, version: Number(data[0].version) };
    },

    subscribe(cb) {
      let stopped = false;
      client().then((c) => {
        if (stopped || !c) return;
        // Alleen meldingen over de lijst van het eigen gezin (de database laat
        // sowieso alleen die door; het filter scheelt verkeer).
        const where = { event: 'UPDATE', schema: 'public', table: 'list' };
        if (household?.household) where.filter = `household_id=eq.${household.household}`;
        channel = c.channel('padvinker-list')
          .on('postgres_changes', where,
            (payload) => cb(payload?.new?.version != null ? Number(payload.new.version) : null))
          .subscribe();
      });
      return () => {
        stopped = true;
        if (channel) client().then((c) => c && c.removeChannel(channel));
        channel = null;
      };
    },

    // Na uitloggen of een ander project: gezin opnieuw opvragen.
    reset() { roleFor = null; household = null; },
  };
}
