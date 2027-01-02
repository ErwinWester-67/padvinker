// Padvinker - zoeken voor de Zoeken-pagina (puur: geen DOM, testbaar met node --test).
//
// De Zoeken-pagina toont na typen:
// - catHits:  categorieën die zelf passen bij het woord ("ontbijt", "groen", een merk
//             als "Kellogg's"). Getoond als "▸ Categorie Ontbijt – alles bekijken".
// - spotHits: plekken in de gekozen winkel die passen ("gangpad 4", "bij het bier").
//             Getoond als "▸ Plek Gangpad 4 – wat daar ligt".
// - own:      jouw producten die passen (ook via gidsnaam, aliassen en lijkt op),
//             meest gekocht eerst (dan A–Z).
// - catalog:  artikelen uit de Productgids die passen en die je nog niet hebt (op naam of gid),
//             in de volgorde van rankMatches (beste naam-match eerst).
// - cats:     in welke categorieën de treffers zitten, met aantallen: de filterchips
//             "Groente 6". Dat is iets anders dan catHits: hier past het woord op een
//             product ín de categorie, niet op de categorie zelf.
// - countCats/countGroups: aantallen voor de balk (categorieën) en strook (groepen).
// - spelling: niets gevonden? Hooguit 3 namen die één letter verschillen ("komkomer").
//
// Hergebruikt: rankMatches/searchProducts/byUseCount/spellingMatches/routeInfo
// (model.js), searchCatalog/brandCat/CATALOG (catalog.js), CATEGORIES (categories.js).
import * as m from './model.js';
import { CATALOG, searchCatalog, brandCat, catalogItem } from './catalog.js';
import { CATEGORIES, OTHER, GROUPS, category } from './categories.js';

const REAL_CATS = CATEGORIES.filter((c) => c.id !== OTHER);

// Categorieën die zelf passen: de naam (of een woord van de naam) begint met de
// tekst, vanaf 3 letters ("ontb" → Ontbijt, "vlees" → Vlees en Vleeswaren), of de
// tekst is een merk. Zoekwoorden van een categorie (sla, hagelslag) tellen hier
// niet: die vind je als product, en de categorie dan via de chips.
export function matchingCategories(text) {
  const q = m.fold(text);
  if (q.length < 3) return [];
  const starts = (s) => { const f = m.fold(s); return f.startsWith(q) || f.split(' ').some((w) => w.startsWith(q)); };
  const out = REAL_CATS.filter((c) => starts(c.name));
  const b = brandCat(text);
  if (b && !out.some((c) => c.id === b)) out.push(category(b));
  return out;
}

// Plekken in de winkel die passen: naam begint met de tekst, of bevat hem (vanaf 3
// letters). Zonder winkel: geen.
export function matchingSpots(state, storeId, text) {
  const store = storeId && state.stores[storeId];
  const q = m.fold(text);
  if (!store || !q) return [];
  return (store.spots || []).filter((sp) => {
    const f = m.fold(sp.name);
    return f.startsWith(q) || f.split(' ').some((w) => w.startsWith(q)) || (q.length >= 3 && f.includes(q));
  });
}

// Alle eigen (niet verwijderde) producten.
const ownProducts = (state) => m.searchProducts(state, '');

// Namen waarmee een eigen product óók gevonden wordt (als alias): het gidsartikel
// (gid) en zijn aliassen, en waar het op lijkt (like). Zo vind je "Sla van de markt"
// (gid Slamix) met "slamix", en bij "slamix" ook de varianten ("Rucola-mix", lijkt op Slamix).
// Andere namen (aka) tellen net zo: staat IJsbergsla bij "Ook bekend als", dan ook "ijsberg".
const ownAliases = (p) => [...[p.gid, ...(p.aka || [])].filter(Boolean).flatMap((n) => [n, ...(catalogItem(n)?.aliases || [])]), p.like].filter(Boolean);
// Gidsartikelen die je al als product hebt (op naam, gid of andere naam): die toont de gids niet nog eens.
const haveNames = (all) => new Set(all.flatMap((p) => [m.norm(p.name), p.gid ? m.norm(p.gid) : null, ...(p.aka || []).map(m.norm)]).filter(Boolean));

// Filter voor ⚙ → Producten ("Aangepast en eigen"): dezelfde zoekregels als Lijst maken
// (naam, gidsnaam en aliassen, lijkt op, meervoud/verkleinwoord via rankMatches), maar
// alleen binnen de meegegeven lijst. Lege tekst → de lijst ongewijzigd (op naam).
export function filterOwn(list, text) {
  return m.fold(text) ? m.rankMatches(list, text, (p) => p.name, ownAliases) : list;
}

// Aantallen per categorie over een rij treffers ({ cat }), meeste eerst, dan routevolgorde.
export function countCats(hits) {
  const n = new Map();
  for (const x of hits) { const id = x.cat || OTHER; n.set(id, (n.get(id) || 0) + 1); }
  return [...n].map(([id, count]) => ({ id, n: count }))
    .sort((a, b) => b.n - a.n || category(a.id).route - category(b.id).route);
}

// Zoeken op de Zoeken-pagina. Lege tekst → null (de pagina toont dan het begin).
export function searchAll(state, text, storeId = null) {
  if (!m.fold(text)) return null;
  const all = ownProducts(state);
  const own = m.byUseCount(m.rankMatches(all, text, (p) => p.name, ownAliases));
  const ownNames = haveNames(all);
  const catalog = searchCatalog(text, ownNames);
  const spotHits = matchingSpots(state, storeId, text)
    .map((spot) => ({ spot, n: atSpot(state, storeId, spot.id).length }));
  const spelling = own.length || catalog.length ? []
    : m.spellingMatches([...all, ...CATALOG.filter((c) => !ownNames.has(m.norm(c.name)))], text).slice(0, 3);
  return {
    catHits: matchingCategories(text).map((c) => ({ cat: c, n: inCategory(state, c.id).count })),
    spotHits,
    own,
    catalog,
    cats: countCats([...own, ...catalog]),
    spelling,
  };
}

// Alles uit één categorie: eigen producten (meest gekocht eerst) en de artikelen
// uit de Productgids die je nog niet hebt (A–Z).
export function inCategory(state, catId) {
  const all = ownProducts(state);
  const ownNames = haveNames(all);
  const own = m.byUseCount(all.filter((p) => (p.cat || OTHER) === catId));
  const catalog = CATALOG.filter((c) => c.cat === catId && !ownNames.has(m.norm(c.name)))
    .sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  return { own, catalog, count: own.length + catalog.length };
}

// Eigen producten die in de winkel op deze plek liggen (of daar verwacht worden,
// zelfde bron als de labels: routeInfo), meest gekocht eerst.
export function atSpot(state, storeId, spotId) {
  if (!storeId || !spotId) return [];
  const known = m.knownPlaces(state, storeId);
  return m.byUseCount(ownProducts(state).filter((p) => m.routeInfo(state, storeId, p.id, known).spotId === spotId));
}

// Filteren op een gekozen chip: alleen treffers in die categorie (null = alles).
export function filterByCat(hits, catId) {
  return catId ? hits.filter((x) => (x.cat || OTHER) === catId) : hits;
}

// ---------- Kleurgroepen (strook links op de Zoeken-pagina) ----------
// Elke categorie hoort bij één groep (categories.js, veld group).
export const groupOf = (catId) => category(catId || OTHER).group;

// Aantallen per groep over een rij treffers ({ cat }), in de volgorde van GROUPS;
// ook groepen zonder treffers (n = 0), zodat de strook altijd compleet is.
export function countGroups(hits) {
  const n = new Map(Object.keys(GROUPS).map((id) => [id, 0]));
  for (const x of hits) { const g = groupOf(x.cat); n.set(g, (n.get(g) || 0) + 1); }
  return [...n].map(([id, count]) => ({ id, n: count }));
}

// Alleen treffers in die groep (null = alles).
export function filterByGroup(hits, groupId) {
  return groupId ? hits.filter((x) => groupOf(x.cat) === groupId) : hits;
}

// Alles uit één groep: eigen producten (meest gekocht eerst), dan de artikelen uit
// de Productgids die je nog niet hebt (A–Z). Zelfde opbouw als inCategory.
export function inGroup(state, groupId) {
  const all = ownProducts(state);
  const ownNames = haveNames(all);
  const own = m.byUseCount(all.filter((p) => groupOf(p.cat) === groupId));
  const catalog = CATALOG.filter((c) => groupOf(c.cat) === groupId && !ownNames.has(m.norm(c.name)))
    .sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  return { own, catalog, count: own.length + catalog.length };
}
