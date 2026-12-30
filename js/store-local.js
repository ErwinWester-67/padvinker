// Padvinker - lokale opslag op het apparaat (IndexedDB).
// 'state' bewaart het hele datamodel onder de sleutel 'main';
// 'images' bewaart foto's als Blob onder hun imageId.

import { DB_NAME } from './env.js'; // 'padvinker', of 'padvinker-test' op de testsite
const DB_VERSION = 1;
const OPEN_TIMEOUT_MS = 3000;   // per poging (normaal opent hij in een fractie van een seconde)
const OPEN_TRIES = 3;
let dbPromise = null;

// Eén poging om de database te openen.
function openOnce() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const TIMEOUT = 'timeout';
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error(TIMEOUT)), ms))]);

// Openen met tijdslimiet. Op de iPhone (app op het beginscherm) reageert
// IndexedDB soms niet na het opnieuw laden van de pagina: open() geeft dan nooit
// antwoord en de app bleef eindeloos wachten (half scherm, knoppen dood).
// Daarom: na OPEN_TIMEOUT_MS opnieuw proberen, en tussendoor indexedDB.databases()
// aanroepen; dat "maakt IndexedDB wakker" (bekende omweg voor deze WebKit-fout).
// Lukt het na OPEN_TRIES pogingen niet, dan een fout: app.js toont dan een melding
// en gaat NIET verder met een lege lijst (die zou de echte gegevens overschrijven).
async function openWithRetry() {
  for (let i = 1; ; i++) {
    try {
      return await withTimeout(openOnce(), OPEN_TIMEOUT_MS);
    } catch (err) {
      if (err?.message !== TIMEOUT || i >= OPEN_TRIES) throw err;
      try { await withTimeout(Promise.resolve(indexedDB.databases?.()), 1000); } catch { /* geen nood */ }
    }
  }
}

function openDb() {
  if (!dbPromise) {
    dbPromise = openWithRetry();
    dbPromise.catch(() => { dbPromise = null; });   // later opnieuw kunnen proberen
  }
  return dbPromise;
}

async function tx(storeName, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const req = fn(t.objectStore(storeName));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

export const loadState = () => tx('state', 'readonly', (s) => s.get('main'));
export const saveState = (state) => tx('state', 'readwrite', (s) => s.put(state, 'main'));

export const getImage = (id) => tx('images', 'readonly', (s) => s.get(id));
export const putImage = (id, blob) => tx('images', 'readwrite', (s) => s.put(blob, id));
export const deleteImage = (id) => tx('images', 'readwrite', (s) => s.delete(id));

// Verklein een foto tot maximaal `max` px aan de lange kant, als JPEG (320 px, kwaliteit 0,7:
// ca. 15-30 KB; genoeg voor een tegel en klein voor opslag en synchroniseren).
// Eerst wit vullen: JPEG kent geen doorzichtigheid, zonder wit wordt die achtergrond zwart.
export async function resizeImage(file, max = 320, quality = 0.7) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}
