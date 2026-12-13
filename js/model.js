// Padvinker - datamodel, routevolgorde, leren en samenvoegen.
// Pure functies zonder DOM of opslag, zodat ze los te testen zijn
// (in de browser én met `node --test`).
//
// Elke verzameling is een object { id: record }. Elk record heeft
// `updatedAt` (ms) en eventueel `deleted: true` (een "verwijderd"-markering).
// Zo kunnen twee versies per record worden samengevoegd (zie merge()).
//
// ---------- Woordenlijst ----------
// product    Iets wat je koopt: { name, cat, imageId, useCount, qtyHistory, … }.
// cat        Categorie-id van een product, uit de vaste lijst in categories.js
//            (bijv. 'zuivel'). Nooit vrije tekst. 'anders' = nog niet ingedeeld.
// store      Een winkel: { name, spots, catSpot }.
// spot       Een plek in een winkel: een gangpad, maar ook de kassa, de slagerij
//            of een koelwand. In de UI heet dit "Plek"; de gebruiker kiest de naam
//            ("Gangpad 7", "Bij het bier"). store.spots staat in looproute-volgorde.
// catSpot    Per winkel: categorie → hooguit één spot ({ zuivel: spotId }).
// placement  Per (winkel, product): { spotId, pos }.
//            spotId = eigen plek van dit product (uitzondering op de categorie).
//            pos    = geleerde positie in de route, 0..1, uit de volgorde van afvinken.
//
// ---------- De keten ----------
//   product → cat → catSpot → spot → positie in de lijst
// De positie wordt niet opgeslagen maar bij het tonen berekend (routeInfo):
// geleerde pos, dan eigen spot, dan de spot van de categorie, enz.
//
// ---------- Schema-versies ----------
// 1: product.dept (vrije tekst), store.deptSpots { afdeling: [spotId, …] }.
// 2: product.cat (vaste id), store.catSpot { cat: spotId }. Zie normalizeState().
import { OTHER, CATEGORIES, category } from './categories.js';

export const SCHEMA_VERSION = 2;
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

// ---------- Schrijfwijzes gelijktrekken ----------
// fold(): tekst zo omzetten dat gangbare varianten gelijk worden:
// - hoofdletters en spaties aan begin/eind maken niet uit;
// - accenten weg: "Crème fraîche" → "creme fraiche", "Hüttenkäse" → "huttenkase"
//   (NFD splitst een letter met accent in letter + los accentteken; die tekens
//   (Unicode-categorie M) halen we weg);
// - apostrofs weg, ook de "krul": "pinda's" / "pinda’s" / "pindas" → "pindas";
// - streepjes en meerdere spaties worden één spatie: "wc-papier" → "wc papier".
// Gebruikt voor zoeken en voor het vergelijken van namen. Nooit voor weergave.
export function fold(s) {
  return (s || '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLocaleLowerCase('nl')
    .replace(/['’‘`´]/g, '')
    .replace(/[\s\-–—_]+/g, ' ')
    .trim();
}

// Zelfde als fold(), maar ook zonder spaties: "wc papier", "wc-papier" en
// "wcpapier" geven allemaal "wcpapier". Voor "is dit dezelfde naam?".
export const compact = (s) => fold(s).replace(/ /g, '');

// norm() is de oude naam; die blijft bestaan omdat veel code hem gebruikt.
export const norm = fold;

// Eerste letter een hoofdletter (Nederlands: "ij" wordt "IJ"); de rest blijft zoals getypt.
export function capFirst(s) {
  s = (s || '').trim().replace(/\s+/g, ' ');
  if (/^ij/i.test(s)) return 'IJ' + s.slice(2);
  return s.charAt(0).toLocaleUpperCase('nl') + s.slice(1);
}

// ---------- Producten ----------

// Nieuw product. Bestaat de naam al (zie findProductByName), dan krijg je dat
// product terug en verandert er niets. cat moet een id uit categories.js zijn;
// een lege of onbekende id wordt 'anders' (nog niet ingedeeld).
export function addProduct(state, { name, cat = OTHER, imageId = null }, t = Date.now()) {
  const existing = findProductByName(state, name);
  if (existing) return existing;
  const p = { id: uid(), name: capFirst(name), cat: category(cat).id, imageId, updatedAt: t };
  state.products[p.id] = p;
  return p;
}

// Product wijzigen. name krijgt een hoofdletter; cat wordt gecontroleerd
// zoals bij addProduct (onbekend → 'anders').
export function updateProduct(state, id, changes, t = Date.now()) {
  const p = state.products[id];
  if (!p) return null;
  if (changes.name != null) changes = { ...changes, name: capFirst(changes.name) };
  if (changes.cat !== undefined) changes = { ...changes, cat: category(changes.cat).id };
  Object.assign(p, changes, { updatedAt: t });
  return p;
}

export function deleteProduct(state, id, t = Date.now()) {
  const p = state.products[id];
  if (p) Object.assign(p, { deleted: true, updatedAt: t });
}

// Product met dezelfde naam. "Dezelfde naam" = gelijk na compact(): hoofdletters,
// accenten, apostrofs, streepjes en spaties maken niet uit ("Crème fraîche" =
// "creme fraiche", "WC-papier" = "wcpapier"). Meervoud telt hier NIET:
// "Ui" en "Uien" blijven twee producten.
export function findProductByName(state, name) {
  const n = compact(name);
  return live(state.products).find((p) => compact(p.name) === n) || null;
}

// ---------- Zoeken ----------
// rankMatches: treffers in deze volgorde (binnen een groep op naam):
//   0 exact          "melk" → "Melk"
//   0.5 alias exact  "toiletpapier" → "Wc-papier" (vóór "Vochtig toiletpapier")
//   1 begint met     "mel" → "Melkchocolade"; ook zonder spaties: "wcpap" → "Wc-papier"
//   2 woordbegin     "ui" → "Rode uien" (een later woord begint ermee)
//   2.5 alias        "spa r" → "Bruisend water" (alias begint ermee, of een woord ervan)
// Aliassen alleen met aliasesOf (de catalogus).
//   3 meervoud       "tomaten" → "Tomaat", "appel" → "Appels" (zie stem())
//   4 midden in een woord, vanaf 3 letters: "kool" → "Bloemkool"
// Alles na fold(), dus accenten en apostrofs maken niet uit. Meervoud geldt
// alleen voor vinden, niet voor "is dit hetzelfde product" (findProductByName).
export function rankMatches(items, query, nameOf = (x) => x.name, aliasesOf = null) {
  const q = fold(query);
  if (!q) return [...items];
  const qc = q.replace(/ /g, '');
  const qs = q.split(' ').map(stem);
  const words = (s) => s.split(/[\s()/,.]+/);
  const aliases = (x) => (aliasesOf ? aliasesOf(x) || [] : []).map(fold);
  const aliasExact = (x) => aliases(x).some((f) => f.replace(/ /g, '') === qc);
  const aliasHit = (x) => aliases(x).some((f) => f.startsWith(q) || words(f).some((w) => w.startsWith(q)));
  const score = (x) => {
    const n = fold(nameOf(x));
    if (n === q || n.replace(/ /g, '') === qc) return 0;
    if (aliasExact(x)) return 0.5;
    if (n.startsWith(q) || n.replace(/ /g, '').startsWith(qc)) return 1;
    const ws = words(n);
    if (ws.some((w) => w.startsWith(q))) return 2;
    if (aliasHit(x)) return 2.5;
    if (sameStems(ws.map(stem), qs)) return 3;
    if (q.length >= 3 && n.includes(q)) return 4;
    return -1;
  };
  return items
    .map((x) => [score(x), x])
    .filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || nameOf(a[1]).localeCompare(nameOf(b[1]), 'nl'))
    .map(([, x]) => x);
}

// Lichte Nederlandse "stam" van één woord (al gefold), alleen om enkelvoud en
// meervoud bij elkaar te vinden. Geen echte taalkunde:
// - uitgang weg: -'s/-s (na 3+ letters), -en (na 2+ letters: uien → ui);
// - dubbele klinkers enkel maken (tomaat → tomat, tomaten → tomat;
//   boon → bon, bonen → bon) en een dubbele medeklinker aan het eind
//   (kippen → kipp → kip).
// Uitzonderingen (ei → eieren) vindt dit niet; dat mag.
export function stem(w) {
  if (w.length > 3 && w.endsWith('en')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);
  return w.replace(/([aeou])\1/g, '$1').replace(/([^aeiou])\1$/, '$1');
}
// Komen de stammen van de zoekwoorden (qs) achter elkaar voor in de naam (ns)?
// Gelijk, geen begin: een korte stam ("kaas" → "ka") zou anders "Karnemelk" vinden.
function sameStems(ns, qs) {
  for (let i = 0; i + qs.length <= ns.length; i++) {
    if (qs.every((w, j) => ns[i + j] === w)) return true;
  }
  return false;
}

// Tikfouten: alleen gebruiken als rankMatches niets vindt. Een naam (of een
// woord in de naam) die op één letter na gelijk is aan de zoekterm: één letter
// anders, erbij, eraf of twee buren omgewisseld. Alleen bij zoektermen van 5
// letters of meer, anders zijn er te veel toevallige treffers.
// Voor "Bedoelde je …?".
export function spellingMatches(items, query, nameOf = (x) => x.name) {
  const q = fold(query);
  if (q.replace(/ /g, '').length < 5) return [];
  return items.filter((x) => {
    const n = fold(nameOf(x));
    return oneEditApart(n, q) || n.split(' ').some((w) => w.length >= 5 && oneEditApart(w, q));
  }).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'nl'));
}

function oneEditApart(a, b) {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;                    // één letter anders
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // omgewisseld
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);                            // letter erbij/eraf
}

// "melk, brood,kaas" → ['melk', 'brood', 'kaas']: om meerdere artikelen in één
// keer toe te voegen. Ook een puntkomma telt als scheiding; lege delen vallen weg.
export function splitNames(text) {
  return (text || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
}

export function searchProducts(state, query) {
  return rankMatches(live(state.products), query);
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
// store = { id, name, spots: [{ id, name }] in looproute-volgorde,
//           catSpot: { cat: spotId }, updatedAt }
// Een categorie hoort per winkel bij hooguit één spot. Ligt ze op twee plekken,
// dan is één onthouden genoeg: daar vind je het product altijd. Ligt één product
// ergens anders, dan krijgt dat product een eigen spot (placement.spotId).

export function addStore(state, name, t = Date.now()) {
  const s = { id: uid(), name: capFirst(name), spots: [], catSpot: {}, updatedAt: t };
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

// Spot een stap naar voren/achteren (delta -1/+1) of naar een plaats (slepen).
// Een geleerde pos is absoluut (0..1) en schuift niet mee met de spot. Daarom
// wissen we pos van producten in de spots die van plaats veranderen: die volgen
// dan de nieuwe volgorde en leren opnieuw (zie clearPosInSpots).
export function moveSpot(state, storeId, spotId, delta, t = Date.now()) {
  const spots = state.stores[storeId].spots;
  const i = spots.findIndex((x) => x.id === spotId);
  const j = i + delta;
  if (i >= 0 && j >= 0 && j < spots.length) moveSpotTo(state, storeId, spotId, j, t);
}

export function moveSpotTo(state, storeId, spotId, index, t = Date.now()) {
  const before = state.stores[storeId].spots;
  const spots = [...before];
  const i = spots.findIndex((x) => x.id === spotId);
  const j = Math.max(0, Math.min(index, spots.length - 1));
  if (i < 0 || i === j) return;
  spots.splice(j, 0, ...spots.splice(i, 1));
  const moved = spots.filter((x, k) => before[k].id !== x.id).map((x) => x.id);
  updateStore(state, storeId, { spots }, t);
  clearPosInSpots(state, storeId, new Set(moved), t);
}

// pos wissen van producten die (eigen spot, of anders via hun categorie)
// in een van deze spots liggen.
function clearPosInSpots(state, storeId, spotIds, t) {
  const store = state.stores[storeId];
  for (const pl of live(state.placement)) {
    if (pl.storeId !== storeId || pl.pos == null) continue;
    const product = state.products[pl.productId];
    const own = pl.spotId && hasSpot(store, pl.spotId) ? pl.spotId : null;
    const spot = own || (product && store.catSpot[product.cat]);
    if (spot && spotIds.has(spot)) upsertPlacement(state, storeId, pl.productId, { pos: null }, t);
  }
}

const hasSpot = (store, spotId) => store.spots.some((x) => x.id === spotId);

// Categorie aan een spot koppelen (spotId) of loskoppelen (null).
// Hoort de categorie al bij een andere spot, dan verhuist ze.
export function setCatSpot(state, storeId, cat, spotId, t = Date.now()) {
  const catSpot = { ...state.stores[storeId].catSpot };
  if (spotId) catSpot[cat] = spotId;
  else delete catSpot[cat];
  updateStore(state, storeId, { catSpot }, t);
}

// Tik op een categorie-chip bij een spot: aan als hij er nog niet bij hoorde
// (ook als hij bij een andere spot hoorde: dan verhuist hij), anders uit.
export function toggleCatSpot(state, storeId, cat, spotId, t = Date.now()) {
  const cur = state.stores[storeId].catSpot[cat];
  setCatSpot(state, storeId, cat, cur === spotId ? null : spotId, t);
}

// Winkel of plek op naam (schrijfwijze maakt niet uit); anders aanmaken.
export function findOrAddStore(state, name, t = Date.now()) {
  return live(state.stores).find((s) => compact(s.name) === compact(name)) || addStore(state, name, t);
}
export function findOrAddSpot(state, storeId, name, t = Date.now()) {
  return state.stores[storeId].spots.find((x) => compact(x.name) === compact(name)) || addSpot(state, storeId, name, t);
}

export function renameSpot(state, storeId, spotId, name, t = Date.now()) {
  const spots = state.stores[storeId].spots.map((x) => (x.id === spotId ? { ...x, name: capFirst(name) } : x));
  updateStore(state, storeId, { spots }, t);
}

// Spot weghalen: categorieën op deze spot worden losgekoppeld, producten met
// deze eigen spot vallen terug op hun categorie (of op wat geleerd is).
export function removeSpot(state, storeId, spotId, t = Date.now()) {
  const s = state.stores[storeId];
  const catSpot = Object.fromEntries(Object.entries(s.catSpot).filter(([, id]) => id !== spotId));
  updateStore(state, storeId, { spots: s.spots.filter((x) => x.id !== spotId), catSpot }, t);
  for (const pl of live(state.placement)) {
    if (pl.storeId === storeId && pl.spotId === spotId) upsertPlacement(state, storeId, pl.productId, { spotId: null }, t);
  }
}

export function deleteStore(state, storeId, t = Date.now()) {
  updateStore(state, storeId, { deleted: true }, t);
}

// Categorieën (id's) die aan deze spot gekoppeld zijn, in routevolgorde.
export function spotCats(store, spotId) {
  return CATEGORIES.filter((c) => store.catSpot[c.id] === spotId).map((c) => c.id);
}

// Naam van de spot die we voor een product in deze winkel kennen (voor weergave):
// eigen spot, anders die van de categorie. Leeg als er geen is.
export function spotLabel(state, storeId, productId) {
  const { spotId } = routeInfo(state, storeId, productId);
  return state.stores[storeId]?.spots.find((x) => x.id === spotId)?.name || '';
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

// Zelf een spot kiezen (of null = geen eigen spot) wist de geleerde pos.
// Reden: pos gaat vóór spotId (zie routeInfo); een oude pos zou de keuze dus
// verbergen. Daarna begint het leren opnieuw vanaf het midden van die spot.
export function setProductSpot(state, storeId, productId, spotId, t = Date.now()) {
  return upsertPlacement(state, storeId, productId, { spotId, pos: null }, t);
}

// Positie van een spot in de route, in 0..1: spot i van n → (i + 0,5) / n.
function spotPos(store, spotId) {
  const i = store.spots.findIndex((x) => x.id === spotId);
  return i < 0 ? null : (i + 0.5) / store.spots.length;
}

// Standaardpositie van een categorie in 0..1, uit `route` in categories.js:
// zelfde formule als spotPos, over de echte categorieën in routevolgorde.
const ROUTE = CATEGORIES.filter((c) => c.id !== OTHER).sort((a, b) => a.route - b.route);
function defaultPos(cat) {
  const i = ROUTE.findIndex((c) => c.id === cat);
  return i < 0 ? null : (i + 0.5) / ROUTE.length;
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Geleerde volgorde van één winkel wissen: alleen de geleerde posities; eigen
// spots per product en de koppeling categorie → spot blijven.
export function learnedCount(state, storeId) {
  return live(state.placement).filter((p) => p.storeId === storeId && p.pos != null).length;
}
export function clearLearned(state, storeId, t = Date.now()) {
  for (const p of Object.values(state.placement)) {
    if (p.storeId === storeId && p.pos != null) Object.assign(p, { pos: null, updatedAt: t });
  }
}

// ---------- Positie in de winkel: routeInfo ----------
// Geeft { pos, source, spotId } voor een product in een winkel.
// pos     sorteersleutel (0..1; UNKNOWN_POS = onderaan).
// source  waar pos vandaan komt; de UI maakt hier het label van:
//   1 'learned'    geleerde placement.pos (uit afvinken)
//   2 'own'        eigen spot van dit product (placement.spotId)
//   3 'cat'        spot van de categorie in deze winkel (store.catSpot[cat])
//   4 'catLearned' mediaan van de geleerde pos van andere producten met dezelfde
//                  categorie in deze winkel. Mediaan, geen gemiddelde: één of twee
//                  uitschieters trekken hem nauwelijks scheef. Wordt berekend,
//                  niet opgeslagen, dus geen sync-conflict.
//   5 'default'    standaardroute van de categorie (schatting uit categories.js)
//   6 'other'      cat = 'anders' (nog niet ingedeeld): onderaan
// spotId  de bekende spot (eigen, anders die van de categorie) of null.
//         Ook bij 'learned': dan is het de spot die de gebruiker heeft gekozen;
//         we leiden geen spot af uit pos (dat zou een gok zijn).
export function routeInfo(state, storeId, productId) {
  const store = state.stores[storeId];
  const product = state.products[productId];
  if (!store || !product) return { pos: UNKNOWN_POS, source: 'other', spotId: null };
  const pl = getPlacement(state, storeId, productId);
  const own = pl?.spotId && hasSpot(store, pl.spotId) ? pl.spotId : null;
  const viaCat = hasSpot(store, store.catSpot[product.cat]) ? store.catSpot[product.cat] : null;
  const spotId = own || viaCat;

  if (pl?.pos != null) return { pos: pl.pos, source: 'learned', spotId };
  if (own) return { pos: spotPos(store, own), source: 'own', spotId };
  if (viaCat) return { pos: spotPos(store, viaCat), source: 'cat', spotId };
  if (product.cat === OTHER) return { pos: UNKNOWN_POS, source: 'other', spotId: null };
  const known = live(state.placement)
    .filter((p) => p.storeId === storeId && p.pos != null && p.productId !== productId)
    .filter((p) => { const q = state.products[p.productId]; return q && !q.deleted && q.cat === product.cat; })
    .map((p) => p.pos);
  if (known.length) return { pos: median(known), source: 'catLearned', spotId: null };
  return { pos: defaultPos(product.cat) ?? UNKNOWN_POS, source: 'default', spotId: null };
}

// Tekst voor de plek van een product (UI: tekst met een pin), uit routeInfo.
// Alleen wat routeInfo echt weet; geen gok. known = false bij "nog onbekend",
// zodat de UI dat minder nadrukkelijk kan tonen.
//   learned     naam van de gekozen spot, anders "geleerd"
//   own         naam van de eigen spot
//   cat         naam van de spot + " (via categorie)"
//   catLearned  "geleerd via categorie"
//   default / other  "nog onbekend"
export function placeText(state, storeId, productId) {
  const { source, spotId } = routeInfo(state, storeId, productId);
  const name = state.stores[storeId]?.spots.find((x) => x.id === spotId)?.name;
  switch (source) {
    case 'learned': return { text: name || 'geleerd', known: true };
    case 'own': return { text: name, known: true };
    case 'cat': return { text: `${name} (via categorie)`, known: true };
    case 'catLearned': return { text: 'geleerd via categorie', known: true };
    default: return { text: 'nog onbekend', known: false };
  }
}

export function routePos(state, storeId, productId) {
  return routeInfo(state, storeId, productId).pos;
}

export function sortForStore(state, storeId, items) {
  const pos = new Map(items.map((i) => [i.productId, routePos(state, storeId, i.productId)]));
  return [...items].sort((a, b) =>
    pos.get(a.productId) - pos.get(b.productId) ||
    a.product.name.localeCompare(b.product.name, 'nl'));
}

// ---------- Plekken leren in de winkel (manier B) ----------
// Je loopt door de winkel en geeft aan bij welke plek je bent; wat je afvinkt,
// krijgt die plek. Regels (zelfde als bij importeren met plek-koppen):
// - de categorie heeft in deze winkel nog geen plek → de categorie komt hier
//   (het product volgt dan zijn categorie; een eigen plek vervalt);
// - de categorie ligt al hier → niets nieuws (een afwijkende eigen plek vervalt);
// - de categorie ligt elders, of het product is nog niet ingedeeld → alleen dit
//   product krijgt deze plek (uitzondering).
// Geeft een record terug om het ongedaan te maken (undoAssign); null als er
// niets te doen viel.
export function assignSpot(state, storeId, productId, spotId, t = Date.now()) {
  const store = state.stores[storeId];
  const product = state.products[productId];
  if (!store || !product || !hasSpot(store, spotId)) return null;
  const pl = getPlacement(state, storeId, productId);
  const rec = { storeId, productId, spotId, cat: product.cat, catSet: false,
    oldCatSpot: store.catSpot[product.cat] ?? null, oldOwn: pl?.spotId ?? null, oldPos: pl?.pos ?? null };
  const catAt = hasSpot(store, store.catSpot[product.cat]) ? store.catSpot[product.cat] : null;
  if (product.cat !== OTHER && !catAt) {
    setCatSpot(state, storeId, product.cat, spotId, t);
    rec.catSet = true;
    if (rec.oldOwn) setProductSpot(state, storeId, productId, null, t);
  } else if (catAt === spotId) {
    if (rec.oldOwn && rec.oldOwn !== spotId) setProductSpot(state, storeId, productId, null, t);
  } else if (rec.oldOwn !== spotId) {
    setProductSpot(state, storeId, productId, spotId, t);
  }
  return rec;
}

// Eén toewijzing terugdraaien: eigen plek en geleerde pos zoals ze waren, en de
// categorie terug naar haar oude plek als assignSpot die had gezet.
// Meerdere records: in omgekeerde volgorde terugdraaien (undoAssigns).
export function undoAssign(state, rec, t = Date.now()) {
  if (!rec) return;
  if (rec.catSet) setCatSpot(state, rec.storeId, rec.cat, rec.oldCatSpot, t);
  upsertPlacement(state, rec.storeId, rec.productId, { spotId: rec.oldOwn, pos: rec.oldPos }, t);
}
export function undoAssigns(state, recs, t = Date.now()) {
  undoAssignsExcept(state, recs, new Set(), t);
}

// Een deel terugdraaien (samenvatting bij Klaar: de gebruiker vinkt uit wat niet
// klopt). keepIds = productIds die blijven zoals ze nu zijn.
// - Een categorie gaat alleen terug naar haar oude plek als geen behouden product
//   daar via die categorie ligt (laatste plek van het product = plek van de categorie).
// - Blijft de categorie op een andere plek dan bij het begin van het bezoek, dan
//   krijgt een uitgevinkt product de plek van toen als eigen plek. Lag de
//   categorie toen nog nergens, dan volgt het product de categorie (meer weten we niet).
// Twee rondes: eerst de categorieën, dan de producten (die kijken naar de uitkomst).
export function undoAssignsExcept(state, recs, keepIds, t = Date.now()) {
  const last = new Map(recs.filter((r) => r.productId).map((r) => [r.productId, r]));
  const catAt = (rec) => state.stores[rec.storeId]?.catSpot[rec.cat] ?? null;
  const needed = (rec) => [...last.values()].some((r) => keepIds.has(r.productId) && r.cat === rec.cat && r.spotId === catAt(rec));
  const catStart = new Map(); // categorie → plek bij het begin van het bezoek
  for (const r of recs) if (!catStart.has(r.cat)) catStart.set(r.cat, r.oldCatSpot ?? null);
  const undone = [...recs].reverse().filter((r) => !(r.productId && keepIds.has(r.productId)));
  for (const rec of undone) {
    if (rec.catSet && !needed(rec)) setCatSpot(state, rec.storeId, rec.cat, rec.oldCatSpot, t);
  }
  for (const rec of undone) {
    if (!rec.productId) continue;
    const was = catStart.get(rec.cat);
    const own = rec.oldOwn ?? (catAt(rec) !== was ? was : null);
    upsertPlacement(state, rec.storeId, rec.productId, { spotId: own, pos: rec.oldPos }, t);
  }
}

// ---------- Leren uit de afvinkvolgorde ----------
// Een bezoek begint bij het openen van de winkelweergave. `total` = aantal
// open items op dat moment. Elk afvinken telt als rang 0..1 in dat bezoek.

export function startVisit(storeId, total) {
  return { storeId, total: Math.max(total, 1), count: 0 };
}

// Nieuwe pos = 0,7 × wat we wisten + 0,3 × rang. "Wat we wisten" telt alleen als
// het iets over deze winkel zegt (geleerd, eigen spot, spot of mediaan van de
// categorie). Een standaardroute is een gok: dan geldt de eerste waarneming.
// spotId (optioneel): de plek waar de gebruiker zegt te zijn (plekken vastleggen).
// Dan blijft de nieuwe pos binnen die plek: spot i van n = [i/n, (i+1)/n].
// Anders zou de rang in de afvinkvolgorde hem naar een andere plek trekken.
export function learnCheck(state, visit, productId, t = Date.now(), spotId = null) {
  const rank = visit.total <= 1 ? 0.5 : Math.min(visit.count / (visit.total - 1), 1);
  visit.count += 1;
  const { pos: known, source } = routeInfo(state, visit.storeId, productId);
  const guess = source === 'default' || source === 'other';
  let pos = guess ? rank : (1 - LEARN_WEIGHT) * known + LEARN_WEIGHT * rank;
  const store = state.stores[visit.storeId];
  const i = spotId && store ? store.spots.findIndex((x) => x.id === spotId) : -1;
  if (i >= 0) {
    const n = store.spots.length;
    pos = Math.min(Math.max(pos, i / n), (i + 1) / n);
  }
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

// ---------- Oude data omzetten (schema 1 → 2) ----------
// Maakt van elke opgeslagen of gedeelde state een geldige state van schema 2.
// Wordt aangeroepen bij het laden en vóór elke merge (sync), op elk apparaat.
// - Geen bruikbare state → een lege state.
// - product.dept (vrije tekst) verdwijnt. Een product zonder geldige cat krijgt
//   catOf(naam): de opzoekfunctie wordt meegegeven (meestal uit catalog.js),
//   omdat model.js catalog.js niet zelf mag importeren (catalog.js importeert
//   model.js al; een kringverwijzing breekt het laden). Zonder catOf: 'anders'.
// - store.deptSpots verdwijnt; elke winkel krijgt catSpot (leeg als die er niet is).
//   Bestaande spots en placement blijven staan.
// - updatedAt verandert NIET: dit is geen wijziging door de gebruiker. Omdat elk
//   apparaat dezelfde omzetting doet, komen de records na merge() toch gelijk uit.
// Idempotent: twee keer toepassen geeft hetzelfde als één keer.
export function normalizeState(s, catOf = () => OTHER) {
  if (!s || typeof s !== 'object' || !s.products) return newState();
  const out = structuredClone(s);
  for (const coll of ['products', 'stores', 'list', 'placement']) out[coll] = out[coll] || {};
  for (const p of Object.values(out.products)) {
    const known = p.cat && category(p.cat).id === p.cat;
    if (!known) p.cat = category(catOf(p.name)).id;
    delete p.dept;
  }
  for (const st of Object.values(out.stores)) {
    st.catSpot = st.catSpot || {};
    delete st.deptSpots;
  }
  out.schema = SCHEMA_VERSION;
  return out;
}

export function merge(a, b) {
  const out = newState();
  for (const coll of ['products', 'stores', 'list', 'placement']) {
    const keys = new Set([...Object.keys(a[coll] || {}), ...Object.keys(b[coll] || {})]);
    for (const k of keys) out[coll][k] = structuredClone(pick(a[coll]?.[k], b[coll]?.[k]));
  }
  return out;
}
