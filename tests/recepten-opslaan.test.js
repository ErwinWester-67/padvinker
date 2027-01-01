// Tests voor recepten bewaren en synchroniseren, losse items en "Altijd in huis".
// Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { parseRecipe, toRecipe, recipeRows, rememberTick, productFor } from '../js/recipe.js';
import { catalogCat } from '../js/catalog.js';
import { GIDS } from '../js/gids.js';
import { createSync } from '../js/sync.js';

const TEXT = 'Paprikaschotel\n4 personen\nhttps://voorbeeld.nl/schotel\n\nIngrediënten\n1 ui\n500 g kruimige aardappelen\n1 rode, gele en groene paprika\n1 bouquet garni\n2 el olijfolie\nstaafmixer\nBereiding\nSnijd alles.';
const save = (s, text = TEXT, t = 10) => m.saveRecipe(s, toRecipe(parseRecipe(text), s), t);
const copy = (s) => JSON.parse(JSON.stringify(s));
const load = (s) => m.normalizeState(copy(s), catalogCat, GIDS);
const indexOf = (r, text) => r.items.findIndex((i) => i.text.includes(text));
// Alle ingrediënten een product geven, zoals bij "Op mijn lijst".
const linkAll = (s, r, t = 20) => r.items.map((_, i) => productFor(s, r.id, i, t));

test('recept bewaren: naam, personen, link en ingrediënten, geen bereiding', () => {
  const s = m.newState();
  const r = save(s);
  assert.deepEqual([r.name, r.persons, r.url], ['Paprikaschotel', 4, 'https://voorbeeld.nl/schotel']);
  assert.equal(r.items.length, 6);
  assert.ok(!JSON.stringify(r).includes('Snijd'));
  assert.deepEqual(m.allRecipes(s).map((x) => x.id), [r.id]);
  // Bewaren alleen maakt nog geen producten aan.
  assert.equal(Object.keys(s.products).length, 0);
  // Alleen http(s) als link.
  assert.equal(m.saveRecipe(s, { name: 'x', url: 'javascript:alert(1)' }).url, '');
});

test('recept verwijderen en terugzetten', () => {
  const s = m.newState();
  const r = save(s);
  m.deleteRecipe(s, r.id, 20);
  assert.equal(m.allRecipes(s).length, 0);
  m.restoreRecipe(s, r.id, 30);
  assert.equal(m.allRecipes(s).length, 1);
});

test('ingrediënten worden het goede product', () => {
  const s = m.newState();
  const r = save(s);
  const [ui, aardappel, paprika, bouquet] = linkAll(s, r);
  assert.equal(ui.gid, 'Uien');
  assert.deepEqual([aardappel.name, aardappel.like, !!aardappel.loose], ['Kruimige aardappelen', 'Aardappelen', false]);
  // Twijfel: los item met de hele regel; paprika ligt toch bij de groente.
  assert.deepEqual([paprika.name, paprika.loose, paprika.cat], ['1 rode, gele en groene paprika', true, catalogCat('Paprika')]);
  assert.deepEqual([bouquet.name, bouquet.loose], ['1 bouquet garni', true]);
  // Een tweede keer geeft dezelfde producten.
  const n = Object.keys(s.products).length;
  assert.deepEqual(linkAll(s, r, 30).map((p) => p.id), r.items.map((i) => i.productId));
  assert.equal(Object.keys(s.products).length, n);
});

test('verwijderd product wordt opnieuw gezocht of gemaakt', () => {
  const s = m.newState();
  const r = save(s);
  const [ui] = linkAll(s, r);
  m.removeProduct(s, ui.id, 30);
  const again = productFor(s, r.id, 0, 40);
  assert.ok(again.id !== ui.id && !again.deleted);
  assert.equal(r.items[0].productId, again.id);
});

test('los item: niet in zoeken, suggesties en karretjes, wel op de lijst', () => {
  const s = m.newState();
  const r = save(s);
  const loose = linkAll(s, r)[2];
  m.updateProduct(s, loose.id, { useCount: 9 }, 25);
  const has = (list) => list.some((p) => p.id === loose.id);
  for (const list of [m.allProducts(s), m.searchProducts(s, ''), m.searchProducts(s, 'paprika'), m.previouslyUsed(s), m.boughtProducts(s), m.adjustedAndOwn(s)]) assert.ok(!has(list));
  assert.equal(m.findProductByName(s, loose.name), null);
  const store = m.addStore ? m.addStore(s, 'Winkel') : null;
  const item = m.addToList(s, loose.id, {}, 30);
  assert.ok(m.listItems(s).some((i) => i.productId === loose.id));
  m.setChecked(s, item.id, true, 40, { storeId: store?.id ?? null });
  const rec = m.finishShopping(s, {}, 50);
  assert.equal(m.listItems(s).length, 0);
  m.undoFinish(s, rec, 60);
  assert.equal(m.listItems(s).length, 1);
});

test('los item wordt een gewoon product als je dezelfde naam zelf toevoegt', () => {
  const s = m.newState();
  const r = save(s);
  const loose = linkAll(s, r)[3];
  const p = m.addProduct(s, { name: '1 Bouquet garni' }, 50);
  assert.equal(p.id, loose.id);
  assert.ok(!p.loose);
  assert.ok(m.searchProducts(s, 'bouquet').length);
});

test('opruimen: alleen losse items zonder recept die niet op de lijst staan', () => {
  const s = m.newState();
  const r = save(s);
  const [, aardappel, paprika, bouquet] = linkAll(s, r);
  assert.equal(m.cleanLoose(s, 30), 0);
  m.addToList(s, paprika.id, {}, 31);
  m.deleteRecipe(s, r.id, 32);
  assert.equal(m.cleanLoose(s, 33), 1);
  assert.ok(bouquet.deleted && !paprika.deleted && !aardappel.deleted);
});

test('altijd in huis: vinkje uit, "op" geldt één keer', () => {
  const s = m.newState();
  const r = save(s);
  const olie = indexOf(r, 'olijfolie');
  const row = () => recipeRows(s, r)[olie];
  assert.deepEqual([row().home, row().on], [true, false]);
  // Aantikken ("op") wordt niet onthouden.
  assert.equal(rememberTick(s, r.id, olie, true, 20), false);
  assert.equal(row().on, false);
  // Schakelaar uit: doet voortaan gewoon mee.
  const p = productFor(s, r.id, olie, 30);
  m.updateProduct(s, p.id, { home: false }, 31);
  assert.deepEqual([row().home, row().on], [false, true]);
  // Schakelaar aan bij iets anders: ook daar het vinkje uit, in elk recept.
  m.updateProduct(s, productFor(s, r.id, 0, 32).id, { home: true }, 33);
  const r2 = save(s, 'Soep\n\n2 uien\n1 prei', 40);
  assert.deepEqual(recipeRows(s, r2).map((x) => x.on), [false, true]);
});

test('ander product: het recept onthoudt het vinkje', () => {
  const s = m.newState();
  const r = save(s);
  assert.equal(rememberTick(s, r.id, 1, false, 20), true);
  assert.deepEqual(recipeRows(load(s), load(s).recipes[r.id]).map((x) => x.on), [true, false, true, true, false, false]);
});

test('laden en kopie terugzetten houden recepten, losse items en in huis', () => {
  const s = m.newState();
  const r = save(s);
  const [ui] = linkAll(s, r);
  m.updateProduct(s, ui.id, { home: true }, 30);
  for (const x of [load(s), m.restoreState(JSON.stringify(s), 99, catalogCat, GIDS)]) {
    assert.equal(x.schema, 4);
    assert.deepEqual(x.recipes[r.id].items, s.recipes[r.id].items);
    assert.equal(x.products[ui.id].home, true);
    assert.equal(x.products[r.items[2].productId].loose, true);
  }
  // Een lijst van vóór de recepten krijgt een lege verzameling.
  const old = copy(m.newState()); delete old.recipes; old.schema = 3;
  assert.deepEqual(load(old).recipes, {});
  // Omzetten is stabiel: twee keer geeft hetzelfde.
  assert.deepEqual(load(load(s)), load(s));
});

test('opnieuw beginnen wist ook recepten', () => {
  const s = m.newState();
  save(s);
  assert.deepEqual(m.merge(m.resetState(100), s).recipes, {});
});

test('producten samenvoegen: recept wijst naar het blijvende product, en terug', () => {
  const s = m.newState();
  const r = save(s);
  const drop = linkAll(s, r)[1];
  m.updateProduct(s, drop.id, { home: true }, 21);
  const keep = m.addProduct(s, { name: 'Bintjes' }, 22);
  const rec = m.mergeProducts(s, keep.id, drop.id, 30);
  assert.equal(r.items[1].productId, keep.id);
  assert.equal(keep.home, true);
  m.undoMerge(s, rec, 40);
  assert.equal(r.items[1].productId, drop.id);
  assert.equal(keep.home, undefined);
});

test('twee toestellen: recept komt over, nieuwste wijziging wint', () => {
  const a = m.newState();
  const r = save(a);
  const b = m.merge(m.newState(), copy(a));
  rememberTick(b, r.id, 0, false, 50);
  m.saveRecipe(a, { name: 'Alleen op a', items: [] }, 60);
  const ab = m.merge(a, b), ba = m.merge(b, a);
  assert.deepEqual(ab, ba);
  assert.equal(ab.recipes[r.id].items[0].on, false);
  assert.equal(m.allRecipes(ab).length, 2);
});

test('los item opgeruimd op het ene toestel, op de lijst gezet op het andere: blijft bestaan', () => {
  const a = m.newState();
  const loose = m.addLoose(a, { name: '1 bouquet garni' }, 10);
  const b = copy(a);
  m.cleanLoose(a, 50);
  m.addToList(b, loose.id, {}, 40);
  const x = load(m.merge(a, b)), y = load(m.merge(b, a));
  assert.deepEqual(x, y);
  assert.equal(m.listItems(x).length, 1);
});

test('eerste koppeling: zelfde recept één keer, ander recept met dezelfde naam blijft', () => {
  const near = m.newState(), far = m.newState();
  const mine = save(near), theirs = save(far);
  linkAll(near, mine); linkAll(far, theirs);
  const other = m.saveRecipe(near, { name: 'Paprikaschotel', items: [{ name: 'Rijst', text: '300 g rijst', productId: mine.items[0].productId }] }, 30);
  const { state, only } = m.alignNames(near, far, 90);
  assert.equal(state.recipes[mine.id], undefined);
  assert.deepEqual(only.recipes, ['Paprikaschotel']);
  assert.deepEqual(only.products, []); // losse items worden niet genoemd
  // Het overgebleven recept wijst naar het product uit de gedeelde lijst.
  assert.equal(state.recipes[other.id].items[0].productId, theirs.items[0].productId);
});

test('sync: toestel met alleen een recept is niet leeg, en het recept wordt verstuurd', async () => {
  globalThis.document ??= { hidden: true };
  let state = m.newState();
  const r = save(state);
  const pushes = [];
  const mem = {};
  const sync = createSync({
    adapter: {
      ready: async () => ({ ok: true, id: 'x' }), pull: async () => ({ state: m.newState(), version: 1 }),
      push: async (s) => { pushes.push(s); return { version: 2 }; }, subscribe: () => () => {},
    },
    getState: () => state, setState: (s) => { state = s; },
    storage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } },
  });
  await sync.syncNow();
  sync._stop();
  assert.equal(pushes[0].schema, 4);
  assert.equal(pushes[0].recipes[r.id].name, 'Paprikaschotel');
});
