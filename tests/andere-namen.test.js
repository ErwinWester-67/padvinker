// Andere namen voor een product (product.aka, v1.24.0): de gebruiker kiest zijn eigen naam, en
// Padvinker herkent het product ook in recepten, bij zoeken en bij Lijst plakken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { parseRecipe, toRecipe, recipeRows, productFor, akaQuestion, freeName } from '../js/recipe.js';
import { catalogItem } from '../js/catalog.js';
import { category } from '../js/categories.js';
import { matchRow } from '../js/match.js';
import { GIDS } from '../js/gids.js';
import { searchAll, inCategory, inGroup } from '../js/search.js';
import { stockInfo, suggestion } from '../js/stock.js';

const DAY = 24 * 60 * 60 * 1000;
const T = new Date(2027, 0, 10, 12).getTime();
const own = (s, name, like, extra = {}) => {
  const p = m.addProduct(s, { name, cat: 'groente-fruit', like }, T - 9 * DAY);
  return m.updateProduct(s, p.id, extra, T - 9 * DAY);
};
const recipe = (s, name, ...lines) => m.saveRecipe(s, { ...toRecipe(parseRecipe([name, '', 'Ingrediënten', ...lines].join('\n')), s) }, T);
// Staat "IJsbergsla krop" klaar, gisteren gekocht.
const sla = () => { const s = m.newState(); return [s, own(s, 'IJsbergsla krop', 'IJsbergsla', { useCount: 2, bought: [m.dayOf(T - DAY)] })]; };

test('IJsbergsla krop: eerst vragen, na Ja herkend, ook in een volgend recept', () => {
  const [s, p] = sla();
  const r = recipe(s, 'Stamppot', '1 krop ijsbergsla', '500 gram aardappelen');
  assert.equal(recipeRows(s, r)[0].product, null, 'nooit vanzelf koppelen');
  const q = akaQuestion(s, r.items[0]);
  assert.deepEqual([q.name, q.options.map((x) => x.id)], ['IJsbergsla', [p.id]]);
  m.addAka(s, p.id, q.name, T);
  assert.equal(recipeRows(s, r)[0].product.id, p.id);
  assert.equal(stockInfo(recipeRows(s, r)[0].product, T).days, 1);
  assert.equal(akaQuestion(s, r.items[0]), null);
  const r2 = recipe(s, 'Salade', '2 kroppen ijsbergsla');
  assert.equal(productFor(s, r2.id, 0, T).id, p.id);
  assert.equal(m.allProducts(s).length, 1, 'geen tweede product');
});

test('Lijst plakken en toevoegen gebruiken de andere naam, ook via een alias uit de gids', () => {
  const [s, p] = sla();
  m.addAka(s, p.id, 'IJsbergsla', T);
  assert.equal(matchRow(s, 'ijsbergsla').product.id, p.id);
  assert.equal(m.findGidsProduct(s, matchRow(s, 'ijsberg').item.name).id, p.id);
  assert.equal(m.addProduct(s, { name: 'ijsbergsla' }).id, p.id);
});

test('Een andere naam geeft geen gid en verandert de categorie niet, ook niet na omzetten', () => {
  const s = m.newState();
  const p = own(s, 'Mijn sla', 'IJsbergsla');
  m.updateProduct(s, p.id, { cat: 'vega' }, T);
  m.addAka(s, p.id, 'IJsbergsla', T);
  assert.equal(m.addGidsProduct(s, catalogItem('IJsbergsla'), T).id, p.id);
  const n = m.normalizeState(s, undefined, GIDS).products[p.id];
  assert.deepEqual([n.gid, n.cat, n.like, n.aka], [undefined, 'vega', 'IJsbergsla', ['IJsbergsla']]);
});

test('Nee: niet meer vragen, en terugdraaien kan', () => {
  const s = m.newState();
  const a = own(s, 'Slamix Italiaans', 'Slamix'), b = own(s, 'Rucola-mix', 'Slamix', { useCount: 5 });
  const r = recipe(s, 'Salade', '1 zak slamix');
  const q = akaQuestion(s, r.items[0]);
  assert.deepEqual(q.options.map((x) => x.name), ['Rucola-mix', 'Slamix Italiaans']);
  const rec = m.refuseAka(s, [a.id, b.id], q.name, T);
  assert.equal(akaQuestion(s, r.items[0]), null);
  assert.equal(recipeRows(s, r)[0].product, null, 'een variant wordt nooit vanzelf Slamix');
  m.undoAka(s, rec, T);
  assert.equal(akaQuestion(s, r.items[0]).options.length, 2);
  // Later toch Ja: het eerdere Nee vervalt.
  m.refuseAka(s, [a.id], 'Slamix', T);
  m.addAka(s, a.id, 'Slamix', T);
  assert.deepEqual([a.aka, a.notAka], [['Slamix'], undefined]);
});

test('Geen vraag bij twijfel, als het product er al is, en hooguit drie namen', () => {
  const [s] = sla();
  const r = recipe(s, 'Test', '1 krop ijsbergsla');
  assert.equal(freeName(s, { ...r.items[0], doubt: true }), null);
  m.addGidsProduct(s, catalogItem('IJsbergsla'), T);
  assert.equal(akaQuestion(s, r.items[0]), null);
  const s2 = m.newState();
  for (const x of 'abcd') own(s2, `Slamix ${x.repeat(3)}`, 'Slamix');
  assert.equal(akaQuestion(s2, { name: 'Slamix' }).options.length, 3);
});

test('Verpakkingswoord zonder lijkt op: wel een vraag, geen koppeling', () => {
  const s = m.newState();
  const p = own(s, 'Broccoli stronk', '');
  assert.equal(akaQuestion(s, { name: 'Broccoli' }).options[0].id, p.id);
  assert.equal(m.findProductByWords(s, 'Broccoli'), null);
});

test('Samenvoegen onthoudt naam, gidsnaam en andere namen; Terugzetten wist ze', () => {
  const [s, keep] = sla();
  const drop = m.addGidsProduct(s, catalogItem('IJsbergsla'), T);
  m.updateProduct(s, drop.id, { name: 'Sla van de markt', aka: ['Marktsla'] }, T);
  const rec = m.mergeProducts(s, keep.id, drop.id, T, { add: true });
  assert.deepEqual(keep.aka, ['Sla van de markt', 'IJsbergsla', 'Marktsla']);
  assert.equal(m.findGidsProduct(s, 'IJsbergsla').id, keep.id);
  m.undoMerge(s, rec, T);
  assert.equal(keep.aka, undefined);
  assert.equal(m.findGidsProduct(s, 'IJsbergsla').id, drop.id);
  // Automatisch samenvoegen (migrateGids) blijft zoals het was.
  m.mergeProducts(s, keep.id, drop.id, T);
  assert.equal(keep.aka, undefined);
  // Een losse receptregel is geen naam.
  const loose = m.addLoose(s, { name: '1 rode, gele en groene paprika' }, T);
  m.mergeProducts(s, keep.id, loose.id, T, { add: true });
  assert.equal(keep.aka, undefined);
});

test('Een naam hoort bij één product, en een echte naam gaat voor', () => {
  const s = m.newState();
  const a = own(s, 'Sla A', ''), b = own(s, 'Sla B', '');
  m.addAka(s, a.id, 'Kropje', T);
  const rec = m.addAka(s, b.id, 'kropje', T);
  assert.deepEqual([a.aka, b.aka], [undefined, ['Kropje']]);
  m.undoAka(s, rec, T);
  assert.deepEqual([a.aka, b.aka], [['Kropje'], undefined]);
  const c = m.updateProduct(s, own(s, 'Iets', '').id, { name: 'Kropje' }, T);
  assert.equal(m.findProductByName(s, 'kropje').id, c.id);
  // Opschonen: eigen naam, lege en dubbele vallen weg; niets veranderd = geen nieuwe updatedAt.
  m.setAka(s, b.id, ['Sla B', '', 'Bindsla', 'bindsla'], T);
  assert.deepEqual(b.aka, ['Bindsla']);
  assert.deepEqual(m.setAka(s, b.id, ['Bindsla'], T + 5), []);
  assert.equal(b.updatedAt, T);
});

test('Na een sync even bij twee producten: elk toestel kiest hetzelfde', () => {
  const s = m.newState();
  const a = own(s, 'Sla A', '', { aka: ['Kropje'], useCount: 1 }), b = own(s, 'Sla B', '', { aka: ['Kropje'], useCount: 4 });
  const other = { ...s, products: { [b.id]: b, [a.id]: a } };
  assert.equal(m.findProductByName(s, 'Kropje').id, b.id);
  assert.equal(m.findProductByName(other, 'Kropje').id, b.id);
  assert.deepEqual(m.merge(s, m.newState()).products[a.id].aka, ['Kropje'], 'gaat mee met de sync');
});

test('Zoeken: jouw product via de andere naam, zonder de tegel uit de gids', () => {
  const s = m.newState();
  const p = own(s, 'Groene krop', '');
  m.addAka(s, p.id, 'IJsbergsla', T);
  for (const q of ['ijsbergsla', 'ijsberg']) {
    const r = searchAll(s, q);
    assert.deepEqual([r.own.map((x) => x.id), r.catalog.filter((c) => c.name === 'IJsbergsla').length], [[p.id], 0], q);
  }
  const has = (r) => r.catalog.some((c) => c.name === 'IJsbergsla');
  assert.ok(!has(inCategory(s, 'groente-fruit')) && !has(inGroup(s, category('groente-fruit').group)));
});

test('Voorstel op Lijst maken: ook bij een hernoemd gidsproduct en een andere naam', () => {
  const day = [m.dayOf(T - 2 * DAY)];
  const a = m.newState();
  const g = m.addGidsProduct(a, catalogItem('IJsbergsla'), T);
  m.updateProduct(a, g.id, { name: 'Groene sla', bought: day }, T);
  const b = m.newState();
  const p = own(b, 'IJsbergsla krop', 'IJsbergsla', { bought: day, aka: ['IJsbergsla'] });
  for (const [s, id] of [[a, g.id], [b, p.id]]) {
    m.saveRecipe(s, { name: 'Stamppot', items: [{ name: 'IJsbergsla' }, { name: 'Aardappelen' }] }, T);
    const tip = suggestion(s, T);
    assert.deepEqual([tip?.product.id, tip?.need], [id, 1]);
  }
  // De naam is van een ander, echt product: dan niet.
  const c = m.newState();
  own(c, 'Sla X', '', { bought: day, aka: ['IJsbergsla'] });
  const real = { id: 'echt', name: 'IJsbergsla', cat: 'groente-fruit', updatedAt: T };
  c.products.echt = real;
  m.saveRecipe(c, { name: 'Stamppot', items: [{ name: 'IJsbergsla' }] }, T);
  assert.equal(suggestion(c, T), null);
});
