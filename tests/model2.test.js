// Tests voor het datamodel (schema 2). Draaien met Node, zonder package.json:
//   node --test tests/
// Alleen pure modules (model.js, categories.js, catalog.js): geen DOM, geen opslag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { CATALOG, guessCats, autoCat, searchCategories, searchCatalog, catalogItem, catalogMatch, matchedAlias } from '../js/catalog.js';
import { CATEGORIES, OTHER } from '../js/categories.js';

const catOf = (name) => (CATALOG.find((c) => m.fold(c.name) === m.fold(name)) || {}).cat;

test('fold: accenten, apostrofs, streepjes en spaties (schrijfwijzes 1-3)', () => {
  assert.equal(m.fold('  Crème Fraîche '), 'creme fraiche');
  assert.equal(m.fold('pinda’s'), 'pindas');
  assert.equal(m.fold("pinda's"), 'pindas');
  assert.equal(m.fold('wc-papier'), 'wc papier');
  assert.equal(m.fold('wc  papier'), 'wc papier');
  assert.equal(m.compact('wc-papier'), 'wcpapier');
  assert.equal(m.fold(null), '');
});

test('findProductByName: schrijfwijzes zijn hetzelfde product, meervoud niet', () => {
  const s = m.newState();
  const p = m.addProduct(s, { name: 'crème fraîche', cat: 'zuivel' });
  assert.equal(m.findProductByName(s, 'Creme fraiche'), p);
  const wc = m.addProduct(s, { name: 'wc-papier' });
  assert.equal(m.findProductByName(s, 'wcpapier'), wc);
  assert.equal(m.addProduct(s, { name: 'WC papier' }), wc, 'geen dubbel product');
  const t1 = m.addProduct(s, { name: 'tomaat' });
  const t2 = m.addProduct(s, { name: 'tomaten' });
  assert.notEqual(t1.id, t2.id);
});

test('addProduct/updateProduct: cat wordt gecontroleerd', () => {
  const s = m.newState();
  assert.equal(m.addProduct(s, { name: 'Kaas', cat: 'kaas' }).cat, 'kaas');
  assert.equal(m.addProduct(s, { name: 'Iets' }).cat, OTHER);
  const x = m.addProduct(s, { name: 'Ding', cat: 'bestaat-niet' });
  assert.equal(x.cat, OTHER);
  m.updateProduct(s, x.id, { cat: 'huishouden' });
  assert.equal(s.products[x.id].cat, 'huishouden');
  m.updateProduct(s, x.id, { cat: 'onzin' });
  assert.equal(s.products[x.id].cat, OTHER);
  assert.equal(s.products[x.id].dept, undefined);
});

test('rankMatches: begin, compact begin en woordbegin', () => {
  const items = [{ name: 'Rode uien' }, { name: 'Uien' }, { name: 'Wc-papier' }, { name: 'Bloemkool' }];
  const names = (q) => m.rankMatches(items, q).map((i) => i.name);
  assert.deepEqual(names('ui'), ['Uien', 'Rode uien']);
  assert.deepEqual(names('wcpap'), ['Wc-papier']);
  assert.deepEqual(names('kool'), ['Bloemkool'], 'midden in een woord (release 3)');
});

test('categorieën en catalogus kloppen met elkaar', () => {
  const ids = new Set(CATEGORIES.map((c) => c.id));
  assert.equal(ids.size, CATEGORIES.length, 'geen dubbele id');
  assert.ok(ids.has(OTHER));
  assert.ok(CATALOG.length >= 1200);
  for (const c of CATALOG) assert.ok(ids.has(c.cat), `${c.name}: ${c.cat}`);
  const names = CATALOG.map((c) => m.compact(c.name));
  assert.equal(new Set(names).size, names.length, 'geen dubbele namen in de catalogus');
});

// Oude state van schema 1, zoals die in IndexedDB of Supabase kan staan.
const oldState = () => ({
  schema: 1,
  products: {
    a: { id: 'a', name: 'Kaas', dept: 'Zuivel', updatedAt: 5 },
    b: { id: 'b', name: 'Raar ding', dept: 'X', updatedAt: 6 },
    c: { id: 'c', name: 'Bier', cat: 'alcohol', updatedAt: 7 },
  },
  stores: { s1: { id: 's1', name: 'Jumbo', spots: [{ id: 'g1', name: 'Gangpad 1' }], deptSpots: { Zuivel: 'g1' }, updatedAt: 1 } },
  list: { l1: { id: 'l1', productId: 'a', qty: '', checked: false, updatedAt: 3 } },
  placement: { 's1|a': { spotId: 'g1', pos: 0.3, updatedAt: 2 } },
});

test('normalizeState: schema 1 → 4 zonder dataverlies', () => {
  const old = oldState();
  const s = m.normalizeState(old, catOf);
  assert.equal(s.schema, 4);
  assert.equal(s.products.a.cat, 'kaas');
  assert.equal(s.products.b.cat, OTHER);
  assert.equal(s.products.c.cat, 'alcohol');
  for (const p of Object.values(s.products)) assert.equal('dept' in p, false);
  assert.equal(s.products.a.updatedAt, 5, 'updatedAt blijft');
  assert.deepEqual(s.stores.s1.catSpot, {});
  assert.equal('deptSpots' in s.stores.s1, false);
  assert.deepEqual(s.stores.s1.spots, [{ id: 'g1', name: 'Gangpad 1' }]);
  assert.deepEqual(s.placement, old.placement);
  assert.deepEqual(s.list, old.list);
  assert.ok(old.products.a.dept, 'origineel blijft ongewijzigd');
});

test('normalizeState: idempotent, zonder catOf en bij rommel', () => {
  const s = m.normalizeState(oldState(), catOf);
  assert.deepEqual(m.normalizeState(s, catOf), s);
  assert.equal(m.normalizeState(oldState()).products.a.cat, OTHER);
  for (const bad of [null, undefined, 42, 'x', {}]) assert.deepEqual(m.normalizeState(bad), m.newState());
});

test('merge van twee omgezette kopieën geeft geen dubbele records', () => {
  const a = m.normalizeState(oldState(), catOf);
  const b = m.normalizeState(oldState(), catOf);
  const s = m.merge(a, b);
  assert.equal(Object.keys(s.products).length, 3);
  assert.equal(s.products.a.cat, 'kaas');
});

// ---------- Deel 2: catSpot, routeInfo, moveSpotTo ----------

// Winkel met drie spots en een paar producten.
function shop() {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const [g1, g2, g3] = ['Gangpad 1', 'Gangpad 2', 'Bij het bier'].map((n) => m.addSpot(s, st.id, n));
  const p = (name, cat) => m.addProduct(s, { name, cat });
  return { s, st, g1, g2, g3, p };
}

test('catSpot: koppelen, verhuizen, loskoppelen, spotCats', () => {
  const { s, st, g1, g3 } = shop();
  m.toggleCatSpot(s, st.id, 'alcohol', g3.id);
  m.toggleCatSpot(s, st.id, 'kaas', g1.id);
  m.toggleCatSpot(s, st.id, 'zuivel', g1.id);
  assert.deepEqual(m.spotCats(s.stores[st.id], g1.id), ['kaas', 'zuivel'], 'routevolgorde');
  m.toggleCatSpot(s, st.id, 'kaas', g3.id); // verhuist
  assert.equal(s.stores[st.id].catSpot.kaas, g3.id);
  m.toggleCatSpot(s, st.id, 'kaas', g3.id); // uit
  assert.equal('kaas' in s.stores[st.id].catSpot, false);
  m.removeSpot(s, st.id, g3.id);
  assert.equal('alcohol' in s.stores[st.id].catSpot, false);
});

test('routeInfo: alle bronnen in de juiste volgorde', () => {
  const { s, st, g1, g2, g3, p } = shop();
  const bier = p('Bier', 'alcohol');
  const info = () => m.routeInfo(s, st.id, bier.id);

  assert.equal(info().source, 'default');
  assert.ok(info().pos > 0 && info().pos < 1);

  const wijn = p('Wijn', 'alcohol');
  m.learnCheck(s, m.startVisit(st.id, 1), wijn.id); // rang 0,5, zonder plek
  assert.deepEqual(info(), { pos: 0.5, source: 'catLearned', spotId: null }, 'mediaan van de soort');

  m.setProductSpot(s, st.id, wijn.id, g3.id);
  assert.deepEqual(info(), { pos: 2.5 / 3, source: 'catLearned', spotId: g3.id }, 'plek van de soort');

  const witbier = p('Witbier', 'alcohol');
  m.setProductSpot(s, st.id, witbier.id, g1.id);
  assert.deepEqual(info(), { pos: 0.5 / 3, source: 'like', spotId: g1.id, like: 'Witbier' }, 'lijkt op Witbier');

  m.setProductSpot(s, st.id, bier.id, g2.id);
  assert.deepEqual(info(), { pos: 1.5 / 3, source: 'own', spotId: g2.id });

  m.learnCheck(s, m.startVisit(st.id, 1), bier.id);
  assert.equal(info().source, 'learned');
  assert.equal(info().spotId, g2.id, 'eigen plek blijft het label');

  const raar = p('Raar ding');
  assert.deepEqual(m.routeInfo(s, st.id, raar.id), { pos: m.UNKNOWN_POS, source: 'other', spotId: null });
});

test('routeInfo: mediaan negeert een uitschieter', () => {
  const { s, st, p } = shop();
  const kazen = ['Gouda', 'Brie', 'Feta', 'Parmezaan'].map((n) => p(n, 'kaas'));
  const set = (prod, pos) => { s.placement[`${st.id}|${prod.id}`] = { storeId: st.id, productId: prod.id, spotId: null, pos, updatedAt: 1 }; };
  set(kazen[0], 0.40); set(kazen[1], 0.42); set(kazen[2], 0.95);
  const r = m.routeInfo(s, st.id, kazen[3].id);
  assert.equal(r.source, 'catLearned');
  assert.equal(r.pos, 0.42);
});

test('routeInfo: eigen spot die niet meer bestaat telt niet', () => {
  const { s, st, g1, p } = shop();
  const melk = p('Melk', 'zuivel');
  m.setProductSpot(s, st.id, melk.id, g1.id);
  m.removeSpot(s, st.id, g1.id);
  assert.equal(m.getPlacement(s, st.id, melk.id).spotId, null);
  assert.equal(m.routeInfo(s, st.id, melk.id).source, 'default');
});

test('moveSpotTo wist pos van producten in verschoven spots', () => {
  const { s, st, g1, g2, g3, p } = shop();
  const a = p('Kaas', 'kaas'), b = p('Bier', 'alcohol'), c = p('Melk', 'zuivel');
  m.setCatSpot(s, st.id, 'kaas', g1.id);
  m.setProductSpot(s, st.id, b.id, g3.id);
  for (const x of [a, b, c]) m.learnCheck(s, m.startVisit(st.id, 1), x.id);
  m.moveSpotTo(s, st.id, g3.id, 1); // g1, g3, g2: g3 en g2 verschuiven
  assert.deepEqual(s.stores[st.id].spots.map((x) => x.id), [g1.id, g3.id, g2.id]);
  assert.notEqual(m.getPlacement(s, st.id, a.id).pos, null, 'g1 bleef staan');
  assert.equal(m.getPlacement(s, st.id, b.id).pos, null, 'eigen spot g3 verschoof');
  assert.notEqual(m.getPlacement(s, st.id, c.id).pos, null, 'geen spot: blijft');
  assert.equal(m.routeInfo(s, st.id, b.id).pos, 1.5 / 3);
  m.moveSpotTo(s, st.id, g1.id, 99); // begrensd: naar achteren
  assert.equal(s.stores[st.id].spots.at(-1).id, g1.id);
  m.moveSpot(s, st.id, g1.id, +1); // buiten de lijst: niets
  assert.equal(s.stores[st.id].spots.at(-1).id, g1.id);
});

test('learnCheck: standaardroute is een gok, spot telt mee', () => {
  const { s, st, g1, p } = shop();
  const a = p('Appels', 'groente-fruit');
  const v = m.startVisit(st.id, 3); v.count = 2; // als laatste afgevinkt: rang 1
  m.learnCheck(s, v, a.id);
  assert.equal(m.getPlacement(s, st.id, a.id).pos, 1, 'gok telt niet mee');
  const b = p('Peren', 'groente-fruit');
  m.setProductSpot(s, st.id, b.id, g1.id); // spotPos 1/6
  const v2 = m.startVisit(st.id, 3); v2.count = 2;
  m.learnCheck(s, v2, b.id);
  assert.ok(Math.abs(m.getPlacement(s, st.id, b.id).pos - (0.7 / 6 + 0.3)) < 1e-9);
});

test('sortForStore: volgorde volgt routeInfo, anders onderaan', () => {
  const { s, st, g1, g3, p } = shop();
  const items = [p('Raar ding'), p('Bier', 'alcohol'), p('Appels', 'groente-fruit'), p('Kaas', 'kaas')]
    .map((prod) => m.addToList(s, prod.id));
  m.setCatSpot(s, st.id, 'kaas', g1.id);
  m.setCatSpot(s, st.id, 'alcohol', g3.id);
  const names = m.sortForStore(s, st.id, m.listItems(s)).map((i) => i.product.name);
  assert.deepEqual(names, ['Appels', 'Kaas', 'Bier', 'Raar ding']);
  assert.equal(items.length, 4);
});

// ---------- Release 2: tekst voor de plek ----------

test('placeText: tekst per bron uit routeInfo', () => {
  const { s, st, g1, g3, p } = shop();
  const bier = p('Bier', 'alcohol');
  const txt = () => m.placeText(s, st.id, bier.id);
  assert.deepEqual(txt(), { text: 'plek nog onbekend', known: false, label: '' });
  const wijn = p('Wijn', 'alcohol');
  m.learnCheck(s, m.startVisit(st.id, 1), wijn.id);
  assert.deepEqual(txt(), { text: 'door de categorie', known: true, label: 'Padvinker denkt:' });
  assert.deepEqual(m.placeText(s, st.id, wijn.id), { text: 'alleen de volgorde, nog geen plek', known: true, label: 'Geleerd in de winkel:' });
  m.setProductSpot(s, st.id, wijn.id, g3.id);
  assert.deepEqual(txt(), { text: 'Bij het bier (door de categorie)', known: true, label: 'Padvinker denkt:' });
  assert.deepEqual(m.placeText(s, st.id, wijn.id), { text: 'Bij het bier', known: true, label: 'Zelf gekozen:' });
  m.setProductSpot(s, st.id, p('Witbier', 'alcohol').id, g1.id);
  assert.deepEqual(txt(), { text: 'Gangpad 1 (zoals Witbier)', known: true, label: 'Padvinker denkt:' });
  m.setProductSpot(s, st.id, bier.id, g1.id);
  assert.deepEqual(txt(), { text: 'Gangpad 1', known: true, label: 'Zelf gekozen:' });
  assert.deepEqual(m.placeText(s, st.id, p('Raar ding').id), { text: 'plek nog onbekend', known: false, label: '' });
});

// ---------- Release 3: schrijfwijzes 4, 5 en 8 ----------

test('rankMatches: volgorde exact, begin, woordbegin, meervoud, midden', () => {
  const items = ['Melkchocolade', 'Halfvolle melk', 'Melk', 'Karnemelk', 'Tomaat', 'Cherrytomaten', 'Appels', 'Bloemkool', 'Kool']
    .map((name) => ({ name }));
  const names = (q) => m.rankMatches(items, q).map((i) => i.name);
  assert.deepEqual(names('melk'), ['Melk', 'Melkchocolade', 'Halfvolle melk', 'Karnemelk']);
  assert.deepEqual(names('tomaten'), ['Tomaat', 'Cherrytomaten'], 'meervoud vindt enkelvoud; daarna midden in een woord');
  assert.deepEqual(names('kaas'), [], 'korte stam vindt niet Karnemelk');
  assert.deepEqual(names('appels'), ['Appels']);
  assert.deepEqual(names('bloemkolen'), ['Bloemkool']);
  assert.deepEqual(names('appel'), ['Appels'], 'begin');
  assert.deepEqual(names('kool'), ['Kool', 'Bloemkool']);
  assert.deepEqual(names('ko'), ['Kool'], 'midden pas vanaf 3 letters');
  assert.deepEqual(names(''), items.map((i) => i.name), 'leeg: alles');
});

test('stem: enkelvoud en meervoud komen samen', () => {
  for (const [a, b] of [['tomaat', 'tomaten'], ['ui', 'uien'], ['appel', 'appels'], ['kip', 'kippen'], ['boon', 'bonen'],
    ['aardappel', 'aardappelen'], ['banaan', 'bananen'], ['paprika', 'paprikas']]) {
    assert.equal(m.stem(a), m.stem(b), `${a} / ${b}`);
  }
});

test('spellingMatches: één letter verschil, alleen vanaf 5 letters', () => {
  const items = ['Courgette', 'Komkommer', 'Wortels', 'Prei', 'Rode ui'].map((name) => ({ name }));
  const sp = (q) => m.spellingMatches(items, q).map((i) => i.name);
  assert.deepEqual(sp('courgete'), ['Courgette'], 'letter eraf');
  assert.deepEqual(sp('komkomer'), ['Komkommer']);
  assert.deepEqual(sp('wrotels'), ['Wortels'], 'omgewisseld');
  assert.deepEqual(sp('wortels'), [], 'exact is geen tikfout');
  assert.deepEqual(sp('prie'), [], 'te kort');
  assert.deepEqual(sp('courgxtte'), ['Courgette'], 'letter anders');
  assert.deepEqual(sp('corgxtte'), [], 'twee fouten');
});

test('splitNames: komma en puntkomma', () => {
  assert.deepEqual(m.splitNames('melk, brood,kaas ;  eieren,, '), ['melk', 'brood', 'kaas', 'eieren']);
  assert.deepEqual(m.splitNames('melk'), ['melk']);
  assert.deepEqual(m.splitNames(''), []);
});

// ---------- Release 4: categorie raden en zoeken ----------

test('guessCats/autoCat: catalogus, categoriewoord, woorddeel', () => {
  assert.equal(autoCat('Melk'), 'zuivel', 'catalogus');
  assert.equal(autoCat('fris'), 'fris-water-sap', 'categoriewoord');
  assert.equal(autoCat('Boerenkool'), 'groente-fruit', 'laatste woorddeel: kool');
  assert.equal(autoCat('Roggebrood'), 'brood');
  assert.equal(autoCat('Kattenbrokken'), 'huisdier');
  assert.equal(autoCat('Raar ding'), OTHER, 'geen gok: nog niet ingedeeld');
  assert.ok(guessCats('Tandpasta').length <= 3);
  assert.ok(!guessCats('Tandpasta').includes(OTHER));
});

test('searchCategories: naam, zoekwoord en via de catalogus', () => {
  const names = (t) => searchCategories(t).map((c) => c.id);
  assert.equal(names('')[0], 'groente-fruit', 'leeg: routevolgorde');
  assert.equal(names('').at(-1), OTHER, "'anders' achteraan");
  assert.equal(names('fris')[0], 'fris-water-sap');
  assert.equal(names('kaa')[0], 'kaas');
  assert.equal(names('koek')[0], 'koek-snoep', 'naam vóór zoekwoord');
  assert.ok(names('kool').includes('groente-fruit'), 'via catalogus');
  assert.ok(!names('kaas').includes(OTHER));
});

// ---------- Release 6: plekken leren in de winkel ----------

test('assignSpot: alleen een eigen plek, de soort blijft erbuiten', () => {
  const { s, st, g1, g2, p } = shop();
  const melk = p('Melk', 'zuivel'), raar = p('Raar ding'), kaas = p('Kaas', 'kaas');
  const r1 = m.assignSpot(s, st.id, melk.id, g1.id);
  assert.equal(r1, true);
  assert.deepEqual(s.stores[st.id].catSpot, {}, 'geen koppeling categorie → plek');
  assert.deepEqual(m.routeInfo(s, st.id, melk.id), { pos: 0.5 / 3, source: 'own', spotId: g1.id });
  const before = m.getPlacement(s, st.id, melk.id).updatedAt;
  m.assignSpot(s, st.id, melk.id, g1.id, before + 5);
  assert.equal(m.getPlacement(s, st.id, melk.id).updatedAt, before, 'zelfde plek: niets veranderd');
  m.assignSpot(s, st.id, raar.id, g2.id);
  assert.equal(m.getPlacement(s, st.id, raar.id).spotId, g2.id, 'ook zonder soort');
  assert.equal(m.assignSpot(s, st.id, kaas.id, 'bestaat-niet'), false);
});

test('Terugzetten na Klaar: plek, volgorde, teller en mandje zoals ze waren', () => {
  const { s, st, g1, g2, p } = shop();
  const melk = p('Melk', 'zuivel'), yog = p('Yoghurt', 'zuivel');
  m.setProductSpot(s, st.id, yog.id, g2.id);
  m.learnCheck(s, m.startVisit(st.id, 1), yog.id);
  const before = structuredClone(m.getPlacement(s, st.id, yog.id));
  [melk, yog].forEach((x, n) => m.setChecked(s, m.addToList(s, x.id).id, true, 1000 + n, { storeId: st.id, spotId: g1.id }));
  assert.equal(m.getPlacement(s, st.id, yog.id).spotId, g2.id, 'afvinken verandert de plek nog niet');
  const rec = m.finishShopping(s, {}, 2000);
  assert.equal(m.getPlacement(s, st.id, yog.id).spotId, g1.id);
  assert.equal(m.listItems(s).length, 0);
  assert.equal(s.products[melk.id].useCount, 1);
  m.undoFinish(s, rec, 3000);
  const y = m.getPlacement(s, st.id, yog.id), ml = m.getPlacement(s, st.id, melk.id);
  assert.deepEqual([y.spotId, y.pos], [before.spotId, before.pos]);
  assert.deepEqual([ml.spotId, ml.pos], [null, null], 'geleerde pos van dit bezoek ook terug');
  assert.equal(s.products[melk.id].useCount, 0);
  assert.equal(m.listItems(s).filter((i) => i.checked).length, 2);
});

// ---------- Release 10: catalogus met aliassen ----------
test('aliassen: geen botsing met een naam of een andere alias', () => {
  const names = new Set(CATALOG.map((c) => m.compact(c.name)));
  const seen = new Map();
  for (const c of CATALOG) {
    for (const a of c.aliases) {
      const k = m.compact(a);
      assert.ok(!names.has(k), `alias "${a}" van ${c.name} is ook een naam`);
      assert.ok(!seen.has(k), `alias "${a}" bij ${c.name} en ${seen.get(k)}`);
      seen.set(k, c.name);
    }
  }
  assert.ok(seen.size >= 100);
});

test('aliassen: zoeken, categorie, en de naam van de gebruiker blijft', () => {
  const first = (q) => searchCatalog(q)[0]?.name;
  assert.equal(first('spa'), 'Water', 'exacte alias vóór "begint met" (Spaghetti)');
  assert.equal(first('toiletpapier'), 'Wc-papier', 'exacte alias vóór woordbegin');
  assert.equal(first('kecap'), 'Ketjap');
  assert.ok(searchCatalog('spa r').some((c) => c.name === 'Bruisend water'), 'alias begint ermee');
  assert.equal(matchedAlias(catalogItem('Ketjap'), 'kecap'), 'kecap');
  assert.equal(matchedAlias(catalogItem('Ketjap'), 'ketj'), null, 'naam past zelf: geen hint');
  assert.equal(catalogItem('kecap'), null, 'catalogItem: alleen de echte naam');
  assert.equal(catalogMatch('kecap')?.name, 'Ketjap');
  assert.equal(autoCat('nutella'), 'beleg', 'categorie via alias');
  assert.equal(autoCat('toiletpapier'), 'huishouden');
  // Zonder aliasesOf (eigen producten): geen aliassen.
  assert.equal(m.rankMatches([{ name: 'Water', aliases: ['spa'] }], 'spa').length, 0);
});

// ---------- v0.24.0: betere gok, plek bij leren, deels terugzetten ----------
test('guessCats: namen met details, merken en bijsturen', () => {
  const cases = {
    'Melk bio halfvol, groot pak': 'zuivel', // eerste woord, vulwoorden tellen niet
    'Chips paprika': 'chips-noten', // eerder in de naam wint
    'Azijn witte/witte wijn': 'sauzen-olie',
    'Tonijn blikje per 3 op water': 'conserven-soep', // "tonijn in blik"
    'Augurken, zoet zuur': 'conserven-soep',
    'Aardappels kruimig': 'groente-fruit', // meervoud
    'Sjalotjes': 'groente-fruit', // verkleinwoord
    'Knakworstjes': 'vleeswaren',
    'Aarbeien': 'groente-fruit', // tikfout
    'Paprika poeder mild': 'kruiden', // los = aan elkaar
    'Lays BBQ ham': 'chips-noten', // merk
    'Vaatwasser onthardingszout': 'huishouden',
    'Vega spekjes': 'vega',
    'IJs vegan': 'diepvries',
    'Croissant diepvries': 'diepvries',
    'Salade: zalm': 'maaltijden',
    'Lasagne kruiden zakje': 'kruiden',
    'Tomaten gepelde blik': 'conserven-soep', // blik bij groente
    'Vaseline klein pot': 'verzorging', // "pot" telt niet als conserven
    'Kattenvoer: blikjes Gourmet': 'huisdier',
  };
  for (const [name, cat] of Object.entries(cases)) assert.equal(guessCats(name, 1)[0], cat, name);
  assert.deepEqual(guessCats('Let op ingrediënten'), [], 'alleen vulwoorden: geen gok');
});

test('categorieën: voorbeelden kloppen met de catalogus', () => {
  for (const c of CATEGORIES) {
    if (c.id === OTHER) continue;
    assert.ok(c.examples, `${c.id} heeft voorbeelden`);
    for (const w of c.examples.split(', ')) {
      const hit = catalogMatch(w);
      assert.ok(!hit || hit.cat === c.id, `voorbeeld "${w}" van ${c.id} staat in de catalogus bij ${hit?.cat}`);
    }
  }
});

test('learnCheck met plek: pos blijft binnen die plek', () => {
  const { s, st, g1, g3, p } = shop();
  const bier = p('Bier', 'alcohol');
  const v = m.startVisit(st.id, 10); // eerste van 10: rang 0, zou naar voren trekken
  m.assignSpot(s, st.id, bier.id, g3.id);
  m.learnCheck(s, v, bier.id, Date.now(), g3.id);
  const pos = m.getPlacement(s, st.id, bier.id).pos;
  assert.ok(pos >= 2 / 3 && pos <= 1, `pos ${pos} in plek 3 van 3`);
  const w = m.startVisit(st.id, 1);
  m.learnCheck(s, w, bier.id, Date.now(), g1.id);
  assert.ok(m.getPlacement(s, st.id, bier.id).pos <= 1 / 3, 'en andersom: binnen plek 1');
});

// Helper: producten op de lijst en in deze volgorde afgevinkt, elke minuut één.
const pick = (s, st, ps, { t0 = 1e6, spotId = null } = {}) =>
  ps.map((x, n) => m.setChecked(s, m.addToList(s, x.id).id, true, t0 + n * 60000, { storeId: st.id, spotId }));
const posOf = (s, st, x) => m.getPlacement(s, st.id, x.id)?.pos ?? null;

test('finishShopping: uitgevinkte plek telt niet, de rest wel', () => {
  const { s, st, g1, g2, p } = shop();
  const melk = p('Melk', 'zuivel'), yog = p('Yoghurt', 'zuivel'), bier = p('Bier', 'alcohol');
  m.setProductSpot(s, st.id, yog.id, g2.id);
  pick(s, st, [melk, yog, bier], { spotId: g1.id });
  m.finishShopping(s, { skipSpots: new Set([yog.id, bier.id]) }, 2e6);
  assert.equal(m.getPlacement(s, st.id, melk.id).spotId, g1.id, 'melk blijft');
  assert.equal(m.getPlacement(s, st.id, yog.id).spotId, g2.id, 'yoghurt houdt zijn eigen plek');
  assert.equal(m.getPlacement(s, st.id, bier.id)?.spotId ?? null, null, 'bier wist niets: nog steeds niets');
  assert.equal(s.products[bier.id].useCount, 1, 'wel gekocht');
});

test('afvinken leert pas bij Klaar; heen en weer tikken laat geen spoor na', () => {
  const run = (wobble) => {
    const { s, st, p } = shop();
    const ps = ['Aap', 'Noot', 'Mies'].map((n) => p(n));
    const items = ps.map((x) => m.addToList(s, x.id));
    if (wobble) for (let n = 0; n < 5; n++) { m.setChecked(s, items[2].id, true, 10 + n, { storeId: st.id }); m.setChecked(s, items[2].id, false, 11 + n); }
    items.forEach((i, n) => m.setChecked(s, i.id, true, 1000 + n, { storeId: st.id }));
    assert.deepEqual(ps.map((x) => posOf(s, st, x)), [null, null, null], 'voor Klaar niets geleerd');
    assert.deepEqual(ps.map((x) => s.products[x.id].useCount || 0), [0, 0, 0]);
    m.finishShopping(s, {}, 2000);
    assert.deepEqual(ps.map((x) => s.products[x.id].useCount), [1, 1, 1]);
    return ps.map((x) => posOf(s, st, x));
  };
  assert.deepEqual(run(true), run(false));
  assert.deepEqual(run(false), [0, 0.5, 1]);
});

test('finishShopping: Nee = wel gekocht, geen volgorde of plek', () => {
  const { s, st, g1, p } = shop();
  const a = p('Aap'), b = p('Noot');
  pick(s, st, [a, b], { spotId: g1.id });
  m.finishShopping(s, { learn: false }, 2e6);
  assert.deepEqual([posOf(s, st, a), posOf(s, st, b), m.getPlacement(s, st.id, a.id)], [null, null, null]);
  assert.equal(s.products[a.id].useCount, 1);
  assert.equal(m.listItems(s).length, 0);
});

test('finishShopping: niet gehaald telt mee in het totaal en blijft staan; één product leert geen volgorde', () => {
  const { s, st, p } = shop();
  const [a, b, c, d] = ['Aap', 'Noot', 'Mies', 'Wim'].map((n) => p(n));
  m.addToList(s, c.id); m.addToList(s, d.id);
  pick(s, st, [a, b]);
  m.finishShopping(s, {}, 1e6 + 120000);
  assert.equal(posOf(s, st, a), 0);
  assert.ok(Math.abs(posOf(s, st, b) - 1 / 3) < 1e-9, 'tweede van vier, niet bij de kassa');
  assert.equal(m.listItems(s).length, 2);
  const x = shop(), solo = x.p('Zus');
  pick(x.s, x.st, [solo]);
  m.finishShopping(x.s, {}, 2e6);
  assert.equal(posOf(x.s, x.st, solo), null);
});

test('finishShopping: twee keer gewinkeld zonder Klaar = twee bezoeken', () => {
  const { s, st, p } = shop();
  const [a, b, c, d] = ['Aap', 'Noot', 'Mies', 'Wim'].map((n) => p(n));
  pick(s, st, [a, b]);
  pick(s, st, [c, d], { t0: 1e6 + 24 * 3600e3 });
  m.finishShopping(s, {}, 1e6 + 48 * 3600e3);
  assert.deepEqual([a, b, c, d].map((x) => posOf(s, st, x)), [0, 1, 0, 1]);
});

test('oude afgevinkte regel (vóór 1.18.0) wordt niet nog eens geteld of geleerd', () => {
  const { s, st, p } = shop();
  const a = p('Aap');
  const i = m.addToList(s, a.id);
  m.updateItem(s, i.id, { checked: true, checkedAt: 5 });
  m.updateProduct(s, a.id, { useCount: 3 });
  m.finishShopping(s, {}, 100);
  assert.equal(s.products[a.id].useCount, 3);
  assert.equal(posOf(s, st, a), null);
});

test('product in het mandje opnieuw op de lijst: dezelfde regel, met hoeveelheid', () => {
  const { s, st, p } = shop();
  const a = p('Rookworst');
  const i = m.addToList(s, a.id, { qty: '2' });
  m.setChecked(s, i.id, true, 10, { storeId: st.id });
  const again = m.addToList(s, a.id);
  assert.equal(again.id, i.id);
  assert.deepEqual([again.checked, again.qty, m.listItems(s).length], [false, '2', 1]);
});

test('mergeDoubles: één regel, laatste hoeveelheid, op elk toestel dezelfde; ook bij laden', () => {
  const { s, p } = shop();
  const a = p('Rookworst');
  const row = (id, qty, updatedAt) => ({ id, productId: a.id, qty, note: '', checked: false, checkedAt: null, updatedAt });
  Object.assign(s.list, { b: row('b', '2', 10), a: row('a', '', 20), c: row('c', '1', 5) });
  const out = m.normalizeState(s);
  assert.deepEqual(m.listItems(out).map((i) => [i.id, i.qty]), [['a', '2']]);
  assert.deepEqual(m.normalizeState(out).list, out.list, 'nog eens doen verandert niets');
  // Twee toestellen met een verschillend beeld: er blijft er altijd één over.
  const x = structuredClone(s), y = structuredClone(s);
  x.list.c.updatedAt = 50;
  m.mergeDoubles(x); m.mergeDoubles(y);
  assert.equal(m.listItems(m.merge(x, y)).length, 1);
});

test('likeScore en like: lijkt op een product met een bekende plek', () => {
  assert.ok(m.likeScore('Olijfolie extra vierge', 'Olijfolie') >= 9, 'zelfde woord');
  assert.equal(m.likeScore('Sesamolie', 'Olijfolie'), 4, 'zelfde staart: olie');
  assert.ok(m.likeScore('Knoflookmayonaise', 'Mayonaise') >= 9);
  assert.ok(m.likeScore('Tomaatjes', 'Tomaten') >= 5, 'verkleinwoord en meervoud');
  assert.equal(m.likeScore('Melk', 'Honing'), 0);
  assert.equal(m.likeScore('Melk bio', 'Honing bio'), 0, 'vulwoorden tellen niet');

  const { s, st, g1, g2, p } = shop();
  const olie = p('Olijfolie', 'sauzen-olie'), mayo = p('Mayonaise', 'sauzen-olie');
  m.setProductSpot(s, st.id, olie.id, g1.id);
  m.setProductSpot(s, st.id, mayo.id, g2.id);
  const at = (name, cat) => m.routeInfo(s, st.id, p(name, cat).id);
  assert.equal(at('Sesamolie', 'sauzen-olie').spotId, g1.id, 'olie bij olie');
  assert.equal(at('Knoflookmayonaise', 'sauzen-olie').spotId, g2.id, 'mayo bij mayo');
  // Andere soort telt niet: Pindakaas (beleg) lijkt op Kaas, maar ligt niet bij de kaas.
  m.setProductSpot(s, st.id, p('Kaas', 'kaas').id, g2.id);
  assert.notEqual(at('Pindakaas', 'beleg').source, 'like');
  // Geen ketting: een product met alleen een gok is geen voorbeeld.
  const ses = Object.values(s.products).find((x) => x.name === 'Sesamolie');
  m.setProductSpot(s, st.id, olie.id, null);
  assert.notEqual(m.routeInfo(s, st.id, ses.id).source, 'like');
});

test('normalizeState schema 3: catSpot wordt eigen plekken', () => {
  const { s, st, g1, g2, p } = shop();
  const melk = p('Melk', 'zuivel'), yog = p('Yoghurt', 'zuivel'), kwark = p('Kwark', 'zuivel'), bier = p('Bier', 'alcohol');
  m.setProductSpot(s, st.id, yog.id, g2.id);               // eigen plek: blijft
  m.learnCheck(s, m.startVisit(st.id, 1), kwark.id);     // geleerd zonder plek (0,5): pos blijft
  s.stores[st.id].catSpot = { zuivel: g1.id, kaas: 'weg' }; // zoals v0.24 het schreef
  s.schema = 2;
  const n = m.normalizeState(s);
  assert.equal(n.schema, 4);
  assert.deepEqual(n.stores[st.id].catSpot, {});
  assert.equal(n.placement[`${st.id}|${melk.id}`].spotId, g1.id);
  assert.equal(n.placement[`${st.id}|${yog.id}`].spotId, g2.id);
  assert.deepEqual([n.placement[`${st.id}|${kwark.id}`].spotId, n.placement[`${st.id}|${kwark.id}`].pos], [g1.id, 0.5]);
  assert.equal(n.placement[`${st.id}|${bier.id}`], undefined);
  assert.deepEqual(m.normalizeState(n), n, 'idempotent');
  // Een ander toestel (v0.24) met dezelfde koppeling: na normalize hetzelfde.
  assert.deepEqual(m.merge(n, m.normalizeState(structuredClone(s))), n);
  // Een toestel op v0.24 zet zijn oude records (zonder omzetting) ernaast: de
  // omgezette plek wint, ook bij een record met dezelfde tijd (geleerde Kwark).
  const old = structuredClone(s);
  const mixed = m.merge(old, n);
  assert.equal(mixed.placement[`${st.id}|${kwark.id}`].spotId, g1.id);
  assert.equal(mixed.placement[`${st.id}|${melk.id}`].spotId, g1.id);
  assert.deepEqual(mixed.stores[st.id].catSpot, {});
});

test('addSpotAfter: nieuwe plek direct na de huidige (Route vastleggen)', () => {
  const { s, st, g1, g2, g3 } = shop();
  const n = m.addSpotAfter(s, st.id, 'kassa', 0); // na g1
  assert.deepEqual(s.stores[st.id].spots.map((x) => x.id), [g1.id, n.id, g2.id, g3.id]);
  assert.equal(n.name, 'Kassa', 'hoofdletter');
  const last = m.addSpotAfter(s, st.id, 'Uitgang', 3); // na de laatste = achteraan
  assert.equal(s.stores[st.id].spots.at(-1).id, last.id);
  const first = m.addSpotAfter(s, st.id, 'Ingang', -1); // -1 = vooraan
  assert.equal(s.stores[st.id].spots[0].id, first.id);
});

test('removeProduct / restoreProduct: ook van het lijstje, en weer terug', () => {
  const s = m.newState();
  const p = m.addProduct(s, { name: 'Kaas' }, 1);
  const q = m.addProduct(s, { name: 'Melk' }, 1);
  const item = m.addToList(s, p.id, {}, 2);
  m.addToList(s, q.id, {}, 2);
  const gone = m.removeProduct(s, p.id, 5);
  assert.deepEqual(gone, [item.id]);
  assert.equal(m.findProductByName(s, 'kaas'), null);
  assert.ok(s.list[item.id].deleted, 'lijstregel mee weg');
  assert.deepEqual(m.allProducts(s).map((x) => x.name), ['Melk']);
  // Ander toestel met de oude versie: na merge blijft het verwijderd.
  const old = structuredClone(s); old.products[p.id] = { ...old.products[p.id], deleted: undefined, updatedAt: 2 };
  assert.ok(m.merge(s, old).products[p.id].deleted);
  m.restoreProduct(s, p.id, gone, 6);
  assert.equal(m.findProductByName(s, 'kaas').id, p.id);
  assert.equal(s.list[item.id].deleted, undefined);
  assert.deepEqual(m.allProducts(s).map((x) => x.name), ['Kaas', 'Melk']);
});

test('maaltijdmix: mix voor ovenschotel, Kruiden voor zakjes, "Groente mix" blijft groente', () => {
  assert.equal(catalogMatch('ovenmix')?.name, 'Mix voor ovenschotel');
  assert.equal(guessCats('Bloemkool Maggi oven mix')[0], 'kruiden');
  assert.deepEqual(guessCats('Groente mix 450 gram'), ['groente-fruit']);
  assert.equal(searchCategories('mix')[0].id, 'kruiden');
});

test('byUseCount / previouslyUsed: vaakst gekocht eerst, bij gelijk aantal A–Z', () => {
  const s = m.newState();
  const c = m.addProduct(s, { name: 'Citroen' });
  const a = m.addProduct(s, { name: 'appel' });
  const b = m.addProduct(s, { name: 'Brood' });
  const d = m.addProduct(s, { name: 'Dille' });
  m.updateProduct(s, d.id, { useCount: 3 });
  // lastUsedAt telt niet meer mee: alleen aantal, dan naam.
  m.updateProduct(s, c.id, { lastUsedAt: 999 });
  assert.deepEqual(m.byUseCount([c, a, b, d]).map((p) => p.name), ['Dille', 'Appel', 'Brood', 'Citroen']);
  m.addToList(s, b.id);
  assert.deepEqual(m.previouslyUsed(s).map((p) => p.name), ['Dille', 'Appel', 'Citroen']);
});

test('mergeProducts + undoMerge: teller opgeteld, lijst en plek over, terugzetten', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const sp = m.addSpot(s, st.id, 'Groente');
  const keep = m.addProduct(s, { name: 'Aardbeien saus voor ijs' });
  const drop = m.addProduct(s, { name: 'Aarbeien saus voor ijs', imageId: 'img1' });
  m.updateProduct(s, keep.id, { useCount: 2 });
  m.updateProduct(s, drop.id, { useCount: 3 });
  m.setProductSpot(s, st.id, drop.id, sp.id);
  const item = m.addToList(s, drop.id);
  const rec = m.mergeProducts(s, keep.id, drop.id);
  assert.equal(s.products[drop.id].deleted, true);
  assert.equal(s.products[keep.id].useCount, 5);
  assert.equal(s.products[keep.id].imageId, 'img1');
  assert.equal(s.list[item.id].productId, keep.id);
  assert.equal(m.getPlacement(s, st.id, keep.id).spotId, sp.id);
  m.undoMerge(s, rec);
  assert.equal(s.products[drop.id].deleted, undefined);
  assert.equal(s.products[keep.id].useCount, 2);
  assert.equal(s.products[keep.id].imageId, null);
  assert.equal(s.list[item.id].productId, drop.id);
  assert.equal(m.getPlacement(s, st.id, keep.id).spotId, null);
  // Staat het behouden product al open op de lijst, dan vervalt de regel van de ander.
  const k2 = m.addToList(s, keep.id);
  const rec2 = m.mergeProducts(s, keep.id, drop.id);
  assert.equal(s.list[item.id].deleted, true);
  assert.equal(s.list[k2.id].deleted, undefined);
  m.undoMerge(s, rec2);
  assert.equal(s.list[item.id].deleted, undefined);
});

test('placeGroups: gok via plek onder die plek, gok via categorie "(gok)", onbekend "Zonder plek"', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const groente = m.addSpot(s, st.id, 'Groente');
  const kaas = m.addSpot(s, st.id, 'Kaas');
  const add = (name, cat, spot) => { const p = m.addProduct(s, { name, cat }); if (spot) m.setProductSpot(s, st.id, p.id, spot.id); return p; };
  add('Appels', 'groente-fruit', groente);
  add('Gouda', 'kaas', kaas);
  add('Brie', 'kaas', kaas);
  add('Feta kaas blokje', 'kaas');       // lijkt op/zelfde categorie als Gouda → Kaas (gok)
  add('Makreel', 'vis');                 // geen plek met vis → Vis (gok)
  add('Raar ding', OTHER);               // niet in te delen → Zonder plek
  const items = m.allProducts(s).map((p) => ({ productId: p.id, product: p }));
  const g = m.placeGroups(s, st.id, m.sortForStore(s, st.id, items));
  const seq = g.map((x) => `${x.label}:${x.item.product.name}`);
  const iKaas = seq.findLastIndex((x) => x.startsWith('Kaas:'));
  assert.equal(seq[iKaas + 1], 'Kaas (gok):Feta kaas blokje', seq.join(' / '));
  assert.ok(seq.includes('Vis (gok):Makreel'), seq.join(' / '));
  assert.equal(seq.at(-1), 'Zonder plek:Raar ding', seq.join(' / '));
  assert.ok(seq.indexOf('Groente:Appels') < iKaas);
});

test('spotOrderGroups: plekken in volgorde van de winkel, dan categorie-gokken, dan Zonder plek', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const groente = m.addSpot(s, st.id, 'Groente');
  const kaas = m.addSpot(s, st.id, 'Kaas');
  const add = (name, cat, spot) => { const p = m.addProduct(s, { name, cat }); if (spot) m.setProductSpot(s, st.id, p.id, spot.id); return p; };
  add('Makreel', 'vis');
  add('Gouda', 'kaas', kaas);
  add('Feta kaas blokje', 'kaas');
  add('Appels', 'groente-fruit', groente);
  add('Raar ding', OTHER);
  const items = m.allProducts(s).map((p) => ({ productId: p.id, product: p }));
  const seq = m.spotOrderGroups(s, st.id, items).map((x) => `${x.label}:${x.item.product.name}`);
  assert.deepEqual(seq, ['Groente:Appels', 'Kaas:Gouda', 'Kaas (gok):Feta kaas blokje', 'Vis (gok):Makreel', 'Zonder plek:Raar ding']);
});

test('clearList en restoreItems: nog te halen weg, mandje blijft, Terugzetten geeft dezelfde items', () => {
  const s = m.newState();
  const a = m.addProduct(s, { name: 'Melk' });
  const b = m.addProduct(s, { name: 'Brood' });
  const ia = m.addToList(s, a.id, { qty: '2' });
  const ib = m.addToList(s, b.id);
  m.setChecked(s, ib.id, true);
  const gone = m.clearList(s, 100);
  assert.deepEqual(m.listItems(s).map((i) => i.id), [ib.id], 'het afgevinkte item blijft in het mandje');
  assert.deepEqual(gone.map((i) => i.id), [ia.id]);
  assert.equal(s.list[ia.id].deleted, true, 'zacht verwijderd, voor sync');
  m.restoreItems(s, gone, 200);
  const back = m.listItems(s);
  assert.equal(back.length, 2);
  assert.equal(back.find((i) => i.id === ia.id).qty, '2');
  assert.equal(back.find((i) => i.id === ib.id).checked, true);
  assert.equal(s.list[ia.id].updatedAt, 200);
  assert.equal(s.products[b.id].useCount || 0, 0, 'pas geteld bij Klaar');
});

test('shopBlocks: blok per plek; gok via plek bij die plek (of eigen ?-blok); categorie-gok eigen blok; Zonder plek apart', () => {
  const it = (n) => ({ productId: n, product: { name: n } });
  const g = [
    { item: it('A'), label: 'Kaas (gok)', guess: true, spotId: 'k' },     // plek Kaas, maar geen echte Kaas ervoor
    { item: it('B'), label: 'Groente', guess: false, spotId: 'g' },
    { item: it('C'), label: 'Groente (gok)', guess: true, spotId: 'g' },
    { item: it('D'), label: 'Pasta (gok)', guess: true, spotId: null },
    { item: it('E'), label: 'Pasta (gok)', guess: true, spotId: null },
    { item: it('F'), label: 'Kaas', guess: false, spotId: 'k' },
    { item: it('G'), label: 'Zonder plek', guess: true, spotId: null },
  ];
  const view = m.shopBlocks(g).map((x) => `${x.kind}:${x.label}:${x.items.map((i) => i.item.productId + (i.guess ? '?' : '')).join('')}`);
  assert.deepEqual(view, ['guess:Kaas:A?', 'spot:Groente:BC?', 'cat:Pasta:D?E?', 'spot:Kaas:F', 'none:Zonder plek:G']);
});
