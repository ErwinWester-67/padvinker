// Padvinker - lokale opslag op het apparaat (IndexedDB).
// 'state' bewaart het hele datamodel onder de sleutel 'main';
// 'images' bewaart foto's als Blob onder hun imageId.

import { DB_NAME } from './env.js'; // 'padvinker', of 'padvinker-test' op de testsite
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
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
export async function resizeImage(file, max = 320, quality = 0.7) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}
