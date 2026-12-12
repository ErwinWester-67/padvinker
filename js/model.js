// Padvinker - datamodel, routevolgorde, leren en samenvoegen.
// Pure functies zonder DOM of opslag, zodat ze los te testen zijn.
//
// Elke verzameling is een object { id: record }. Elk record heeft
// `updatedAt` (ms) en eventueel `deleted: true` (een "verwijderd"-markering).
// Zo kunnen twee versies per record worden samengevoegd.

export const SCHEMA_VERSION = 1;
export const UNKNOWN_POS = 2; // onbekende plek: onderaan (posities liggen in 0..1)
const LEARN_WEIGHT = 0.3;     // nieuw = 0,7 * oud + 0,3 * rang

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function newState() {
  return { schema: SCHEMA_VERSION, products: {}, stores: {}, list: {}, placement: {} };
}

const live = (coll) => Object.values(coll).filter((r) => !r.deleted);
export const norm = (s) => (s || '').trim().toLocaleLowerCase('nl');

// Eerste letter een hoofdletter (Nederlands: "ij" wordt "IJ"); de rest blijft zoals getypt.
export function capFirst(s) {
  s = (s || '').trim().replace(/\s+/g, ' ');
  if (/^ij/i.test(s)) return 'IJ' + s.slice(2);
  return s.charAt(0).toLocaleUpperCase('nl') + s.slice(1);
}

// ---------- Producten ----------

export function addProduct(state, { name, dept = '', imageId = null }, t = Date.now()) {
  const existing = findProductByName(state, name);
  if (existing) return existing;
  const p = { id: uid(), name: capFirst(name), dept: dept.trim(), imageId, updatedAt: t };
  state.products[p.id] = p;
  return p;
}

export function updateProduct(state, id, changes, t = Date.now()) {
  const p = state.products[id];
  if (!p) return null;
  if (changes.name != null) changes = { ...changes, name: capFirst(changes.name) };
  Object.assign(p, changes, { updatedAt: t });
  return p;
}

export function deleteProduct(state, id, t = Date.now()) {
  const p = state.products[id];
  if (p) Object.assign(p, { deleted: true, updatedAt: t });
}

export function findProductByName(state, name) {
  const n = norm(name);
  return live(state.products).find((p) => norm(p.name) === n) || null;
}

// Zoeken op het begin van een woord: "ui" vindt "Uien" en "Rode uien",
// maar niet "Bami kruiden". Eerst namen die met de zoekterm beginnen,
// daarna namen waarin een later woord ermee begint; binnen elke groep op naam.
export function rankMatches(items, query, nameOf = (x) => x.name) {
  const q = norm(query);
  const score = (name) => {
    const n = norm(name);
    if (!q) return 0;
    if (n.startsWith(q)) return 0;
    return n.split(/[\s\-()/,.]+/).some((w) => w.startsWith(q)) ? 1 : -1;
  };
  return items
    .map((x) => [score(nameOf(x)), x])
    .filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || nameOf(a[1]).localeCompare(nameOf(b[1]), 'nl'))
    .map(([, x]) => x);
}

export function searchProducts(state, query) {
  return rankMatches(live(state.products), query);
}

export function departments(state) {
  return [...new Set(live(state.products).map((p) => p.dept).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'nl'));
}

// ---------- Lijst ----------

export function addToList(state, productId, { qty = '', note = '' } = {}, t = Date.now()) {
  const open = live(state.list).find((i) => i.productId === productId && !i.checked);
  if (open) return open;
  const item = { id: uid(), productId, qty, note, checked: false, checkedAt: null, updatedAt: t };
  state.list[item.id] = item;
  const p = state.products[productId];
  if (p) updateProduct(state, productId, { lastUsedAt: t }, t);
  return item;
}

// "Hoeveel" is vrije tekst: "2", "500 gram", "groot pak". Per product
// onthouden we hoe vaak elke waarde is gebruikt, voor suggesties.
export function setQty(state, itemId, qty, t = Date.now()) {
  qty = (qty || '').trim();
  const item = updateItem(state, itemId, { qty }, t);
  if (item) recordQty(state, item.productId, qty, {}, t);
  return item;
}

// Hoeveelheid onthouden voor de suggesties bij "Hoeveel", zonder lijst-item.
// first: true -> bovenaan zetten (bijvoorbeeld bij een import).
export function recordQty(state, productId, qty, { first = false } = {}, t = Date.now()) {
  qty = (qty || '').trim();
  const p = state.products[productId];
  if (!p || !qty) return;
  const hist = { ...(p.qtyHistory || {}) };
  const key = Object.keys(hist).find((k) => norm(k) === norm(qty)) || qty;
  const top = Math.max(0, ...Object.entries(hist).filter(([k]) => k !== key).map(([, n]) => n));
  hist[key] = first ? Math.max((hist[key] || 0) + 1, top + 1) : (hist[key] || 0) + 1;
  updateProduct(state, p.id, { qtyHistory: hist }, t);
}

// Suggesties voor "Hoeveel": eerst eigen geschiedenis (vaakst eerst), dan standaardwaarden.
export function qtySuggestions(product, defaults = [], max = 8) {
  const own = Object.entries(product?.qtyHistory || {})
    .sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const seen = new Set();
  return [...own, ...defaults].filter((v) => {
    const n = norm(v);
    if (!n || seen.has(n)) return false;
    seen.add(n);
    return true;
  }).slice(0, max);
}

// Je eigen artikelen die nu niet op de lijst staan (ook niet in het mandje),
// vaakst gebruikt eerst; ook geïmporteerde artikelen die nog nooit op de lijst stonden.
export function previouslyUsed(state) {
  const onList = new Set(live(state.list).map((i) => i.productId));
  return live(state.products)
    .filter((p) => !onList.has(p.id))
    .sort((a, b) => (b.useCount || 0) - (a.useCount || 0) ||
      (b.lastUsedAt || 0) - (a.lastUsedAt || 0) || a.name.localeCompare(b.name, 'nl'));
}

export function updateItem(state, id, changes, t = Date.now()) {
  const i = state.list[id];
  if (!i) return null;
  Object.assign(i, changes, { updatedAt: t });
  return i;
}

// Afvinken in de winkel = gekocht: de teller (useCount, "4× gekocht") gaat
// omhoog; vinkje weer weghalen zet hem terug.
export function setChecked(state, id, checked, t = Date.now()) {
  const i = state.list[id];
  if (i && !!i.checked !== !!checked) {
    const p = state.products[i.productId];
    if (p) updateProduct(state, p.id, { useCount: Math.max(0, (p.useCount || 0) + (checked ? 1 : -1)) }, t);
  }
  return updateItem(state, id, { checked, checkedAt: checked ? t : null }, t);
}

export function removeItem(state, id, t = Date.now()) {
  updateItem(state, id, { deleted: true }, t);
}

export function clearChecked(state, t = Date.now()) {
  for (const i of live(state.list)) if (i.checked) removeItem(state, i.id, t);
}

export function listItems(state) {
  return live(state.list)
    .map((i) => ({ ...i, product: state.products[i.productId] }))
    .filter((i) => i.product && !i.product.deleted);
}

export function sortByName(items) {
  return [...items].sort((a, b) => a.product.name.localeCompare(b.product.name, 'nl'));
}

// ---------- Winkels en plekken ----------
// store = { id, name, spots: [{ id, name }] in routevolgorde,
//           deptSpots: { afdeling: [spotId, ...] }, updatedAt }

export function addStore(state, name, t = Date.now()) {
  const s = { id: uid(), name: capFirst(name), spots: [], deptSpots: {}, updatedAt: t };
  state.stores[s.id] = s;
  return s;
}

export function updateStore(state, id, changes, t = Date.now()) {
  const s = state.stores[id];
  if (!s) return null;
  if (changes.name != null) changes = { ...changes, name: capFirst(changes.name) };
  Object.assign(s, changes, { updatedAt: t });
  return s;
}

export function addSpot(state, storeId, name, t = Date.now()) {
  const s = state.stores[storeId];
  const spot = { id: uid(), name: capFirst(name) };
  updateStore(state, storeId, { spots: [...s.spots, spot] }, t);
  return spot;
}

export function moveSpot(state, storeId, spotId, delta, t = Date.now()) {
  const spots = [...state.stores[storeId].spots];
  const i = spots.findIndex((x) => x.id === spotId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= spots.length) return;
  [spots[i], spots[j]] = [spots[j], spots[i]];
  updateStore(state, storeId, { spots }, t);
}

// Gangpad naar een bepaalde plek in de looproute (slepen).
export function moveSpotTo(state, storeId, spotId, index, t = Date.now()) {
  const spots = [...state.stores[storeId].spots];
  const i = spots.findIndex((x) => x.id === spotId);
  const j = Math.max(0, Math.min(index, spots.length - 1));
  if (i < 0 || i === j) return;
  spots.splice(j, 0, ...spots.splice(i, 1));
  updateStore(state, storeId, { spots }, t);
}

export function setDeptSpots(state, storeId, dept, spotIds, t = Date.now()) {
  const deptSpots = { ...state.stores[storeId].deptSpots, [dept]: spotIds };
  updateStore(state, storeId, { deptSpots }, t);
}

// Winkel of plek op naam (hoofdletters en spaties maken niet uit); anders aanmaken.
export function findOrAddStore(state, name, t = Date.now()) {
  return live(state.stores).find((s) => norm(s.name) === norm(name)) || addStore(state, name, t);
}
export function findOrAddSpot(state, storeId, name, t = Date.now()) {
  return state.stores[storeId].spots.find((x) => norm(x.name) === norm(name)) || addSpot(state, storeId, name, t);
}

export function toggleDeptSpot(state, storeId, dept, spotId, t = Date.now()) {
  const cur = state.stores[storeId].deptSpots[dept] || [];
  const next = cur.includes(spotId) ? cur.filter((x) => x !== spotId) : [...cur, spotId];
  setDeptSpots(state, storeId, dept, next, t);
}

export function renameSpot(state, storeId, spotId, name, t = Date.now()) {
  const spots = state.stores[storeId].spots.map((x) => (x.id === spotId ? { ...x, name: capFirst(name) } : x));
  updateStore(state, storeId, { spots }, t);
}

// Plek weghalen: ook uit de afdelingen; producten met deze plek vallen terug op automatisch.
export function removeSpot(state, storeId, spotId, t = Date.now()) {
  const s = state.stores[storeId];
  const deptSpots = Object.fromEntries(Object.entries(s.deptSpots)
    .map(([d, ids]) => [d, ids.filter((x) => x !== spotId)]));
  updateStore(state, storeId, { spots: s.spots.filter((x) => x.id !== spotId), deptSpots }, t);
  for (const pl of Object.values(state.placement)) {
    if (pl.storeId === storeId && pl.spotId === spotId) upsertPlacement(state, storeId, pl.productId, { spotId: null }, t);
  }
}

export function deleteStore(state, storeId, t = Date.now()) {
  updateStore(state, storeId, { deleted: true }, t);
}

// Afdelingen die op deze plek liggen.
export function spotDepts(store, spotId) {
  return Object.entries(store.deptSpots).filter(([, ids]) => ids.includes(spotId)).map(([d]) => d)
    .sort((a, b) => a.localeCompare(b, 'nl'));
}

// Naam van de plek die we voor een product in deze winkel kennen (voor weergave).
export function spotLabel(state, storeId, productId) {
  const store = state.stores[storeId];
  const product = state.products[productId];
  if (!store || !product) return '';
  const byId = (id) => store.spots.find((x) => x.id === id)?.name;
  const own = getPlacement(state, storeId, productId)?.spotId;
  if (own && byId(own)) return byId(own);
  return (store.deptSpots[product.dept] || []).map(byId).filter(Boolean).join(' / ');
}

export function listStores(state) {
  return live(state.stores).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

// ---------- Plaatsing per winkel ----------
// placement["storeId|productId"] = { storeId, productId, spotId, pos, updatedAt }

const pkey = (storeId, productId) => `${storeId}|${productId}`;

export function getPlacement(state, storeId, productId) {
  return state.placement[pkey(storeId, productId)] || null;
}

function upsertPlacement(state, storeId, productId, changes, t) {
  const k = pkey(storeId, productId);
  const cur = state.placement[k] || { storeId, productId, spotId: null, pos: null };
  state.placement[k] = { ...cur, ...changes, updatedAt: t };
  return state.placement[k];
}

// Een zelf gekozen plek gaat vóór wat eerder is geleerd: de geleerde positie
// begint opnieuw, vanaf die plek.
export function setProductSpot(state, storeId, productId, spotId, t = Date.now()) {
  return upsertPlacement(state, storeId, productId, { spotId, pos: null }, t);
}

// Positie van een plek in de route, in 0..1 (midden van zijn vak).
function spotPos(store, spotId) {
  const i = store.spots.findIndex((x) => x.id === spotId);
  return i < 0 ? null : (i + 0.5) / store.spots.length;
}

// Sorteersleutel in de winkel: geleerde positie, dan eigen plek,
// dan de eerste plek van de afdeling, anders onderaan.
// Geleerde volgorde van één winkel wissen: alleen de geleerde posities; zelf
// gekozen gangpaden per artikel en de afdelingen per gangpad blijven.
export function learnedCount(state, storeId) {
  return live(state.placement).filter((p) => p.storeId === storeId && p.pos != null).length;
}
export function clearLearned(state, storeId, t = Date.now()) {
  for (const p of Object.values(state.placement)) {
    if (p.storeId === storeId && p.pos != null) Object.assign(p, { pos: null, updatedAt: t });
  }
}

export function routePos(state, storeId, productId) {
  const store = state.stores[storeId];
  const product = state.products[productId];
  if (!store || !product) return UNKNOWN_POS;
  const pl = getPlacement(state, storeId, productId);
  if (pl?.pos != null) return pl.pos;
  if (pl?.spotId) {
    const p = spotPos(store, pl.spotId);
    if (p != null) return p;
  }
  const ds = (store.deptSpots[product.dept] || [])
    .map((id) => spotPos(store, id))
    .filter((p) => p != null);
  if (ds.length) return Math.min(...ds);
  return UNKNOWN_POS;
}

export function sortForStore(state, storeId, items) {
  return [...items].sort((a, b) =>
    routePos(state, storeId, a.productId) - routePos(state, storeId, b.productId) ||
    a.product.name.localeCompare(b.product.name, 'nl'));
}

// ---------- Leren uit de afvinkvolgorde ----------
// Een bezoek begint bij het openen van de winkelweergave. `total` = aantal
// open items op dat moment. Elk afvinken telt als rang 0..1 in dat bezoek.

export function startVisit(storeId, total) {
  return { storeId, total: Math.max(total, 1), count: 0 };
}

export function learnCheck(state, visit, productId, t = Date.now()) {
  const rank = visit.total <= 1 ? 0.5 : Math.min(visit.count / (visit.total - 1), 1);
  visit.count += 1;
  const known = routePos(state, visit.storeId, productId); // geleerd, plek of afdeling
  const pos = known >= UNKNOWN_POS ? rank : (1 - LEARN_WEIGHT) * known + LEARN_WEIGHT * rank;
  return upsertPlacement(state, visit.storeId, productId, { pos }, t);
}

// ---------- Samenvoegen ----------
// Per record wint de nieuwste `updatedAt`. Bij gelijke tijd wint de
// inhoudelijk "grootste" JSON, zodat beide kanten hetzelfde resultaat krijgen.

function pick(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

// Eerste koppeling van een apparaat: wat hier zelf is aangemaakt (andere id)
// maar dezelfde naam heeft als iets in de gedeelde lijst, wordt dat ene record.
// Melk = Melk (hoofdletters/spaties maken niet uit), Jumbo = Jumbo: de versie
// uit de gedeelde lijst blijft; lijstregels en gangpadplekken gaan mee, een
// dubbele open lijstregel vervalt. Geeft { state, only } met wat daarna nog
// alleen op dit apparaat staat (namen van artikelen en winkels).
export function alignNames(local, remote, t = Date.now()) {
  const s = structuredClone(local);
  const byName = (coll) => new Map(live(coll).map((r) => [norm(r.name), r.id]));
  const rProducts = byName(remote.products || {});
  const rStores = byName(remote.stores || {});
  const remoteHas = (coll, id) => !!(remote[coll] || {})[id];

  // Winkels: de gedeelde winkel (met zijn gangpaden) blijft.
  for (const st of live(s.stores)) {
    const rid = rStores.get(norm(st.name));
    if (!rid || rid === st.id || remoteHas('stores', st.id)) continue;
    delete s.stores[st.id];
    for (const [k, p] of Object.entries(s.placement)) if (p.storeId === st.id) delete s.placement[k];
  }
  // Artikelen.
  for (const p of live(s.products)) {
    const rid = rProducts.get(norm(p.name));
    if (!rid || rid === p.id || remoteHas('products', p.id)) continue;
    const openRemote = live(remote.list || {}).some((i) => i.productId === rid && !i.checked);
    for (const [id, i] of Object.entries(s.list)) {
      if (i.productId !== p.id || remoteHas('list', id)) continue;
      if (openRemote && !i.checked && !i.deleted) delete s.list[id];   // staat er al op
      else s.list[id] = { ...i, productId: rid, updatedAt: t };
    }
    for (const [k, pl] of Object.entries(s.placement)) {
      if (pl.productId !== p.id) continue;
      delete s.placement[k];
      const nk = pkey(pl.storeId, rid);
      if (!(remote.placement || {})[nk] && !s.placement[nk]) s.placement[nk] = { ...pl, productId: rid, updatedAt: t };
    }
    delete s.products[p.id];
  }
  const only = {
    products: live(s.products).filter((p) => !remoteHas('products', p.id)).map((p) => p.name),
    stores: live(s.stores).filter((x) => !remoteHas('stores', x.id)).map((x) => x.name),
  };
  return { state: s, only };
}

export function merge(a, b) {
  const out = newState();
  for (const coll of ['products', 'stores', 'list', 'placement']) {
    const keys = new Set([...Object.keys(a[coll] || {}), ...Object.keys(b[coll] || {})]);
    for (const k of keys) out[coll][k] = structuredClone(pick(a[coll]?.[k], b[coll]?.[k]));
  }
  return out;
}
