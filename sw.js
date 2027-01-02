// Padvinker - service worker: de app opent meteen, ook zonder (goed) bereik.
// De app-bestanden (SHELL) komen altijd uit de bewaarde kopie van deze versie.
// Een nieuwe versie (andere CACHE) haalt bij installeren alles in één keer vers
// binnen; die gebruik je de eerstvolgende keer dat je de app opent.
// Overige eigen bestanden: eerst het netwerk, anders de kopie. Verzoeken naar
// andere sites (Supabase) gaan er ongemoeid langs.
// Testsite (/padvinker-test/) en echte app staan op hetzelfde domein en delen dus
// de cache-opslag. Daarom een eigen naamfamilie per site: 'padvinker-vN' of
// 'padvinker-test-vN'. Bij een release alleen het nummer (VN) ophogen.
const VN = 143;
const TEST = self.location.pathname.includes('/padvinker-test/');
const CACHE = `${TEST ? 'padvinker-test-v' : 'padvinker-v'}${VN}`;
// Opruimen alleen binnen de eigen familie: de echte app wist nooit de cache van
// de test, en andersom.
const MINE = TEST ? /^padvinker-test-v\d+$/ : /^padvinker-v\d+$/;
const SHELL = [
  './', 'index.html', 'handleiding.html', 'supabase/schema.sql', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/model.js', 'js/categories.js', 'js/catalog.js', 'js/import.js', 'js/match.js', 'js/ui-stores.js', 'js/ui-labels.js', 'js/ui-category.js', 'js/ui-like.js', 'js/ui-recipes.js', 'js/ui-merge.js', 'js/recipe.js', 'js/stock.js', 'js/qty.js', 'js/store-local.js', 'js/settings.js', 'js/account.js', 'js/ui-settings.js', 'js/ui-admin.js', 'js/privacy.js', 'js/sync.js', 'js/photos.js', 'js/photo-bg.js', 'js/onboarding.js', 'js/fullpage.js', 'js/intro.js', 'js/reward.js', 'js/ask.js', 'js/version.js', 'js/wakelock.js', 'js/env.js', 'js/search.js', 'js/group-icons.js', 'js/gids-plaatjes.js', 'js/gids.js', 'js/vendor/supabase.js',
  'icons/icon.svg', 'icons/pin.svg', 'icons/bg-boodschappen.svg', 'icons/bg-tandwielen.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
// Plaatjes uit de productgids: niet vooraf binnengehaald (270 stuks), maar bij gebruik
// bewaard in een eigen cache die een nieuwe app-versie niet leegmaakt (plaatjes veranderen zelden).
// Zijn de plaatjes zelf vervangen, verhoog dan IMG_V: dan worden ze opnieuw opgehaald en wordt
// de oude cache gewist. '256' = de scherpere plaatjes van v1.17.0 (daarvoor 128 px, zonder nummer).
const IMG_V = '256';
const IMG_FAMILY = TEST ? 'padvinker-test-img' : 'padvinker-img';
const IMG_CACHE = `${IMG_FAMILY}-${IMG_V}`;
// Oude plaatjes-cache van deze site (nooit die van de andere site).
const oldImg = (k) => (k === IMG_FAMILY || k.startsWith(`${IMG_FAMILY}-`)) && k !== IMG_CACHE;
const NETWORK_TIMEOUT = 3000;
const SHELL_URLS = new Set(SHELL.map((u) => new URL(u, self.location).href));

self.addEventListener('install', (e) => {
  // cache: 'reload' = langs de HTTP-cache van de browser heen. ?v=CACHE = ook langs
  // de cache van GitHub Pages (tot 10 min per bestand): dat adres is daar nog nieuw.
  // Zonder ?v kon vlak na een release een oud bestand tussen de nieuwe komen; de
  // app liep dan vast bij het opstarten (v0.25.0 op de iPhone).
  // Bewaard wordt onder het gewone adres (u), zoals de app het opvraagt.
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(SHELL.map(async (u) => {
      const res = await fetch(new Request(`${u}${u.includes('?') ? '&' : '?'}v=${CACHE}`, { cache: 'reload' }));
      if (!res.ok) throw new Error(`${u}: ${res.status}`);
      await c.put(u, res);
    })))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => (MINE.test(k) && k !== CACHE) || oldImg(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // ?fresh = altijd van het netwerk, nooit de bewaarde kopie: zo leest de app het
  // versienummer van de site (checkVersion in app.js, "Updaten naar versie …").
  if (url.searchParams.has('fresh')) return;
  url.search = ''; url.hash = '';
  if (/\/img\/gids\/[^/]+\.webp$/.test(url.pathname)) { e.respondWith(imgCache(req)); return; }
  const shell = req.mode === 'navigate' || SHELL_URLS.has(url.href);
  e.respondWith(shell ? cacheFirst(req) : networkFirst(req));
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true }) ||
    (req.mode === 'navigate' ? await cache.match('index.html') : null);
  return hit || networkFirst(req);
}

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

// Gidsplaatje: eerst de eigen cache, anders ophalen en bewaren.
async function imgCache(req) {
  const cache = await caches.open(IMG_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  // ?v= gaat langs de HTTP-cache: vlak na een release kwam er anders nog een oud plaatje in.
  const res = await fetch(`${new URL(req.url).pathname}?v=${IMG_V}`);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
