// Padvinker - service worker: de app opent ook zonder internet.
// Strategie: eerst het netwerk (zodat updates meteen aankomen), en alleen als
// dat niet lukt of te lang duurt de bewaarde kopie. Alleen eigen bestanden;
// verzoeken naar andere sites (straks OneDrive) gaan er ongemoeid langs.
const CACHE = 'padvinker-v8';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/model.js', 'js/catalog.js', 'js/import.js', 'js/ui-stores.js', 'js/store-local.js', 'js/settings.js', 'js/account.js', 'js/ui-settings.js', 'js/sync.js', 'js/photos.js', 'js/vendor/supabase.js',
  'icons/icon.svg', 'icons/pin.svg', 'icons/bg-boodschappen.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const NETWORK_TIMEOUT = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('padvinker-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT)),
    ]);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true }) ||
      (req.mode === 'navigate' ? await cache.match('index.html') : null);
    return hit || Response.error();
  }
}
