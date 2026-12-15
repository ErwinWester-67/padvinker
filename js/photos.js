// Padvinker - foto's delen met het gezin.
// Foto's staan altijd lokaal (IndexedDB) en, als het apparaat gekoppeld en
// ingelogd is, ook in de afgeschermde bucket "fotos" van het Supabase-project.
// Uploaden en weghalen gaan via een wachtrij, zodat het ook offline werkt.
import { KEY } from './env.js';
import { getClient } from './account.js';
import { getBackend } from './settings.js';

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
export function supabasePhotos() {
  const path = (id) => `${id}.jpg`;
  async function client() {
    const c = await getClient();
    if (!c) return null;
    const { data: { session } } = await c.auth.getSession();
    return session ? c : null;
  }
  return {
    async id() { return (await client()) ? getBackend().url : null; },
    async upload(id, blob) {
      const c = await client();
      const { error } = await c.storage.from('fotos').upload(path(id), blob, { upsert: true, contentType: 'image/jpeg' });
      if (error) throw error;
    },
    async download(id) {
      const c = await client();
      if (!c) return null;
      const { data, error } = await c.storage.from('fotos').download(path(id));
      if (error) {
        if (/not.?found|404|object not found/i.test(`${error.message} ${error.statusCode || ''}`)) return null;
        throw error;
      }
      return data;
    },
    async remove(id) {
      const c = await client();
      const { error } = await c.storage.from('fotos').remove([path(id)]);
      if (error) throw error;
    },
  };
}
