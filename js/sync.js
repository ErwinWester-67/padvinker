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
const mergeAll = (a, b) => sortKeys(m.merge(sortKeys(a), sortKeys(b)));

const isEmpty = (s) => ['products', 'stores', 'list'].every((c) => !Object.values(s[c] || {}).some((r) => !r.deleted));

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

// ---------- Adapter: Supabase ----------
export function supabaseAdapter() {
  let roleFor = null;   // join_household maar één keer per gebruiker
  let channel = null;

  return {
    async ready() {
      const c = await getClient();
      if (!c) return { ok: false, kind: 'uit' };
      const { data: { session } } = await c.auth.getSession();
      if (!session) return { ok: false, kind: 'inloggen' };
      if (roleFor !== session.user.id) {
        const { data: role, error } = await c.rpc('join_household');
        if (error) throw error;
        if (role === 'geen-toegang') return { ok: false, kind: 'geen-toegang' };
        roleFor = session.user.id;
      }
      return { ok: true, id: `${getBackend().url}|${session.user.id}` };
    },

    async pull() {
      const c = await getClient();
      const { data, error } = await c.from('list').select('state,version').eq('id', 1).single();
      if (error) throw error;
      return { state: data.state, version: Number(data.version) };
    },

    async push(state, version) {
      const c = await getClient();
      const { data, error } = await c.from('list')
        .update({ state, version: version + 1 })
        .eq('id', 1).eq('version', version)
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
      getClient().then((c) => {
        if (stopped || !c) return;
        channel = c.channel('padvinker-list')
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'list' },
            (payload) => cb(payload?.new?.version != null ? Number(payload.new.version) : null))
          .subscribe();
      });
      return () => {
        stopped = true;
        if (channel) getClient().then((c) => c && c.removeChannel(channel));
        channel = null;
      };
    },

    reset() { roleFor = null; },
  };
}
