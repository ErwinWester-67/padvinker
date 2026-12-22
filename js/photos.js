// Padvinker - foto's delen met het gezin.
// Foto's staan altijd lokaal (IndexedDB) en, als het apparaat gekoppeld en
// ingelogd is, ook in de afgeschermde bucket "fotos" van het Supabase-project.
// Uploaden en weghalen gaan via een wachtrij, zodat het ook offline werkt.
import { KEY } from './env.js';
import { getClient } from './account.js';
import { getBackend } from './settings.js';
import { getHousehold } from './sync.js';

const QUEUE_KEY = `${KEY}photoQueue`;
const RETRY_MISSING_MS = 60000;

function isNetworkError(err) {
  return (typeof navigator !== 'undefined' && navigator.onLine === false)
    || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(String(err?.message || err));
}

// local:  { getImage, putImage, deleteImage }
// remote: { id(), upload(id, blob), download(id), remove(id) }  (id() = null: niet gekoppeld)
export function createPhotos({ local, remote, storage = localStorage }) {
  const inflight = new Map();   // id -> Promise<blob|null>
  const missing = new Map();    // id -> tijdstip waarop hij online niet gevonden werd
  let flushing = null;

  const readQueue = () => { try { return JSON.parse(storage.getItem(QUEUE_KEY)) || []; } catch { return []; } };
  const writeQueue = (q) => storage.setItem(QUEUE_KEY, JSON.stringify(q));
  const doneKey = (rid) => `${KEY}photoUploaded.${rid}`;
  const readDone = (rid) => { try { return new Set(JSON.parse(storage.getItem(doneKey(rid))) || []); } catch { return new Set(); } };
  const writeDone = (rid, set) => storage.setItem(doneKey(rid), JSON.stringify([...set]));

  function enqueue(op, id) {
    const q = readQueue().filter((x) => x.id !== id);   // nieuwste opdracht per foto telt
    q.push({ op, id });
    writeQueue(q);
  }

  // Foto ophalen: eerst lokaal, anders (één keer tegelijk) uit de gedeelde opslag.
  async function get(id) {
    if (!id) return null;
    const blob = await local.getImage(id);
    if (blob) return blob;
    const miss = missing.get(id);
    if (miss && Date.now() - miss < RETRY_MISSING_MS) return null;
    if (!inflight.has(id)) {
      inflight.set(id, (async () => {
        try {
          if (!(await remote.id())) return null;
          const b = await remote.download(id);
          if (!b) { missing.set(id, Date.now()); return null; }
          await local.putImage(id, b);
          missing.delete(id);
          return b;
        } catch {
          missing.set(id, Date.now());
          return null;
        } finally {
          inflight.delete(id);
        }
      })());
    }
    return inflight.get(id);
  }

  async function add(id, blob) {
    await local.putImage(id, blob);
    enqueue('up', id);
    flush();
  }

  async function remove(id) {
    if (!id) return;
    await local.deleteImage(id);
    enqueue('del', id);
    flush();
  }

  // Wachtrij afwerken (na opslaan, na een geslaagde synchronisatie, weer online).
  function flush() {
    if (!flushing) {
      flushing = (async () => {
        try {
          const rid = await remote.id();
          if (!rid) return;
          const done = readDone(rid);
          for (const job of readQueue()) {
            try {
              if (job.op === 'up') {
                const blob = await local.getImage(job.id);
                if (blob) { await remote.upload(job.id, blob); done.add(job.id); }
              } else {
                await remote.remove(job.id);
                done.delete(job.id);
              }
              writeQueue(readQueue().filter((x) => !(x.id === job.id && x.op === job.op)));
              writeDone(rid, done);
            } catch (err) {
              if (isNetworkError(err)) return;   // later opnieuw
              // Andere fout (bijv. bestand te groot): deze opdracht overslaan.
              writeQueue(readQueue().filter((x) => !(x.id === job.id && x.op === job.op)));
            }
          }
        } catch { /* niet gekoppeld of offline: later opnieuw */ }
      })().finally(() => { flushing = null; });
    }
    return flushing;
  }

  // Foto's die al op dit apparaat stonden (of eerder offline gemaakt zijn) alsnog delen.
  async function uploadExisting(state) {
    const rid = await remote.id();
    if (!rid) return;
    const done = readDone(rid);
    const queued = new Set(readQueue().map((x) => x.id));
    let added = false;
    for (const p of Object.values(state.products || {})) {
      if (p.deleted || !p.imageId || done.has(p.imageId) || queued.has(p.imageId)) continue;
      if (await local.getImage(p.imageId)) { enqueue('up', p.imageId); added = true; }
    }
    if (added || readQueue().length) await flush();
  }

  return { get, add, remove, flush, uploadExisting };
}

// ---------- Gedeelde opslag: Supabase-bucket "fotos" ----------

// Waar een foto staat. Vanaf database 2.0 in een map per gezin:
// fotos/<gezin>/<id>.jpg. Daarvoor (en bij een project van vóór 2.0) in de
// hoofdmap: fotos/<id>.jpg. Geeft { main, old }: main = waar we schrijven,
// old = de oude plek om nog te proberen (of null).
export function photoPaths(id, info) {
  const root = `${id}.jpg`;
  return info?.household ? { main: `${info.household}/${root}`, old: root } : { main: root, old: null };
}

const isNotFound = (error) => /not.?found|404|object not found/i.test(`${error?.message} ${error?.statusCode || ''}`);

// opts alleen voor tests: { client, backend, household } (zelfde vorm als de echte).
export function supabasePhotos(opts = {}) {
  const baseClient = opts.client || getClient;
  const backend = opts.backend || getBackend;
  const household = opts.household || getHousehold;

  async function client() {
    const c = await baseClient();
    if (!c) return null;
    const { data: { session } } = await c.auth.getSession();
    return session ? c : null;
  }
  return {
    // Nog geen gezin bekend (de synchronisatie is nog niet klaar met
    // inloggen)? Dan wachten: anders zou een foto in de verkeerde map komen.
    // Het gezin zit in het id, zodat "al geüpload" per gezin wordt bijgehouden:
    // na de update naar 2.0 worden de foto's op dit apparaat zo vanzelf
    // opnieuw in de map van het gezin gezet.
    async id() {
      if (!(await client())) return null;
      const info = household();
      if (!info) return null;
      return info.household ? `${backend().url}|${info.household}` : backend().url;
    },
    async upload(id, blob) {
      const c = await client();
      const { main } = photoPaths(id, household());
      const { error } = await c.storage.from('fotos').upload(main, blob, { upsert: true, contentType: 'image/jpeg' });
      if (error) throw error;
    },
    // Eerst de map van het gezin, dan de oude plek (foto's van vóór 2.0).
    async download(id) {
      const c = await client();
      if (!c) return null;
      const { main, old } = photoPaths(id, household());
      const { data, error } = await c.storage.from('fotos').download(main);
      if (!error) return data;
      if (!isNotFound(error)) throw error;
      if (!old) return null;
      const res = await c.storage.from('fotos').download(old);
      return res.error ? null : res.data;   // geen toegang = voor ons niet te vinden
    },
    // Beide plekken weghalen; wat er niet is, wordt overgeslagen.
    async remove(id) {
      const c = await client();
      const { main, old } = photoPaths(id, household());
      const { error } = await c.storage.from('fotos').remove(old ? [main, old] : [main]);
      if (error) throw error;
    },
  };
}
