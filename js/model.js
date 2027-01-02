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
// cat        Categorie van een product, uit de vaste lijst in categories.js
//            (bijv. 'zuivel'). Komt van het product uit de Productgids
//            (catalog.js) met dezelfde naam, of waar het op lijkt (like); de
//            gebruiker kan hem in Wijzigen zelf kiezen. Dient voor de gok en de
//            standaardvolgorde. 'anders' = onbekend.
// like       (optioneel) naam van het product uit de Productgids waar dit
//            product op lijkt: "Page toiletpapier" → "Wc-papier". Alleen als de
//            gebruiker zijn eigen naam houdt. Telt mee bij "lijkt op" (plek).
// gid        (optioneel) naam van het artikel uit de Productgids (catalog.js) dat dit
//            product IS. Zo'n "gidsproduct" heeft naam, categorie en plaatje uit de
//            gids; wat de gebruiker aanpast (andere omschrijving = name, foto) is de
//            laag erover. Per gidsartikel is er hooguit één product (findGidsProduct).
//            Zonder gid is het een eigen product; dat heeft meestal een like.
// bought     (optioneel, v1.20.0) aankooplogboek: de laatste 20 dagen waarop het product
//            gekocht is, als 'JJJJ-MM-DD', oudste eerst, elke dag één keer. Producten met
//            dezelfde dag zijn samen gekocht. Gebruikt voor "nog in huis?" (stock.js), later
//            voor "vaak samen gekocht". Oude versies laten het veld gewoon staan.
// tipDays    (optioneel, v1.23.0) tot zoveel dagen na aankoop doet Padvinker suggesties met
//            dit product, gekozen door de gebruiker. 0 = nooit. Ontbreekt het veld, dan geldt
//            de schatting in stock.js. Het is een drempel, geen houdbaarheid.
// out        (optioneel, v1.23.0) true = de gebruiker zei "Op": geen vraag en geen voorstel
//            meer tot de volgende aankoop (finishShopping haalt het weg).
// noTip      (optioneel, v1.23.0) true = voorstel in de strook weggetikt met ✕. Gaat weg zodra
//            het product weer op de lijst komt (addToList).
// home       (optioneel, v1.21.0) "Altijd in huis": true of false, gekozen door de gebruiker.
//            Bij een recept staat het vinkje van zo'n product uit. Ontbreekt het veld, dan
//            geldt de standaard: zout, peper, olie en water wel, de rest niet (recipe.js, isHome).
// aka        (optioneel, v1.24.0) "Ook bekend als": andere namen voor dit product, bijv.
//            ['IJsbergsla'] bij "IJsbergsla krop". Zo mag de gebruiker zijn eigen naam houden en
//            herkennen recepten, zoeken en Lijst plakken het toch. Een echte naam of gid van een
//            ander product gaat altijd voor. Een naam hoort bij hooguit één product (setAka).
// notAka     (optioneel, v1.24.0) namen waarvan de gebruiker zei dat het iets ánders is: bij een
//            recept vraagt Padvinker dat dan niet nog eens (recipe.js, akaQuestion).
// loose      (optioneel, v1.21.0) true = los item: een receptregel die letterlijk op de lijst
//            staat ("1 rode, gele en groene paprika"). Doet gewoon mee met afvinken, route en
//            sync, maar niet in zoeken, Vaak gekocht, ⚙ → Producten en de karretjes.
// recipe     (v1.21.0) Een bewaard recept: { id, name, url, persons, items }. Zonder bereiding.
//            items = [{ text, name, qty, productId, on, doubt }]:
//              text       de regel zoals hij in het recept staat
//              name, qty  productnaam en winkelhoeveelheid (zie recipe.js)
//              productId  gekoppeld product, of null zolang het nog niet op de lijst stond
//              on         vinkje bij dit recept, onthouden voor de volgende keer
//              doubt      true = twijfelgeval, wordt een los item
// parts      (optioneel, v1.21.0) op een lijstregel: waar de hoeveelheid vandaan komt, zodra er
//            een recept meedoet. [{ recipeId, name, qty, text }]:
//              recipeId  recept, of null = zelf toegevoegd (hooguit één, vooraan)
//              name      naam van het recept op dat moment
//              qty       hoeveelheid van dit deel ('' bij keukenmaten)
//              text      de receptregel, zodat die zichtbaar blijft als het recept weg is
//            item.qty is de som (sumQty), tenzij de gebruiker zelf iets anders typte.
// todo, notDup (oud: Nakijken en Dubbele producten bestaan niet meer; migrateGids
//            haalt ze weg)
// store      Een winkel: { name, spots }. (catSpot: alleen nog in oude data, zie schema 3.)
// spot       Een plek in een winkel: een gangpad, maar ook de kassa, de slagerij
//            of een koelwand. In de UI heet dit "Plek"; de gebruiker kiest de naam
//            ("Gangpad 7", "Bij het bier"). store.spots staat in looproute-volgorde.
// placement  Per (winkel, product): { spotId, pos }.
//            spotId = eigen plek van dit product in deze winkel.
//            pos    = geleerde positie in de route, 0..1, uit de volgorde van afvinken.
//
// ---------- De keten ----------
//   product → plek (spot) per winkel → positie in de lijst
// De positie wordt niet opgeslagen maar bij het tonen berekend (routeInfo):
// geleerde pos, dan eigen plek, dan een gok (lijkt op een ander product, soort).
//
// ---------- Schema-versies ----------
// 1: product.dept (vrije tekst), store.deptSpots { afdeling: [spotId, …] }.
// 2: product.cat (vaste id), store.catSpot { cat: spotId }. Zie normalizeState().
// 3: catSpot omgezet naar eigen plekken per product (placement.spotId); catSpot leeg.
// 4: recepten (recipes). Oudere versies kennen die verzameling niet en zouden hem weggooien.
// Verhoog SCHEMA_VERSION als oude versies nieuwe data verkeerd zouden lezen of
// terugschrijven. Een app die in de gedeelde lijst een hoger schema ziet dan hij
// kent, stuurt dan niets meer en vraagt om bij te werken (sync.js). Een extra
// veld dat oude versies gewoon laten staan (zoals product.todo) hoeft dat niet.
import { OTHER, CATEGORIES, category } from './categories.js';
import { sumQty } from './qty.js';

export const SCHEMA_VERSION = 4;
// Alle verzamelingen in de state. Komt er een bij, verhoog dan SCHEMA_VERSION.
export const COLLECTIONS = ['products', 'stores', 'list', 'placement', 'recipes'];
export const UNKNOWN_POS = 2; // onbekende plek: onderaan (posities liggen in 0..1)
const LEARN_WEIGHT = 0.3;     // nieuw = 0,7 * oud + 0,3 * rang

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function newState() {
  return { schema: SCHEMA_VERSION, resetAt: 0, products: {}, stores: {}, list: {}, placement: {}, recipes: {} };
}

// Opnieuw beginnen: lege state met een wismoment (resetAt, ms). Alles wat vóór
// of op dat moment is gewijzigd, valt bij merge() weg, ook uit een oude kopie op
// een ander toestel. Zo blijven er geen verwijderd-markeringen achter en wordt
// de database echt leeg.
export function resetState(t = Date.now()) {
  return { ...newState(), resetAt: t };
}

// Kopie terugzetten (Instellingen): de tekst van een gedownloade kopie (JSON van
// de state) wordt de nieuwe state. Werkt als Opnieuw beginnen met inhoud:
// - nieuw wismoment resetAt = t, zodat oude records overal wegvallen bij merge();
// - elk teruggezet record krijgt updatedAt = t + 1, zodat het dat wismoment
//   overleeft (ook als een ander toestel een nieuwere oude kopie heeft);
// - verwijderd-markeringen uit de kopie vallen weg.
// catOf: categorie-gok voor producten zonder geldige categorie (normalizeState).
// Geen geldige kopie → Error met een melding voor de gebruiker.
export function parseBackup(text) {
  let s;
  try { s = typeof text === 'string' ? JSON.parse(text) : text; } catch { s = null; }
  if (!s || typeof s !== 'object' || !s.products || typeof s.products !== 'object') {
    throw new Error('Dit is geen kopie van Padvinker. Kies het bestand dat je bij Kopie downloaden kreeg, of plak de hele inhoud.');
  }
  return s;
}
export function restoreState(text, t = Date.now(), catOf = () => OTHER, gids = null) {
  const src = normalizeState(parseBackup(text), catOf, gids);
  const out = resetState(t);
  for (const coll of COLLECTIONS) {
    for (const [k, r] of Object.entries(src[coll] || {})) {
      if (!r || r.deleted) continue;
      out[coll][k] = { ...r, updatedAt: t + 1 };
    }
  }
  return out;
}

const live = (coll) => Object.values(coll).filter((r) => !r.deleted);
// Producten die de gebruiker als product ziet: zonder losse items uit een recept.
const shown = (state) => live(state.products).filter((p) => !p.loose);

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
// like (optioneel): naam van het product uit de Productgids waar dit op lijkt
// (gekozen door de gebruiker bij importeren of toevoegen); cat komt daar dan vandaan.
export function addProduct(state, { name, cat = OTHER, imageId = null, like = '' }, t = Date.now()) {
  const existing = findProductByName(state, name);
  if (existing) return existing;
  // Was het een los item uit een recept? Dan wordt dat nu een gewoon product.
  const was = findLoose(state, name);
  if (was) {
    updateProduct(state, was.id, { cat, ...(like ? { like } : {}), ...(imageId ? { imageId } : {}) }, t);
    return makeProduct(state, was.id, t);
  }
  const p = { id: uid(), name: capFirst(name), cat: category(cat).id, imageId, updatedAt: t };
  if (like) p.like = like;
  state.products[p.id] = p;
  return p;
}

// ---------- Losse items uit een recept (product.loose) ----------
// Los item met precies deze tekst, of null.
export function findLoose(state, name) {
  const n = compact(name);
  return live(state.products).find((p) => p.loose && compact(p.name) === n) || null;
}

// Los item ophalen of maken. cat en like (optioneel) komen van een product waar de regel
// op lijkt: zo staat "1 rode, gele en groene paprika" toch bij de paprika's in de winkel.
export function addLoose(state, { name, cat = OTHER, like = '' }, t = Date.now()) {
  const had = findLoose(state, name);
  if (had) return had;
  const p = { id: uid(), name: capFirst(name), cat: category(cat).id, imageId: null, loose: true, updatedAt: t };
  if (like) p.like = like;
  state.products[p.id] = p;
  return p;
}

// "Maak er een eigen product van": het losse item doet voortaan overal mee.
export function makeProduct(state, id, t = Date.now()) {
  const p = state.products[id];
  if (!p) return null;
  delete p.loose;
  p.updatedAt = t;
  return p;
}

// Losse items opruimen die bij geen recept meer horen en niet op de lijst staan. Alleen
// bij het starten van de app, want dan kan er geen Terugzetten meer open staan.
// Geeft het aantal opgeruimde items.
export function cleanLoose(state, t = Date.now()) {
  const used = new Set(live(state.list).map((i) => i.productId));
  for (const r of live(state.recipes)) for (const i of r.items) used.add(i.productId);
  const old = live(state.products).filter((p) => p.loose && !used.has(p.id));
  for (const p of old) deleteProduct(state, p.id, t);
  return old.length;
}

// ---------- Recepten ----------
// Alle bewaarde recepten op naam (A–Z).
export function allRecipes(state) {
  return live(state.recipes).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

// Recept bewaren: nieuw (zonder id) of een bestaand recept wijzigen. Alleen bekende velden
// gaan mee, en alleen een link met http(s). Een leeg naamveld wordt "Recept".
export function saveRecipe(state, { id = null, name = '', url = '', persons = null, items = [] }, t = Date.now()) {
  const r = {
    id: id || uid(),
    name: capFirst(name) || 'Recept',
    url: /^https?:\/\//i.test(url || '') ? url : '',
    persons: persons > 0 ? Number(persons) : null,
    items: items.map((i) => ({ text: i.text || i.name, name: i.name, qty: i.qty || '', productId: i.productId || null, on: i.on !== false, ...(i.doubt ? { doubt: true } : {}), ...(i.apart ? { apart: true } : {}) })),
    updatedAt: t,
  };
  state.recipes[r.id] = r;
  return r;
}

// Eén ingrediënt wijzigen (vinkje, gekozen product): index in recipe.items.
export function updateRecipeItem(state, id, index, changes, t = Date.now()) {
  const r = state.recipes[id];
  if (!r?.items[index]) return null;
  Object.assign(r.items[index], changes);
  r.updatedAt = t;
  return r.items[index];
}

export function deleteRecipe(state, id, t = Date.now()) {
  const r = state.recipes[id];
  if (r) Object.assign(r, { deleted: true, updatedAt: t });
}

// Terugzetten na deleteRecipe.
export function restoreRecipe(state, id, t = Date.now()) {
  const r = state.recipes[id];
  if (!r) return null;
  delete r.deleted;
  r.updatedAt = t;
  return r;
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

// Product verwijderen, ook van het lijstje (Wijzigen → Product verwijderen,
// Weghalen op een kaart). Geeft de ids van de lijstregels die mee verdwenen,
// zodat restoreProduct ze kan terugzetten. Plekken en foto blijven bewaard.
export function removeProduct(state, id, t = Date.now()) {
  const items = live(state.list).filter((i) => i.productId === id).map((i) => i.id);
  for (const itemId of items) Object.assign(state.list[itemId], { deleted: true, updatedAt: t });
  deleteProduct(state, id, t);
  return items;
}

// Terugzetten na removeProduct: het product en zijn lijstregels weer levend.
export function restoreProduct(state, id, itemIds = [], t = Date.now()) {
  const p = state.products[id];
  if (!p) return null;
  delete p.deleted; p.updatedAt = t;
  for (const itemId of itemIds) {
    const i = state.list[itemId];
    if (i) { delete i.deleted; i.updatedAt = t; }
  }
  return p;
}

// Samenvoegen: keepId blijft (met zijn naam, categorie en lijkt op), dropId
// verdwijnt. Wat dropId had, gaat over naar keepId:
// - useCount ("× gekocht") wordt opgeteld;
// - bought (aankoopdagen) wordt samengevoegd;
// - foto: alleen als keepId er nog geen heeft;
// - lijstregels: verhuizen naar keepId; staat keepId al open op de lijst, dan
//   vervalt de open regel van dropId (anders twee keer hetzelfde op de lijst);
// - plekken per winkel: alleen voor winkels waar keepId nog geen plek heeft.
// - recepten: ingrediënten van dropId wijzen voortaan naar keepId;
// - home (altijd in huis) en tipDays: alleen als keepId daar zelf niets over heeft;
// - out en noTip: van het product dat het laatst gekocht is, want daar gaan ze over.
// add = true (knop Samenvoegen met…): staan beide op de lijst of beide in het mandje, dan
// tellen de hoeveelheden op: 3 kg + 1 kg = 4 kg.
// Geeft een record terug voor undoMerge (Terugzetten), of null.
export function mergeProducts(state, keepId, dropId, t = Date.now(), { add = false } = {}) {
  const keep = state.products[keepId];
  const drop = state.products[dropId];
  if (!keep || !drop || keepId === dropId) return null;
  const rec = { keepId, dropId, keepBefore: { useCount: keep.useCount || 0, imageId: keep.imageId ?? null }, keepItems: [], list: [], placements: [], recipes: [] };
  // Alleen als er dagen zijn: zo krijgt een product zonder logboek geen leeg veld.
  const days = joinDays(keep.bought, drop.bought);
  if (days.length) rec.keepBefore.bought = keep.bought || [];
  const keepOpen = live(state.list).find((i) => i.productId === keepId && !i.checked);
  const keepDone = add ? live(state.list).find((i) => i.productId === keepId && i.checked) : null;
  for (const i of live(state.list)) {
    if (i.productId !== dropId) continue;
    const mine = i.checked ? keepDone : keepOpen;
    if (add && mine) {
      rec.keepItems.push({ ...mine });
      updateItem(state, mine.id, { ...sumParts(mine, i), qty: sumQty([mine.qty, i.qty]) }, t);
      rec.list.push({ id: i.id, how: 'deleted' });
      Object.assign(i, { deleted: true, updatedAt: t });
    } else if (keepOpen && !i.checked) {
      // Hoort een van beide bij een recept, dan tellen ze op; anders vervalt deze regel.
      const parts = joinParts([keepOpen, i]);
      if (parts) {
        rec.keepItems.push({ ...keepOpen });
        updateItem(state, keepOpen.id, { parts, qty: sumQty(parts.map((p) => p.qty)) }, t);
      }
      rec.list.push({ id: i.id, how: 'deleted' });
      Object.assign(i, { deleted: true, updatedAt: t });
    } else {
      rec.list.push({ id: i.id, how: 'moved' });
      Object.assign(i, { productId: keepId, updatedAt: t });
    }
  }
  for (const pl of Object.values(state.placement)) {
    if (pl.productId !== dropId) continue;
    const k = pkey(pl.storeId, keepId);
    const cur = state.placement[k];
    if (cur && (cur.spotId || cur.pos != null)) continue; // keepId heeft hier al een plek
    rec.placements.push({ k, before: cur ? { ...cur } : null });
    state.placement[k] = { storeId: pl.storeId, productId: keepId, spotId: pl.spotId ?? null, pos: pl.pos ?? null, updatedAt: t };
  }
  for (const r of live(state.recipes || {})) {
    r.items.forEach((item, index) => {
      if (item.productId !== dropId) return;
      rec.recipes.push({ id: r.id, index });
      item.productId = keepId;
    });
    // Nooit ouder maken dan het was: bij het omzetten (migrateGids) kan t in het verleden liggen.
    if (rec.recipes.some((x) => x.id === r.id)) r.updatedAt = Math.max((r.updatedAt || 0) + 1, t);
  }
  // Velden die van dropId overgaan. Alleen wat echt verandert, zodat er geen lege velden komen.
  const over = {};
  for (const f of ['home', 'tipDays']) if (keep[f] === undefined && drop[f] !== undefined) over[f] = drop[f];
  if ((drop.bought?.at(-1) || '') > (keep.bought?.at(-1) || '')) {
    for (const f of ['out', 'noTip']) if (!!keep[f] !== !!drop[f]) over[f] = drop[f] ? true : undefined;
  }
  // Met de knop samengevoegd: onthoud de namen van het product dat verdwijnt, zodat een volgend
  // recept met die naam meteen goed gaat. Niet bij het automatisch samenvoegen (migrateGids):
  // dat moet op elk toestel hetzelfde uitrekenen, ook op een oudere versie.
  if (add) {
    const aka = cleanAka(keep, [...(keep.aka || []), ...(drop.loose ? [] : [drop.name, drop.gid]), ...(drop.aka || [])]);
    if (aka.length !== (keep.aka || []).length) over.aka = aka;
  }
  for (const f of Object.keys(over)) rec.keepBefore[f] = keep[f];
  updateProduct(state, keepId, {
    ...over,
    useCount: (keep.useCount || 0) + (drop.useCount || 0),
    imageId: keep.imageId || drop.imageId || null,
    ...(days.length ? { bought: days } : {}),
  }, t);
  deleteProduct(state, dropId, t);
  return rec;
}

// Terugzetten na mergeProducts: beide producten weer zoals ze waren.
// Een plek die erbij kwam, wordt weer leeg (spotId en pos null): een leeg record
// in plaats van weggooien, zodat de sync het ook op andere telefoons ziet.
export function undoMerge(state, rec, t = Date.now()) {
  if (!rec) return;
  updateProduct(state, rec.keepId, rec.keepBefore, t);
  restoreItems(state, [...rec.keepItems].reverse(), t); // het oudste als laatste: zo was het
  for (const { id, how } of rec.list) {
    const i = state.list[id];
    if (!i) continue;
    if (how === 'deleted') delete i.deleted;
    else i.productId = rec.dropId;
    i.updatedAt = t;
  }
  for (const { k, before } of rec.placements) {
    state.placement[k] = before ? { ...before, updatedAt: t } : { ...state.placement[k], spotId: null, pos: null, updatedAt: t };
  }
  for (const { id, index } of rec.recipes || []) {
    const item = state.recipes[id]?.items[index];
    if (item?.productId === rec.keepId) updateRecipeItem(state, id, index, { productId: rec.dropId }, t);
  }
  restoreProduct(state, rec.dropId, [], t);
}

// Alle levende producten op naam (A–Z).
export function allProducts(state) {
  return shown(state).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

// ---------- Productgids: koppeling met de gids (gid) ----------
// Een gidsproduct is gekoppeld via gid (naam van het gidsartikel), niet via zijn
// naam: hernoemen ("Sla van de Jumbo") houdt de koppeling. Een eigen product heeft
// geen gid maar een like (het gidsartikel waar het op lijkt), bijv. varianten:
// "Slamix Italiaans" lijkt op Slamix.

// Het product dat bij dit gidsartikel hoort (of null). Ook een eigen product dat de gidsnaam
// als andere naam heeft (aka); dat krijgt daarmee geen gid en houdt zijn eigen categorie.
export function findGidsProduct(state, gid) {
  const g = compact(gid);
  return g ? live(state.products).find((p) => p.gid && compact(p.gid) === g) || findByAka(state, gid) : null;
}

// Gidsproduct ophalen of maken voor een gidsartikel item ({ name, cat }).
// Bestaat er al een product met die naam zonder gid (van voor de koppeling), dan
// krijgt dat de koppeling, zodat er nooit een tweede ontstaat.
export function addGidsProduct(state, item, t = Date.now()) {
  const found = findGidsProduct(state, item.name);
  if (found) return found;
  const same = findProductByName(state, item.name);
  if (same && !same.gid) return updateProduct(state, same.id, { gid: item.name, cat: category(item.cat).id, like: '' }, t);
  const p = { id: uid(), name: capFirst(item.name), cat: category(item.cat).id, imageId: null, gid: item.name, updatedAt: t };
  state.products[p.id] = p;
  return p;
}

// Variant van een gidsartikel: een eigen product dat erop lijkt ("Slamix Italiaans"
// lijkt op Slamix). Bestaat de naam al, dan dat product. item = { name, cat }.
export function addVariant(state, item, name, t = Date.now()) {
  return findProductByName(state, name) || addProduct(state, { name, cat: item.cat, like: item.name }, t);
}

// Aangepast gidsproduct: eigen omschrijving of eigen foto.
export const isAdjusted = (p) => !!p.gid && (compact(p.name) !== compact(p.gid) || !!p.imageId);

// Voor ⚙ → Producten, "Aangepast en eigen": aangepaste gidsproducten en eigen
// producten, op naam (A–Z).
export function adjustedAndOwn(state) {
  return shown(state).filter((p) => !p.gid || isAdjusted(p))
    .sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

// Voor ⚙ → Producten met een leeg zoekveld: alles wat je minstens één keer kocht
// (useCount ≥ 1), vaakst eerst (byUseCount). Typ je iets, dan zoekt de app in al je
// producten (filterOwn in search.js over live producten).
export function boughtProducts(state) {
  return byUseCount(shown(state).filter((p) => (p.useCount || 0) > 0));
}

// Gidsproduct terug naar de gids: naam weer de gidsnaam en geen eigen foto.
// Geeft het oude { name, imageId } terug (voor Terugzetten; de foto zelf haalt de app weg).
export function resetToGids(state, id, t = Date.now()) {
  const p = state.products[id];
  if (!p?.gid) return null;
  const before = { name: p.name, imageId: p.imageId ?? null };
  updateProduct(state, id, { name: p.gid, imageId: null }, t);
  return before;
}

// Omzetten naar de koppeling met de gids (bij elke normalizeState, dus bij laden én
// vóór het samenvoegen met de gedeelde lijst). gids = { itemOf(naam) → gidsartikel
// of null (naam of alias), guessLike(naam) → gidsartikel als dat zeker genoeg is }.
// 1. Product zonder gid waarvan de naam (of alias) in de gids staat → gid; de
//    categorie komt uit de gids; like vervalt.
// 2. Gidsproduct: categorie altijd die uit de gids (keuze van Erwin: vast).
// 3. Eigen product zonder like: zekere gok invullen (guessLike); categorie alleen als
//    die nog 'anders' was.
// 4. todo en notDup (oude beheerschermen) weg.
// 5. Twee producten met hetzelfde gidsartikel → samenvoegen (mergeProducts); het
//    meest gekochte blijft (gelijk: kleinste id), zodat elk toestel hetzelfde kiest.
// Tijdstempels: updatedAt + 1 van het record zelf (zoals catSpotToOwn), zodat elk
// toestel precies hetzelfde maakt en de sync niet heen en weer blijft schrijven.
// Verandert s ter plekke; geeft het aantal gewijzigde producten.
export function migrateGids(s, gids) {
  let n = 0;
  const set = (p, ch) => {
    const real = Object.entries(ch).filter(([k, v]) => (v === undefined ? k in p : p[k] !== v));
    if (!real.length) return;
    for (const [k, v] of real) { if (v === undefined) delete p[k]; else p[k] = v; }
    p.updatedAt = (p.updatedAt || 0) + 1;
    n += 1;
  };
  for (const p of Object.values(s.products)) {
    if (p.deleted) continue;
    const ch = {};
    if ('todo' in p) ch.todo = undefined;
    if ('notDup' in p) ch.notDup = undefined;
    const item = p.gid ? gids.itemOf(p.gid) : gids.itemOf(p.name);
    if (item) {
      Object.assign(ch, { gid: item.name, cat: category(item.cat).id });
      if ('like' in p) ch.like = undefined;
      if (p.loose) ch.loose = undefined; // de gids kent het nu: gewoon product
    } else if (p.gid) {
      ch.gid = undefined; // gidsartikel bestaat niet meer: eigen product
    } else if (!p.like) {
      const g = gids.guessLike(p.name);
      if (g) { ch.like = g.name; if (p.cat === OTHER) ch.cat = category(g.cat).id; }
    }
    set(p, ch);
  }
  // Dubbele gidsproducten samenvoegen.
  const byGid = new Map();
  for (const p of live(s.products)) if (p.gid) {
    const k = compact(p.gid);
    byGid.set(k, [...(byGid.get(k) || []), p]);
  }
  for (const ps of byGid.values()) {
    if (ps.length < 2) continue;
    ps.sort((a, b) => (b.useCount || 0) - (a.useCount || 0) || (a.id < b.id ? -1 : 1));
    const [keep, ...rest] = ps;
    for (const d of rest) {
      mergeProducts(s, keep.id, d.id, Math.max(keep.updatedAt || 0, d.updatedAt || 0) + 1);
      n += 1;
    }
  }
  return n;
}

// Product met dezelfde naam. "Dezelfde naam" = gelijk na compact(): hoofdletters,
// accenten, apostrofs, streepjes en spaties maken niet uit ("Crème fraîche" =
// "creme fraiche", "WC-papier" = "wcpapier"). Meervoud telt hier NIET:
// "Ui" en "Uien" blijven twee producten. Een los item uit een recept telt niet mee.
// Heet er niets zo, dan het product dat deze naam als andere naam heeft (aka).
export function findProductByName(state, name) {
  const n = compact(name);
  return shown(state).find((p) => compact(p.name) === n) || findByAka(state, name);
}

// ---------- Andere namen (product.aka, "Ook bekend als", v1.24.0) ----------
// Het product met deze andere naam, of null. Kunnen er door een sync even twee zijn, dan het
// vaakst gekochte (gelijk: kleinste id), zodat elk toestel hetzelfde kiest.
export function findByAka(state, name) {
  const n = compact(name);
  if (!n) return null;
  return shown(state).filter((p) => p.aka?.some((a) => compact(a) === n)).sort(mostBought)[0] || null;
}
const mostBought = (a, b) => (b.useCount || 0) - (a.useCount || 0) || (a.id < b.id ? -1 : 1);

// Lijst met namen opschonen: geen lege of dubbele, en niet de naam of gid van het product zelf.
function cleanAka(p, names) {
  const seen = new Set([compact(p.name), compact(p.gid || '')]);
  return names.map((a) => capFirst(a || '')).filter((a) => {
    const k = compact(a);
    return k && !seen.has(k) && seen.add(k);
  });
}

// De andere namen van een product vastleggen (de hele lijst). Een naam die bij een ander product
// stond, verhuist hierheen, en een eerder "Nee" voor die naam vervalt. Alleen wat echt
// verandert krijgt een nieuwe updatedAt. Geeft een record voor undoAka.
export function setAka(state, id, names, t = Date.now()) {
  const p = state.products[id];
  if (!p) return [];
  const rec = [];
  const set = (x, changes) => {
    rec.push({ id: x.id, aka: x.aka, notAka: x.notAka });
    updateProduct(state, x.id, changes, t);
  };
  const orNone = (list) => (list.length ? list : undefined); // geen lege velden bewaren
  const aka = cleanAka(p, names), keys = new Set(aka.map(compact));
  const notAka = (p.notAka || []).filter((a) => !keys.has(compact(a)));
  if (JSON.stringify(aka) !== JSON.stringify(p.aka || []) || notAka.length !== (p.notAka || []).length) {
    set(p, { aka: orNone(aka), notAka: orNone(notAka) });
  }
  for (const x of shown(state)) {
    if (x.id === id || !x.aka?.some((a) => keys.has(compact(a)))) continue;
    set(x, { aka: orNone(x.aka.filter((a) => !keys.has(compact(a)))) });
  }
  return rec;
}
// Eén naam erbij ("Ja, dat is hetzelfde").
export const addAka = (state, id, name, t = Date.now()) => setAka(state, id, [...(state.products[id]?.aka || []), name], t);
// "Nee, dat is iets anders": bij deze producten niet meer vragen of ze name zijn.
export function refuseAka(state, ids, name, t = Date.now()) {
  const rec = [];
  for (const p of ids.map((id) => state.products[id]).filter(Boolean)) {
    if (isRefused(p, name)) continue;
    rec.push({ id: p.id, aka: p.aka, notAka: p.notAka });
    updateProduct(state, p.id, { notAka: [...(p.notAka || []), name] }, t);
  }
  return rec;
}
export const isRefused = (p, name) => !!p.notAka?.some((a) => compact(a) === compact(name));
// Terugdraaien na setAka, addAka of refuseAka.
export function undoAka(state, rec, t = Date.now()) {
  for (const { id, aka, notAka } of rec) updateProduct(state, id, { aka, notAka }, t);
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
// ---------- Woorden van een productnaam ----------
// Voor de categorie-gok (catalog.js) en voor "lijkt op" bij de plek (likeScore).
// Woorden die niets zeggen over wat het product is, tellen niet mee.
export const STOP = new Set('in met en of voor van op de het een bij uit zonder per a'.split(' '));
const FILL = new Set(('bio biologisch biologische klein kleine kleintje groot grote jumbo merk pak pakje pakken '
  + 'zak zakje zakjes bakje bakjes bak stuk stuks gram gr kg liter ml let ingredienten extra geen niet '
  + 'normaal normale vers verse ca ook mogelijk liefst ofzo x voordeelpak verpakking').split(' '));

// Woorden van een naam: kleine letters, zonder (…), getallen, leestekens en vulwoorden.
// "Melk bio halfvol, groot pak" → ['melk', 'halfvol'].
export function nameWords(name) {
  return fold(name).replace(/\([^)]*\)/g, ' ').split(/[^\p{L}-]+/u)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w && !STOP.has(w) && !FILL.has(w));
}
// Verkleinwoord terug naar het grondwoord: "bietjes" → biet, "boontjes" → boon,
// "kommetjes" → kom, "blikje" → blik. Geeft ook het woord zelf (spekjes = Spekjes).
// Alle mogelijke inkortingen, want "-tjes" kan ook "t" + "-jes" zijn:
// "tomaatjes" → tomaa én tomaat, "knakworstjes" → knakwors én knakworst.
// De verkeerde vinden niets en kosten verder niets.
export function wordVariants(w) {
  const out = new Set([w]);
  for (const suf of ['etjes', 'etje', 'tjes', 'tje', 'pjes', 'pje', 'jes', 'je']) {
    if (!w.endsWith(suf) || w.length - suf.length < 3) continue;
    const base = w.slice(0, -suf.length);
    out.add(suf.startsWith('e') ? base.replace(/(.)\1$/, '$1') : base);
  }
  return [...out];
}

export function stem(w) {
  if (w.length > 3 && w.endsWith('en')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);
  return w.replace(/([aeou])\1/g, '$1').replace(/([^aeiou])\1$/, '$1');
}
// Dezelfde woorden in een andere volgorde of vorm? "Kruimige aardappelen" en "Aardappels
// kruimig" geven dezelfde sleutel: stam per woord, zonder buigings-e, op alfabet.
export function wordKey(name) {
  return fold(name).split(/[^\p{L}\d]+/u).filter(Boolean)
    .map((w) => { const s = stem(w); return s.length > 3 && s.endsWith('e') ? stem(s.slice(0, -1)) : s; })
    .sort().join(' ');
}
// Eigen product met precies dezelfde woorden (wordKey), of null. Staat het er dubbel in, dan het
// vaakst gekochte: liever een van de twee dan er nog een derde bij maken. Eerst op de naam zelf,
// dan op de andere namen (aka).
export function findProductByWords(state, name) {
  const key = wordKey(name);
  if (!key) return null;
  const pickBest = (fits) => shown(state).filter(fits).sort(mostBought)[0];
  return pickBest((p) => wordKey(p.name) === key) || pickBest((p) => p.aka?.some((a) => wordKey(a) === key)) || null;
}
// Zelfde sleutel als wordKey, maar zonder vulwoorden en woorden voor hoe je het koopt: "IJsbergsla
// krop" en "IJsbergsla" zijn dan gelijk. Te ruim om zelf op te koppelen ("Tomaten" en "Tomaten
// tros"), dus alleen gebruiken om het te vragen.
const PACK = new Set('krop kroppen stronk stronken struik struiken bos bosje bosjes tros trossen net netje'.split(' '));
export const looseKey = (name) => wordKey(nameWords(name).filter((w) => !PACK.has(w)).join(' '));
// Voorstellen voor "Samenvoegen met…": eerst producten met dezelfde woorden, dan producten
// met minstens één woord gemeen (meeste woorden eerst, dan vaakst gekocht).
export function similarProducts(state, id, max = 8) {
  const words = new Set(wordKey(state.products[id]?.name).split(' ').filter((w) => w.length > 1));
  const score = (p) => {
    const ws = wordKey(p.name).split(' ');
    const n = ws.filter((w) => words.has(w)).length;
    return n ? n * 2 - ws.length / 100 + (n === words.size && ws.length === n ? 100 : 0) : 0;
  };
  return shown(state).filter((p) => p.id !== id).map((p) => ({ p, n: score(p) })).filter((x) => x.n)
    .sort((a, b) => b.n - a.n || (b.p.useCount || 0) - (a.p.useCount || 0) || a.p.name.localeCompare(b.p.name, 'nl'))
    .slice(0, max).map((x) => x.p);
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
  return rankMatches(shown(state), query);
}

// ---------- Lijst ----------

export function addToList(state, productId, { qty = '', note = '' } = {}, t = Date.now()) {
  const mine = live(state.list).filter((i) => i.productId === productId);
  const open = mine.find((i) => !i.checked);
  if (open) return open;
  // Weer op de lijst: een weggetikt voorstel voor dit product mag later terugkomen.
  if (state.products[productId]?.noTip) updateProduct(state, productId, { noTip: undefined }, t);
  // Ligt het nog in het mandje (vorige keer niet afgerond)? Dan komt diezelfde regel terug
  // bij Nog te halen: per product nooit twee regels (1.18.0).
  if (mine.length) return setChecked(state, mine[0].id, false, t);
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
  // De som met een recept is geen hoeveelheid die je vaker wilt: niet als voorstel onthouden.
  if (item && !(item.parts && qty === partsQty(item))) recordQty(state, item.productId, qty, {}, t);
  return item;
}

// ---------- Recept op de lijst (item.parts) ----------
// Som van alle delen van een lijstregel.
export const partsQty = (item) => sumQty((item.parts || []).map((p) => p.qty));
// Typte de gebruiker zelf iets anders dan de som? Dan hoort daar "Terug naar 5" bij.
export const isTyped = (item) => !!item.parts && item.qty !== partsQty(item);
const ownPart = (qty) => ({ recipeId: null, name: '', qty: qty || '', text: '' });

// Lijstregel zonder de delen waarvoor drop(deel, index) true geeft. Blijft er niets over, dan
// gaat de regel van de lijst; blijft alleen "zelf" over, dan is het weer een gewone regel.
function dropParts(state, item, drop, t) {
  const left = item.parts.filter((p, i) => !drop(p, i));
  if (!left.length) return removeItem(state, item.id, t);
  const qty = sumQty(left.map((p) => p.qty));
  if (left.some((p) => p.recipeId)) return updateItem(state, item.id, { parts: left, qty }, t);
  delete item.parts;
  return updateItem(state, item.id, { qty }, t);
}

// Staat (iets van) dit recept op de lijst? Ook wat al in je mandje ligt, telt.
export function recipeOnList(state, recipeId) {
  return live(state.list).some((i) => i.parts?.some((p) => p.recipeId === recipeId));
}

// Ingrediënten van een recept op de lijst zetten. entries = [{ productId, qty, text }].
// Staat een product er al, dan telt de hoeveelheid erbij op. Een product dat al van dit
// recept op de lijst staat (zelfde receptregel), wordt overgeslagen: het telt nooit dubbel.
// Geeft { added, undo }: het aantal producten, en undo voor undoRecipeList.
export function putRecipeOnList(state, recipe, entries, t = Date.now()) {
  const byProduct = new Map();
  for (const e of entries) byProduct.set(e.productId, [...(byProduct.get(e.productId) || []), e]);
  const undo = { before: [], made: [] };
  for (const [productId, all] of byProduct) {
    const mine = live(state.list).filter((i) => i.productId === productId);
    const has = (e) => mine.some((i) => i.parts?.some((p) => p.recipeId === recipe.id && p.text === (e.text || '')));
    const es = all.filter((e) => !has(e));
    if (!es.length) continue;
    const more = es.map((e) => ({ recipeId: recipe.id, name: recipe.name, qty: e.qty || '', text: e.text || '' }));
    // Ligt het in je mandje, dan komt die regel terug bij Nog te halen (zie addToList).
    if (mine.length) undo.before.push(...mine.map((i) => ({ ...i })));
    const item = addToList(state, productId, {}, t);
    if (!mine.length) undo.made.push(item.id);
    const old = mine.length ? item.parts || [ownPart(item.qty)] : [];
    // Typte je zelf iets anders, dan telt het recept daarbij op.
    const qty = mine.length ? sumQty([item.qty, ...more.map((p) => p.qty)]) : sumQty(more.map((p) => p.qty));
    updateItem(state, item.id, { parts: [...old, ...more], qty }, t);
  }
  return { added: byProduct.size && undo.before.length + undo.made.length, undo };
}

// Het hele recept van de lijst. Wat je zelf had toegevoegd, of wat ook bij een ander recept
// hoort, blijft staan. Wat al in je mandje ligt, blijft daar. Geeft undo voor undoRecipeList.
export function takeRecipeOff(state, recipeId, t = Date.now()) {
  const undo = { before: [], made: [] };
  for (const i of live(state.list)) {
    if (i.checked || !i.parts?.some((p) => p.recipeId === recipeId)) continue;
    undo.before.push({ ...i });
    dropParts(state, i, (p) => p.recipeId === recipeId, t);
  }
  return undo;
}

// Eén deel eraf (✕ in het venster Hoeveel); index in item.parts.
export function removePart(state, itemId, index, t = Date.now()) {
  const item = state.list[itemId];
  if (!item?.parts?.[index]) return null;
  const undo = { before: [{ ...item }], made: [] };
  dropParts(state, item, (p, i) => i === index, t);
  return undo;
}

// Terugzetten na putRecipeOnList, takeRecipeOff of removePart.
export function undoRecipeList(state, undo, t = Date.now()) {
  for (const id of undo.made) removeItem(state, id, t);
  restoreItems(state, undo.before, t);
  mergeDoubles(state); // stond het product er intussen weer op? Dan één regel
}

// Meerdere regels van hetzelfde product: de delen bij elkaar, elk recept één keer.
// newest = regels, nieuwste eerst. Geeft null als er geen recept meedoet.
function joinParts(newest) {
  if (!newest.some((i) => i.parts)) return null;
  const all = newest.map((i) => i.parts || [ownPart(i.qty)]);
  const own = all.flatMap((ps) => ps.filter((p) => !p.recipeId));
  const out = own.length ? [own.find((p) => p.qty) || own[0]] : [];
  const seen = new Set();
  for (const ps of all) {
    const ids = new Set(ps.map((p) => p.recipeId).filter((id) => id && !seen.has(id)));
    out.push(...ps.filter((p) => ids.has(p.recipeId)));
    for (const id of ids) seen.add(id);
  }
  return out;
}

// Twee regels die samen één product worden: wat je zelf opschreef wordt één deel, de delen uit
// recepten blijven allemaal. Doet er geen recept mee, dan zijn er geen delen nodig.
function sumParts(a, b) {
  if (!a.parts && !b.parts) return {};
  const all = [a, b].flatMap((i) => i.parts || [ownPart(i.qty)]);
  const own = all.filter((p) => !p.recipeId);
  return { parts: [...(own.length ? [ownPart(sumQty(own.map((p) => p.qty)))] : []), ...all.filter((p) => p.recipeId)] };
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

// Sortering "Vaak": eerst wat je het vaakst kocht (useCount), bij gelijk aantal
// A–Z. Zo is een verse import (alles 0× of 1×) gewoon alfabetisch. Nieuwe array.
export function byUseCount(products) {
  return [...products].sort((a, b) =>
    (b.useCount || 0) - (a.useCount || 0) || a.name.localeCompare(b.name, 'nl'));
}

// Je eigen artikelen die nu niet op de lijst staan (ook niet in het mandje),
// op "Vaak" (byUseCount); ook geïmporteerde artikelen die nog nooit op de lijst stonden.
export function previouslyUsed(state) {
  const onList = new Set(live(state.list).map((i) => i.productId));
  return byUseCount(shown(state).filter((p) => !onList.has(p.id)));
}

export function updateItem(state, id, changes, t = Date.now()) {
  const i = state.list[id];
  if (!i) return null;
  Object.assign(i, changes, { updatedAt: t });
  return i;
}

// Afvinken in de winkel (1.18.0): onthoudt alleen wat je deed. Volgorde, plek en "× gekocht"
// worden pas verwerkt bij Klaar met boodschappen (finishShopping). Zo verschuift er niets
// als je heen en weer tikt, en laat uitvinken geen spoor na. Het staat op de lijstregel zelf,
// dus het blijft bewaard als je de app sluit, en gezinsleden zien hetzelfde mandje.
// Velden op de lijstregel:
//   checked, checkedAt  in je mandje, en wanneer (dat geeft de volgorde)
//   storeId             winkel waar je het pakte
//   spotId              plek waar je stond (Route vastleggen), anders null
//   learn               true = nog te verwerken bij Klaar. Ontbreekt bij regels die een versie
//                       vóór 1.18.0 afvinkte: die zijn toen al meteen geteld en geleerd.
export function setChecked(state, id, checked, t = Date.now(), { storeId = null, spotId = null } = {}) {
  const i = state.list[id];
  if (!i) return null;
  if (checked) return updateItem(state, id, { checked: true, checkedAt: t, storeId, spotId, learn: true }, t);
  if (i.checked && !i.learn) addCount(state, i.productId, -1, t); // oude regel: was al geteld
  updateItem(state, id, { checked: false, checkedAt: null, storeId: null, spotId: null, learn: false }, t);
  mergeDoubles(state); // stond het product intussen opnieuw op de lijst? Dan samen één regel
  return live(state.list).find((x) => x.productId === i.productId && !x.checked) || i;
}

// Teller "× gekocht" (useCount) van een product ophogen of verlagen, nooit onder 0.
function addCount(state, productId, n, t) {
  const p = state.products[productId];
  if (p) updateProduct(state, productId, { useCount: Math.max(0, (p.useCount || 0) + n) }, t);
}

// ---------- Aankooplogboek (product.bought) ----------
export const BOUGHT_MAX = 20; // zoveel dagen per product bewaren

// Dag van een tijdstip als 'JJJJ-MM-DD', in de tijd van het toestel. Niet toISOString():
// dat is UTC, en dan valt iets van net na middernacht op de dag ervoor.
export function dayOf(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Twee rijen dagen samen: geen dubbele, oudste eerst, hooguit de laatste 20.
function joinDays(a, b) {
  return [...new Set([...(a || []), ...(b || [])])].sort().slice(-BOUGHT_MAX);
}

// Aankoopdag bijschrijven. Geeft terug wat undoFinish nodig heeft: { id, day, dropped }
// (dropped = oudste dag die moest wijken), of null als er niets veranderde.
function logBought(state, productId, day, t) {
  const p = state.products[productId];
  const was = p?.bought || [];
  if (!p || was.includes(day)) return null;
  const bought = joinDays(was, [day]);
  if (!bought.includes(day)) return null; // ouder dan alle 20 bewaarde dagen
  updateProduct(state, productId, { bought }, t);
  return { id: productId, day, dropped: was.find((d) => !bought.includes(d)) || null };
}

// Verplaatsen in het mandje: andere plek voor deze regels; telt bij Klaar.
export function movePicked(state, ids, storeId, spotId, t = Date.now()) {
  for (const id of ids) if (state.list[id]?.checked) updateItem(state, id, { storeId, spotId }, t);
}

export function removeItem(state, id, t = Date.now()) {
  updateItem(state, id, { deleted: true }, t);
}

// Dubbele regels samenvoegen: hetzelfde product twee keer bij Nog te halen, of twee keer in
// het mandje (bijv. twee gezinsleden die tegelijk hetzelfde toevoegen). De regel met de
// kleinste id blijft, zodat elk toestel dezelfde kiest en er nooit twee verschillende
// verdwijnen. De laatst ingevulde hoeveelheid blijft; doet er een
// recept mee, dan telt het op (joinParts). updatedAt = nieuwste + 1: overal gelijk.
export function mergeDoubles(state) {
  const groups = new Map();
  for (const i of live(state.list)) {
    const k = `${i.productId}|${!!i.checked}`;
    groups.set(k, [...(groups.get(k) || []), i]);
  }
  for (const same of groups.values()) {
    if (same.length < 2) continue;
    const t = Math.max(...same.map((i) => i.updatedAt || 0)) + 1;
    const newest = [...same].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || (a.id < b.id ? -1 : 1));
    const keep = same.reduce((a, b) => (a.id < b.id ? a : b));
    const parts = joinParts(newest);
    updateItem(state, keep.id, parts ? { parts, qty: sumQty(parts.map((p) => p.qty)) } : { qty: newest.find((i) => i.qty)?.qty || '' }, t);
    for (const i of same) if (i !== keep) removeItem(state, i.id, t);
  }
}

// Langer dan 4 uur niets afgevinkt: dat bezoek is voorbij. Zo tellen twee keer winkelen
// zonder afronden als twee bezoeken, en weet Lijst maken wanneer het moet herinneren.
export const TRIP_GAP = 4 * 60 * 60 * 1000;

// Klaar met boodschappen: verwerkt het mandje en haalt het van de lijst.
//   learn = false       "Nee, deze keer niet": wel "× gekocht", geen volgorde of plekken
//   skipSpots = Set     productIds waarvan de vastgelegde plek niet klopt: niets van leren
// De volgorde is die van checkedAt, per winkel en per bezoek (TRIP_GAP). Eén product
// alleen zegt niets over de volgorde; dan telt alleen een vastgelegde plek.
// Geeft een record terug voor Terugzetten (undoFinish).
export function finishShopping(state, { learn = true, skipSpots = new Set() } = {}, t = Date.now()) {
  const picked = live(state.list).filter((i) => i.checked).sort((a, b) => (a.checkedAt || 0) - (b.checkedAt || 0) || (a.id < b.id ? -1 : 1));
  const open = live(state.list).length - picked.length;
  const rec = { items: picked.map((i) => ({ ...i })), counted: [], days: [], outs: [], places: new Map() };
  const trips = [];
  for (const i of picked) {
    if (!state.stores[i.storeId] || state.stores[i.storeId].deleted) continue;
    let trip = trips.findLast((x) => x.storeId === i.storeId);
    if (!trip || i.checkedAt - trip.last > TRIP_GAP) trips.push(trip = { storeId: i.storeId, items: [] });
    trip.items.push(i);
    trip.last = i.checkedAt;
  }
  for (const trip of learn ? trips : []) {
    const order = trip.items.filter((i) => i.learn);
    // Wat je vandaag niet haalde, telt mee in het totaal: dan lijkt het laatste dat je
    // pakte niet bij de kassa te liggen als je halverwege stopte.
    const visit = startVisit(trip.storeId, order.length + (t - trip.last < TRIP_GAP ? open : 0));
    for (const i of trip.items) {
      if (!state.products[i.productId]) continue;
      if (skipSpots.has(i.productId)) { visit.count += 1; continue; }
      const k = pkey(trip.storeId, i.productId);
      if (!rec.places.has(k)) rec.places.set(k, state.placement[k] ? { ...state.placement[k] } : null);
      const spot = i.spotId && assignSpot(state, trip.storeId, i.productId, i.spotId, t) ? i.spotId : null;
      if (i.learn && order.length > 1) learnCheck(state, visit, i.productId, t, spot);
    }
  }
  for (const i of picked) {
    if (i.learn) {
      addCount(state, i.productId, 1, t);
      rec.counted.push(i.productId);
      // De dag van afvinken, niet van Klaar: dat tik je soms pas een dag later aan.
      const log = logBought(state, i.productId, dayOf(i.checkedAt || t), t);
      if (log) rec.days.push(log);
      // Opnieuw gekocht, dus niet meer "Op".
      if (state.products[i.productId]?.out) {
        updateProduct(state, i.productId, { out: undefined }, t);
        rec.outs.push(i.productId);
      }
    }
    removeItem(state, i.id, t);
  }
  return rec;
}

// Terugzetten na finishShopping: mandje, tellers, aankoopdagen, "Op", plekken en volgorde weer zoals ze waren.
export function undoFinish(state, rec, t = Date.now()) {
  restoreItems(state, rec.items, t);
  for (const id of rec.counted) addCount(state, id, -1, t);
  for (const id of rec.outs) updateProduct(state, id, { out: true }, t);
  for (const { id, day, dropped } of rec.days) {
    const p = state.products[id];
    if (p) updateProduct(state, id, { bought: joinDays((p.bought || []).filter((d) => d !== day), dropped ? [dropped] : []) }, t);
  }
  for (const [k, was] of rec.places) {
    const cur = state.placement[k];
    if (cur) state.placement[k] = { ...cur, spotId: was?.spotId ?? null, pos: was?.pos ?? null, updatedAt: t };
  }
}

// Nog te halen wissen (Winkelen → Wissen): alle items die nog niet in het mandje zitten
// zacht verwijderd (deleted: true, zodat sync het verwijderen doorgeeft). Afgevinkte items
// blijven staan (1.17.1). Geeft kopieën van de gewiste items terug, voor Terugzetten
// (restoreItems). useCount blijft staan: wissen is niet "niet gekocht".
export function clearList(state, t = Date.now()) {
  const gone = live(state.list).filter((i) => !i.checked).map((i) => ({ ...i }));
  for (const i of gone) removeItem(state, i.id, t);
  return gone;
}

// Terugzetten na clearList: dezelfde items (id, hoeveelheid, vinkje) weer levend,
// met een nieuwe updatedAt zodat sync ze als nieuwste ziet.
export function restoreItems(state, items, t = Date.now()) {
  for (const i of items) state.list[i.id] = { ...i, deleted: false, updatedAt: t };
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

// Nieuwe spot direct ná de spot op plaats index (Route vastleggen: je loopt van
// de plek waar je stond naar de nieuwe). index -1 = vooraan. Gebruikt moveSpotTo,
// zodat pos van de spots die opschuiven ook gewist wordt. Geeft de nieuwe spot.
export function addSpotAfter(state, storeId, name, index, t = Date.now()) {
  const spot = addSpot(state, storeId, name, t);
  moveSpotTo(state, storeId, spot.id, index + 1, t);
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

// pos wissen van producten met een eigen plek in een van deze spots.
function clearPosInSpots(state, storeId, spotIds, t) {
  for (const pl of live(state.placement)) {
    if (pl.storeId !== storeId || pl.pos == null) continue;
    if (pl.spotId && spotIds.has(pl.spotId)) upsertPlacement(state, storeId, pl.productId, { pos: null }, t);
  }
}

const hasSpot = (store, spotId) => store.spots.some((x) => x.id === spotId);

// Categorie aan een spot koppelen (spotId) of loskoppelen (null).
// Hoort de categorie al bij een andere spot, dan verhuist ze.
// Sinds schema 3 niet meer in de UI: routeInfo kijkt niet naar catSpot en
// normalizeState zet een koppeling om naar eigen plekken. Blijft voor tests en
// voor oude records.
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

// Spot weghalen: producten met deze eigen plek vallen terug op wat geleerd is,
// anders op een gok (lijkt op, soort). Een oude catSpot-koppeling gaat ook weg.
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

// De plek gaat altijd voor (v1.7.9): een geleerde volgorde (pos) wordt bij het sorteren
// binnen het stuk van de plek gehouden, [i/n, (i+1)/n] (net binnen de randen, zodat twee
// plekken nooit gelijk eindigen). Nodig omdat pos alleen bij het afvinken binnen de plek
// valt (learnCheck); is de plek later gekozen of zijn de plekken versleept, dan stond
// een oude pos anders vóór een eerdere plek (Erwin: Vega vóór Groente en fruit).
// Er wordt niets opgeslagen: de bewaarde pos blijft, alleen het sorteren verandert.
// Zonder (bekende) plek: pos ongewijzigd.
function inSpot(store, spotId, pos) {
  const i = spotId ? store.spots.findIndex((x) => x.id === spotId) : -1;
  if (i < 0) return pos;
  const n = store.spots.length, e = 1e-6;
  return Math.min(Math.max(pos, i / n + e), (i + 1) / n - e);
}

// Karretjes op de tegels van Lijst maken (1.20.0, in plaats van sterren): een rangschikking
// van wat je koopt, geen vast aantal keer. Zo heeft na een jaar boodschappen niet alles vier
// karretjes (Erwin). Gerekend over alles wat minstens één keer gekocht is:
//   4 (goud) de top 10% · 3 (zilver) tot en met 30% · 2 (brons) tot en met 60% ·
//   1 de rest, en altijd als je iets pas één keer kocht · 0 nooit gekocht.
// CART_SHARES: [soort karretje (4 goud, 3 zilver, 2 brons), welk deel van de gekochte producten er hooguit in of boven valt].
export const CART_SHARES = [[4, 0.1], [3, 0.3], [2, 0.6]];

// Vanaf hoeveel keer gekocht krijg je brons (2), zilver (3) of goud (4)? Geeft bijv. { 4: 30, 3: 12, 2: 5 }.
// Even vaak gekocht = hetzelfde karretje: past een groep gelijke aantallen niet helemaal in
// het deel, dan valt de hele groep een stap lager. Infinity = niemand haalt deze stap (goud
// kan dus pas vanaf 10 gekochte producten). Eén keer berekenen per keer tekenen.
export function buyRanks(state) {
  const counts = shown(state).map((p) => p.useCount || 0).filter((n) => n > 0).sort((a, b) => b - a);
  const ranks = {};
  for (const [carts, share] of CART_SHARES) {
    const room = Math.floor(counts.length * share + 1e-9); // zoveel producten passen erin
    // Het laagste aantal dat nog past: net boven het eerste product dat buiten het deel valt.
    const min = Math.max(2, (counts[room] ?? 0) + 1);
    ranks[carts] = room && counts[0] >= min ? min : Infinity;
  }
  return ranks;
}
// Soort karretje (0 geen, 1 gewoon, 2 brons, 3 zilver, 4 goud) voor een product dat count keer gekocht is; ranks uit buyRanks.
export function buyCarts(count, ranks) {
  if (!count) return 0;
  return CART_SHARES.find(([carts]) => count >= ranks[carts])?.[0] || 1;
}

// Geleerde volgorde als procent van de route (Wijzigen → Meer): 0 = ingang, 100 = kassa,
// zoals de app hem gebruikt (binnen de plek, inSpot). null als er niets geleerd is.
export function learnedPercent(state, storeId, productId) {
  const pl = getPlacement(state, storeId, productId);
  const store = state.stores[storeId];
  if (!store || pl?.pos == null || pl.deleted) return null;
  const own = pl.spotId && hasSpot(store, pl.spotId) ? pl.spotId : null;
  return Math.round(inSpot(store, own, pl.pos) * 100);
}

// Alleen de geleerde volgorde van één product in één winkel wissen (Wijzigen → Meer →
// Volgorde "Wissen"); de plek blijft. Geeft true als er iets was.
export function clearLearnedOne(state, storeId, productId, t = Date.now()) {
  const pl = getPlacement(state, storeId, productId);
  if (!pl || pl.deleted || pl.pos == null) return false;
  upsertPlacement(state, storeId, productId, { pos: null }, t);
  return true;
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
// Plek vergeten (Wijzigen → "Plek vergeten"): voor één product in één winkel de eigen
// of in de winkel vastgelegde plek (spotId) én de geleerde volgorde (pos) wissen.
// Daarna gokt Padvinker weer (lijkt op, categorie) en leert opnieuw. Geeft true als er
// iets was. Het record blijft (leeg), zodat de sync het ook op andere telefoons ziet.
export function forgetPlace(state, storeId, productId, t = Date.now()) {
  const pl = getPlacement(state, storeId, productId);
  if (!pl || (pl.spotId == null && pl.pos == null)) return false;
  upsertPlacement(state, storeId, productId, { spotId: null, pos: null }, t);
  return true;
}
// Iets vastgelegd of geleerd voor dit product in deze winkel? (toont "Plek vergeten")
export function hasPlace(state, storeId, productId) {
  const pl = getPlacement(state, storeId, productId);
  return !!pl && !pl.deleted && (pl.spotId != null || pl.pos != null);
}

// Alle plekken van producten in een winkel wissen (⚙ → Winkels en plekken → "Alle
// plekken van producten wissen…"): spotId leeg; de geleerde volgorde (pos) blijft
// (die heeft een eigen knop, clearLearned). De plekken zelf (Gangpad 4) blijven bestaan.
export function spotCount(state, storeId) {
  return live(state.placement).filter((p) => p.storeId === storeId && p.spotId != null).length;
}
export function clearSpots(state, storeId, t = Date.now()) {
  for (const p of Object.values(state.placement)) {
    if (p.storeId === storeId && p.spotId != null) Object.assign(p, { spotId: null, updatedAt: t });
  }
}

export function clearLearned(state, storeId, t = Date.now()) {
  for (const p of Object.values(state.placement)) {
    if (p.storeId === storeId && p.pos != null) Object.assign(p, { pos: null, updatedAt: t });
  }
}

// ---------- Positie in de winkel: routeInfo ----------
// Geeft { pos, source, spotId, like } voor een product in een winkel.
// pos     sorteersleutel (0..1; UNKNOWN_POS = onderaan).
// source  waar pos vandaan komt; de UI maakt hier het label van:
//   1 'learned'    geleerde placement.pos (uit afvinken)
//   2 'own'        eigen plek van dit product (placement.spotId)
//   3 'like'       lijkt op een product met een bekende plaats in deze winkel
//                  ("Sesamolie" → waar "Olijfolie" ligt); zie likeScore.
//                  like = naam van dat product, voor het label "(zoals Olijfolie)".
//   4 'catLearned' andere producten van dezelfde soort (cat) in deze winkel:
//                  de plek die daar het vaakst voorkomt; zonder plekken de
//                  mediaan van hun pos (één uitschieter trekt die niet scheef).
//   5 'default'    standaardroute van de soort (schatting uit categories.js)
//   6 'other'      soort onbekend ('anders'): onderaan
// Alles vanaf 3 is een gok: berekend, niet opgeslagen, dus geen sync-conflict.
// Een gok steunt alleen op bekende plaatsen (1 en 2), nooit op een andere gok.
// spotId  de plek (eigen plek, of die van het voorbeeld bij 3/4) of null.
//         Bij 'learned' alleen de eigen plek: we leiden geen plek af uit pos.
// known   optioneel: knownPlaces() van deze winkel, zodat sortForStore die maar
//         één keer hoeft te maken.
//
// Tot v0.24 was er ook store.catSpot (één plek per categorie). Dat is omgezet naar
// eigen plekken per product (normalizeState, schema 3) en telt hier niet meer.
export function routeInfo(state, storeId, productId, known = null) {
  const store = state.stores[storeId];
  const product = state.products[productId];
  if (!store || !product) return { pos: UNKNOWN_POS, source: 'other', spotId: null };
  const pl = getPlacement(state, storeId, productId);
  const own = pl?.spotId && hasSpot(store, pl.spotId) ? pl.spotId : null;

  if (pl?.pos != null) return { pos: inSpot(store, own, pl.pos), source: 'learned', spotId: own };
  if (own) return { pos: spotPos(store, own), source: 'own', spotId: own };
  const others = (known || knownPlaces(state, storeId)).filter((k) => k.productId !== productId);
  const like = bestLike(product, others);
  if (like) return { pos: like.pos, source: 'like', spotId: like.spotId, like: like.name };
  if (product.cat === OTHER) return { pos: UNKNOWN_POS, source: 'other', spotId: null };
  const same = others.filter((k) => k.cat === product.cat);
  if (same.length) {
    const count = new Map();
    for (const k of same) if (k.spotId) count.set(k.spotId, (count.get(k.spotId) || 0) + 1);
    if (count.size) {
      // Meeste producten wint; bij gelijkspel de plek die eerder in de route ligt.
      const [spotId] = [...count].sort((a, b) => b[1] - a[1] || spotPos(store, a[0]) - spotPos(store, b[0]))[0];
      return { pos: spotPos(store, spotId), source: 'catLearned', spotId };
    }
    return { pos: median(same.map((k) => k.pos)), source: 'catLearned', spotId: null };
  }
  return { pos: defaultPos(product.cat) ?? UNKNOWN_POS, source: 'default', spotId: null };
}

// Producten met een bekende plaats in deze winkel (geleerde pos of eigen plek):
// de voorbeelden voor 'like' en 'catLearned'.
export function knownPlaces(state, storeId) {
  const store = state.stores[storeId];
  if (!store) return [];
  const out = [];
  for (const pl of live(state.placement)) {
    if (pl.storeId !== storeId) continue;
    const q = state.products[pl.productId];
    if (!q || q.deleted) continue;
    const own = pl.spotId && hasSpot(store, pl.spotId) ? pl.spotId : null;
    if (pl.pos == null && !own) continue;
    out.push({ productId: q.id, name: q.name, cat: q.cat, useCount: q.useCount || 0,
      spotId: own, pos: pl.pos != null ? inSpot(store, own, pl.pos) : spotPos(store, own), words: productWords(q) });
  }
  return out;
}

// Woorden van een naam als stammen, per woord met de verkleinwoord-varianten.
// Bewaard per naam: dezelfde namen komen bij elk scherm terug.
const wordCache = new Map();
function wordsOf(name) {
  let w = wordCache.get(name);
  if (!w) {
    w = nameWords(name).map((x) => [...new Set(wordVariants(x).map(stem))]);
    if (wordCache.size > 5000) wordCache.clear();
    wordCache.set(name, w);
  }
  return w;
}

// Woorden van een product: zijn naam, plus de naam van het product uit de
// Productgids waar het op lijkt (product.like). Zo vindt "Page toiletpapier"
// (lijkt op Wc-papier) de plek van een ander wc-papier.
function productWords(p) {
  return p.like ? [...wordsOf(p.name), ...wordsOf(p.like)] : wordsOf(p.name);
}

// Hoe sterk lijken twee namen op elkaar? 0 = niet.
// - zelfde woord: lengte + 1 ("Olijfolie extra" ↔ "Olijfolie": 10);
// - zelfde staart van 4+ letters: lengte van de staart ("Sesamolie" ↔
//   "Olijfolie": olie = 4; "Knoflookmayonaise" ↔ "Mayonaise": 9).
// Woorden worden vergeleken op stam, dus meervoud en verkleinwoord tellen mee.
export function likeScore(a, b) {
  const wa = Array.isArray(a) ? a : wordsOf(a);
  const wb = Array.isArray(b) ? b : wordsOf(b);
  let best = 0;
  for (const xs of wa) for (const ys of wb) for (const x of xs) for (const y of ys) {
    let k = 0;
    while (k < x.length && k < y.length && x[x.length - 1 - k] === y[y.length - 1 - k]) k++;
    if (k === x.length && k === y.length) best = Math.max(best, k + 1);
    else if (k >= 4) best = Math.max(best, k);
  }
  return best;
}

// Het voorbeeld dat het meest op dit product lijkt, of null.
// Alleen binnen dezelfde soort: "Pindakaas" lijkt op "Kaas" (staart kaas), maar
// ligt elders. Is de soort onbekend ('anders'), dan alle soorten, maar alleen
// met een heel woord van 5+ letters gemeen (score ≥ 6).
// Gelijke score: wat vaker gekocht wordt, dan de naam (vaste uitkomst).
function bestLike(product, known) {
  const any = product.cat === OTHER;
  const min = any ? 6 : 4;
  const words = productWords(product);
  let best = null, bestScore = 0;
  for (const k of known) {
    if (!any && k.cat !== product.cat) continue;
    const s = likeScore(words, k.words);
    if (s < min) continue;
    if (s > bestScore || (s === bestScore && (k.useCount > best.useCount
      || (k.useCount === best.useCount && k.name.localeCompare(best.name, 'nl') < 0)))) {
      best = k; bestScore = s;
    }
  }
  return best;
}

// Tekst voor de plek van een product (UI: tekst met een pin), uit routeInfo.
// known = false bij "plek nog onbekend", zodat de UI dat minder nadrukkelijk toont.
// label = wie dat zegt, voor de tekst in Wijzigen ("" als de plek onbekend is).
//   learned     "Zelf gekozen:" naam van de eigen plek; zonder plek "Geleerd in de winkel:"
//   own         "Zelf gekozen:" naam van de eigen plek
//   like        "Padvinker denkt:" "Pasta / Kruiden (zoals Olijfolie)", zonder plek "zoals Olijfolie"
//   catLearned  "Padvinker denkt:" "Pasta / Kruiden (door de categorie)", zonder plek "door de categorie"
//   default / other  "plek nog onbekend"
// "Zelf gekozen" is een plek uit Wijzigen of uit Route vastleggen, ook van een gezinslid:
// de app bewaart daar geen verschil tussen.
export function placeText(state, storeId, productId, known = null) {
  const info = routeInfo(state, storeId, productId, known);
  const name = state.stores[storeId]?.spots.find((x) => x.id === info.spotId)?.name;
  const OWN = 'Zelf gekozen:', GUESS = 'Padvinker denkt:';
  switch (info.source) {
    case 'learned': return name ? { text: name, known: true, label: OWN }
      : { text: 'alleen de volgorde, nog geen plek', known: true, label: 'Geleerd in de winkel:' };
    case 'own': return { text: name, known: true, label: OWN };
    case 'like': return { text: name ? `${name} (zoals ${info.like})` : `zoals ${info.like}`, known: true, label: GUESS };
    case 'catLearned': return { text: name ? `${name} (door de categorie)` : 'door de categorie', known: true, label: GUESS };
    default: return { text: 'plek nog onbekend', known: false, label: '' };
  }
}

export function routePos(state, storeId, productId) {
  return routeInfo(state, storeId, productId).pos;
}

export function sortForStore(state, storeId, items) {
  const known = knownPlaces(state, storeId);
  const pos = new Map(items.map((i) => [i.productId, routeInfo(state, storeId, i.productId, known).pos]));
  return [...items].sort((a, b) =>
    pos.get(a.productId) - pos.get(b.productId) ||
    a.product.name.localeCompare(b.product.name, 'nl'));
}

// Overzichten (sortering Plek):
// strikt in de volgorde van de plekken uit Winkels en plekken. Geeft
// [{ item, label }] om met tussenregels te tonen:
//   1. per plek in store.spots-volgorde: eerst wat er echt ligt (eigen of
//      geleerde plek, op geleerde volgorde, dan naam), dan "Kaas (gok)" (gok via
//      een plek: lijkt op of zelfde categorie);
//   2. daarna gokken zonder plek per categorie ("Vis (gok)"), in de standaard-
//      volgorde van de categorieën, binnen een categorie op naam;
//   3. onderaan "Zonder plek" (niet in te delen), op naam.
// De lijst en de winkel gebruiken placeGroups (route met gokken ertussen).
export function spotOrderGroups(state, storeId, items) {
  const known = knownPlaces(state, storeId);
  const spots = state.stores[storeId]?.spots || [];
  const idx = new Map(spots.map((sp, i) => [sp.id, i]));
  const rows = items.map((item) => {
    const r = routeInfo(state, storeId, item.productId, known);
    const product = state.products[item.productId];
    const name = product?.name || '';
    const real = r.source === 'learned' || r.source === 'own';
    if (r.spotId && idx.has(r.spotId)) {
      const i = idx.get(r.spotId);
      return { item, name, label: spots[i].name + (real ? '' : ' (gok)'), key: [0, i, real ? 0 : 1, real ? r.pos : 0] };
    }
    if (r.source !== 'other' && product && product.cat !== OTHER) {
      const cat = category(product.cat);
      return { item, name, label: `${cat.name} (gok)`, key: [1, defaultPos(cat.id) ?? UNKNOWN_POS, 0, 0], cat: cat.id };
    }
    return { item, name, label: 'Zonder plek', key: [2, 0, 0, 0] };
  });
  rows.sort((a, b) => {
    for (let k = 0; k < 4; k++) if (a.key[k] !== b.key[k]) return a.key[k] - b.key[k];
    return (a.cat || '').localeCompare(b.cat || '') || a.name.localeCompare(b.name, 'nl');
  });
  return rows.map(({ item, label }) => ({ item, label }));
}

// Tussenregels per plek, voor een lijst die al op route staat (sortForStore).
// Geeft [{ item, label }] in de volgorde om te tonen. Label per product:
//   eigen of geleerde plek        → "Kaas"
//   gok via een plek (lijkt op…)  → "Kaas (gok)", direct onder de echte "Kaas"
//                                   (achter het laatste product met die plek);
//   gok via de categorie          → "Vis (gok)" (categorienaam), op de gok-plek;
//   geleerde volgorde zonder plek → ook "Vis (gok)": de volgorde is echt, de plek niet;
//   niet in te delen ('other')    → "Zonder plek" (staat al onderaan, UNKNOWN_POS).
export function placeGroups(state, storeId, items) {
  const known = knownPlaces(state, storeId);
  const store = state.stores[storeId];
  const info = items.map((item) => {
    const r = routeInfo(state, storeId, item.productId, known);
    const spot = store?.spots.find((x) => x.id === r.spotId) || null;
    const guess = r.source !== 'learned' && r.source !== 'own';
    const product = state.products[item.productId];
    let label = 'Zonder plek';
    if (spot) label = guess ? `${spot.name} (gok)` : spot.name;
    else if (r.source !== 'other' && product && product.cat !== OTHER) label = `${category(product.cat).name} (gok)`;
    return { item, label, spotId: spot?.id || null, guess };
  });
  // Gokken met een plek die ook echte producten heeft: daar direct achter.
  const hasReal = new Set(info.filter((x) => !x.guess && x.spotId).map((x) => x.spotId));
  const moving = (x) => x.guess && x.spotId && hasReal.has(x.spotId);
  const out = info.filter((x) => !moving(x));
  for (const x of info.filter(moving)) {
    let at = -1;
    out.forEach((y, k) => { if (y.spotId === x.spotId) at = k; });
    out.splice(at + 1, 0, x);
  }
  // guess: true als het label geen zekere plek is (gok, of geleerde volgorde zonder plek).
  // spotId: de (gegokte) plek, of null (dan is het een categorie-gok of Zonder plek).
  return out.map(({ item, label, guess, spotId }) => ({ item, label, guess: guess || !spotId, spotId }));
}

// Blokken voor Winkelen (1.6.5.4): één blok per plek, op route.
// groups = uitvoer van placeGroups ([{ item, label, guess, spotId }]).
// - Echte plek (eigen of geleerd): blok met die plek als kopje (kind 'spot').
// - Gok via een plek (lijkt op…): bij het blok van die plek als dat er direct voor
//   staat (placeGroups zet hem achter de echte producten van die plek); anders een
//   eigen blok met de plek als rustig kopje (kind 'guess', "? Kaas").
//   guess: true → lichtere kleurband.
// - Plek nog onbekend (gok via de categorie): eigen blok met de categorienaam
//   als rustig kopje (kind 'cat', label zonder "(gok)"), op zijn plek in de route.
// - "Zonder plek": eigen blok (kind 'none'), staat al onderaan.
// Geeft [{ label, kind: 'spot'|'guess'|'cat'|'none', spotId, items: [{ item, guess }] }].
export function shopBlocks(groups) {
  const blocks = [];
  let cur = null;
  const start = (label, kind, spotId = null) => { cur = { label, kind, spotId, items: [] }; blocks.push(cur); };
  const bare = (label) => label.replace(/ \(gok\)$/, '');
  for (const { item, label, guess, spotId } of groups) {
    if (label === 'Zonder plek') { if (cur?.kind !== 'none') start(label, 'none'); }
    else if (!guess) { if (cur?.kind !== 'spot' || cur.spotId !== spotId) start(label, 'spot', spotId); }
    else if (spotId) { if (cur?.spotId !== spotId) start(bare(label), 'guess', spotId); }
    else if (cur?.kind !== 'cat' || cur.label !== bare(label)) start(bare(label), 'cat');
    cur.items.push({ item, guess: !!guess && label !== 'Zonder plek' });
  }
  return blocks;
}

// Over hoeveel tegels mag de naam van een plek doorlopen (Winkelen als tegels, v1.20.1)?
// index = plaats van de eerste tegel in het raster (vanaf 0), count = tegels van die plek,
// cols = kolommen. Niet verder dan de plek zelf, en niet verder dan het einde van de rij.
export function flowSpan(index, count, cols) {
  return Math.max(1, Math.min(count, cols - (index % cols)));
}

// Huidige plek in Winkelen (v1.20.0, Erwin): bij welke blokken van de route sta je nu?
// open        items die je nog moet halen (listItems, niet afgevinkt)
// routeSpotId plek die je bij Route vastleggen hebt gekozen; die gaat altijd voor
// last        het laatst afgevinkte item op dit toestel (uit listItems), of null
// Geeft de nummers van de blokken in listBlocks(state, storeId, open, 'route'):
// - Route vastleggen: elk blok van die plek; ligt daar niets meer, dan geen;
// - anders het blok waar last in hoort. Is daar niets meer te halen, dan het volgende blok;
// - niets afgevinkt, een andere winkel, of langer dan TRIP_GAP geleden: geen ([]).
// Om het blok van last te vinden doen we alsof het nog gehaald moet worden. Het eerste
// open product in dat blok (of daarna) wijst dan het blok in de echte lijst aan.
export function currentBlocks(state, storeId, open, { routeSpotId = null, last = null } = {}, t = Date.now()) {
  const blocks = listBlocks(state, storeId, open, 'route');
  const ofSpot = (id) => blocks.flatMap((b, i) => (b.spotId === id ? [i] : []));
  if (routeSpotId) return ofSpot(routeSpotId);
  if (!last || last.storeId !== storeId || t - (last.checkedAt || 0) > TRIP_GAP) return [];
  // Net vastgelegde plek: telt pas bij Klaar mee in de route, maar je stond er wel.
  if (last.spotId && ofSpot(last.spotId).length) return ofSpot(last.spotId);
  const all = listBlocks(state, storeId, [...open, last], 'route');
  const at = all.findIndex((b) => b.items.some((x) => x.item.id === last.id));
  const next = all.slice(at).flatMap((b) => b.items).find((x) => x.item.id !== last.id);
  const i = next ? blocks.findIndex((b) => b.items.some((x) => x.item.id === next.item.id)) : -1;
  return i < 0 ? [] : [i];
}

// ---------- Sorteren van de lijst (Winkelen en minilijst op Zoeken) ----------
// mode: 'route' (op looproute, met plekkoppen), 'az' (alfabetisch) of 'soort'
// (per categorie, in de volgorde van CATEGORIES). Eén gedeelde instelling in de app.
export const LIST_SORTS = ['route', 'az', 'soort'];

// Lijst-items in de volgorde van de gekozen sortering (zonder koppen).
export function sortList(state, storeId, items, mode) {
  if (mode === 'az') return sortByName(items);
  if (mode === 'soort') return sortByCategory(items);
  return storeId ? sortForStore(state, storeId, items) : sortByName(items);
}

// Op categorie (volgorde van CATEGORIES, "anders" laatst), binnen een categorie op naam.
export function sortByCategory(items) {
  const idx = new Map(CATEGORIES.map((c, i) => [c.id, i]));
  const at = (i) => idx.get(category(i.product.cat).id) ?? 999;
  return [...items].sort((a, b) => at(a) - at(b) || a.product.name.localeCompare(b.product.name, 'nl'));
}

// Blokken voor Winkelen: [{ label, kind, spotId, items: [{ item, guess }] }] (zie shopBlocks).
// route: blokken per plek; az: één blok zonder kop; soort: een blok per categorie
// met de categorienaam als kop (kind 'cat'). Alleen bij route zijn er gokken (guess).
export function listBlocks(state, storeId, items, mode) {
  if (mode === 'az') {
    return items.length ? [{ label: '', kind: 'none', spotId: null, items: sortByName(items).map((item) => ({ item, guess: false })) }] : [];
  }
  if (mode === 'soort') {
    const blocks = [];
    for (const item of sortByCategory(items)) {
      const c = category(item.product.cat);
      let cur = blocks[blocks.length - 1];
      if (!cur || cur.catId !== c.id) { cur = { label: c.name, kind: 'cat', spotId: null, catId: c.id, items: [] }; blocks.push(cur); }
      cur.items.push({ item, guess: false });
    }
    return blocks;
  }
  return shopBlocks(placeGroups(state, storeId, sortForStore(state, storeId, items)));
}

// ---------- Plekken leren in de winkel (manier B) ----------
// Je loopt door de winkel en geeft aan bij welke plek je bent; wat je afvinkt,
// krijgt die plek als eigen plek (ook bij importeren met plek-koppen).
// Andere producten die erop lijken, volgen vanzelf (routeInfo 'like').
// Geeft true, of false als de plek of het product niet (meer) bestaat.
export function assignSpot(state, storeId, productId, spotId, t = Date.now()) {
  const store = state.stores[storeId];
  const product = state.products[productId];
  if (!store || !product || !hasSpot(store, spotId)) return false;
  if ((getPlacement(state, storeId, productId)?.spotId ?? null) !== spotId) setProductSpot(state, storeId, productId, spotId, t);
  return true;
}

// ---------- Leren uit de afvinkvolgorde ----------
// Gebeurt bij Klaar met boodschappen (finishShopping). `total` = aantal producten van het
// bezoek, ook wat je niet haalde. Elk product telt als rang 0..1 in dat bezoek.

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
    if (!!p.loose !== !!remote.products[rid].loose) continue; // los item en gewoon product zijn niet hetzelfde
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
    for (const r of live(s.recipes || {})) {
      for (const i of r.items) if (i.productId === p.id) { i.productId = rid; r.updatedAt = t; }
    }
    delete s.products[p.id];
  }
  // Recepten: alleen hetzelfde als naam én ingrediënten gelijk zijn. Twee verschillende
  // recepten "Pannenkoeken" blijven allebei.
  const recipeKey = (r) => [r.name, ...r.items.map((i) => i.text)].map(norm).join('|');
  const rRecipes = new Map(live(remote.recipes || {}).map((r) => [recipeKey(r), r.id]));
  for (const r of live(s.recipes || {})) {
    const rid = rRecipes.get(recipeKey(r));
    if (!rid || rid === r.id || remoteHas('recipes', r.id)) continue;
    delete s.recipes[r.id];
    for (const i of live(s.list)) {
      if (i.parts?.some((p) => p.recipeId === r.id)) Object.assign(i, { parts: i.parts.map((p) => (p.recipeId === r.id ? { ...p, recipeId: rid } : p)), updatedAt: t });
    }
  }
  const only = {
    products: shown(s).filter((p) => !remoteHas('products', p.id)).map((p) => p.name),
    stores: live(s.stores).filter((x) => !remoteHas('stores', x.id)).map((x) => x.name),
    recipes: live(s.recipes || {}).filter((r) => !remoteHas('recipes', r.id)).map((r) => r.name),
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
export function normalizeState(s, catOf = () => OTHER, gids = null) {
  if (!s || typeof s !== 'object' || !s.products) return newState();
  const out = structuredClone(s);
  for (const coll of COLLECTIONS) out[coll] = out[coll] || {};
  for (const r of Object.values(out.recipes)) if (!Array.isArray(r.items)) r.items = [];
  for (const p of Object.values(out.products)) {
    const known = p.cat && category(p.cat).id === p.cat;
    if (!known) p.cat = category(catOf(p.name)).id;
    delete p.dept;
  }
  for (const st of Object.values(out.stores)) {
    st.catSpot = st.catSpot || {};
    delete st.deptSpots;
    catSpotToOwn(out, st);
  }
  // Los item opgeruimd op het ene toestel, terwijl het op het andere net op de lijst kwam?
  // Dan hoort het er weer te zijn. Elk toestel rekent hetzelfde uit (updatedAt + 1).
  for (const i of live(out.list)) {
    const p = out.products[i.productId];
    if (p?.loose && p.deleted) { delete p.deleted; p.updatedAt = (p.updatedAt || 0) + 1; }
  }
  if (gids) migrateGids(out, gids); // koppeling met de Productgids (zie migrateGids)
  mergeDoubles(out); // hetzelfde product twee keer op de lijst → één regel
  out.schema = SCHEMA_VERSION;
  return out;
}

// Schema 3: een koppeling categorie → plek wordt een eigen plek voor elk product
// van die categorie dat in deze winkel nog geen eigen plek heeft (geleerde pos
// blijft). Daarna is catSpot leeg. Altijd, niet alleen bij schema < 3: een
// toestel met een oudere versie kan nog catSpot schrijven; dat zetten we bij de
// volgende normalize (vóór merge) gewoon opnieuw om.
// updatedAt = die van de winkel, zodat twee toestellen precies hetzelfde maken.
function catSpotToOwn(s, st) {
  const pairs = Object.entries(st.catSpot).filter(([, spotId]) => st.spots?.some((x) => x.id === spotId));
  if (!Object.keys(st.catSpot).length) return;
  const t = st.updatedAt || 0;
  for (const [cat, spotId] of pairs) {
    for (const p of Object.values(s.products)) {
      if (p.deleted || p.cat !== cat) continue;
      const key = pkey(st.id, p.id);
      const pl = s.placement[key];
      const own = pl?.spotId && st.spots.some((x) => x.id === pl.spotId);
      if (own) continue;
      // +1: de omgezette plek is nieuwer dan het oude record. Anders wint bij
      // samenvoegen met een toestel op v0.24 (zelfde tijd) het record zonder plek.
      // Elk toestel rekent hetzelfde uit, dus ze blijven gelijk.
      s.placement[key] = { storeId: st.id, productId: p.id, pos: null, ...pl, spotId, updatedAt: Math.max(pl?.updatedAt || 0, t) + 1 };
    }
  }
  st.catSpot = {};
}

// Twee versies samenvoegen: per record wint de nieuwste (pick).
// resetAt: het hoogste wismoment van beide kanten telt. Records die niet nieuwer
// zijn dan dat moment komen niet mee (zie resetState).
export function merge(a, b) {
  const out = newState();
  out.resetAt = Math.max(a.resetAt || 0, b.resetAt || 0);
  for (const coll of COLLECTIONS) {
    const keys = new Set([...Object.keys(a[coll] || {}), ...Object.keys(b[coll] || {})]);
    for (const k of keys) {
      const r = pick(a[coll]?.[k], b[coll]?.[k]);
      if (r && (r.updatedAt || 0) > out.resetAt) out[coll][k] = structuredClone(r);
    }
  }
  return out;
}
