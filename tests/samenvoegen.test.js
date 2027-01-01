// Tests voor v1.21.1: één regel per product in een recept (groupRows), een eigen product
// herkennen aan dezelfde woorden (wordKey), en Samenvoegen met… (mergeProducts met add).
// Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { parseRecipe, parseIngredient, toRecipe, recipeRows, groupRows, countIngredients, productFor } from '../js/recipe.js';

// Zelfgeschreven recept in de opbouw van een recept-app, met een deel "Description" erin.
const TAART = `<html><body><h1>Fruittaart</h1><h3>Ingredients</h3>
<p>• 3 rijpe bananen</p><p>• 1 extra banaan voor de bovenkant optioneel</p><p>• 125 gr boter gesmolten</p>
<h3>Description</h3><p>BEREIDINGSTIJD</p><p>• 1 uur</p><p>PORTIES</p><p>• 8 portie(s)</p><p>CALORIEËN</p><p>• 300 kcal</p>
<p>BENODIGDHEDEN</p><p>• Bakpapier</p><h3>Directions</h3><p>• Bak de taart.</p></body></html>`;
const groups = (s, r, t) => groupRows(recipeRows(s, r), t).map((g) => [g.rows.length, g.qty]);

test('Description hoort niet bij de ingrediënten, de personen wel', () => {
  const r = parseRecipe(TAART);
  assert.deepEqual(r.items.map((i) => [i.name, i.qty]), [['Bananen', '3'], ['Banaan', '1'], ['Boter', '125 gram']]);
  assert.equal(r.persons, 8);
});

test('rijpe, overrijpe en extra vallen weg na het aantal; extra vierge blijft', () => {
  for (const [line, name] of [['3 overrijpe bananen', 'Bananen'], ['2 extra grote eieren', 'Eieren'], ['1 extra banaan', 'Banaan'],
    ['1 fles extra vierge olijfolie', 'Extra vierge olijfolie'], ['2 el extra vierge olijfolie', 'Extra vierge olijfolie']]) {
    assert.equal(parseIngredient(line)[0].name, name, line);
  }
});

test('zelfde product: één regel met de som', () => {
  const s = m.newState();
  const d = toRecipe(parseRecipe(TAART), s);
  assert.deepEqual(groups(s, d), [[2, '4'], [1, '125 gram']]);
  // Ander vinkje of los gemaakt: apart.
  assert.equal(groups(s, d, (r) => r.index !== 1).length, 3);
  d.items[0].apart = d.items[1].apart = true;
  assert.equal(groups(s, d).length, 3);
  // Los maken wordt bewaard, en op de lijst telt het nog steeds op.
  const r = m.saveRecipe(s, { ...d, id: null });
  assert.ok(r.items[1].apart && !('apart' in r.items[2]));
  m.putRecipeOnList(s, r, r.items.map((i, k) => ({ productId: productFor(s, r.id, k).id, qty: i.qty, text: i.text })));
  assert.deepEqual(m.listItems(s).map((i) => [i.product.name, i.qty]), [['Bananen', '4'], ['Boter', '125 gram']]);
});

test('twijfelgevallen worden nooit samengevoegd', () => {
  const s = m.newState(), item = { text: 'x', name: 'Iets vaags', qty: '', on: true, doubt: true };
  assert.equal(groups(s, { items: [item, { ...item }] }).length, 2);
});

test('wordKey: volgorde, meervoud en buigings-e', () => {
  const same = (a, b) => assert.equal(m.wordKey(a), m.wordKey(b), `${a} / ${b}`);
  same('Aardappels kruimig', 'Kruimige aardappelen');
  same('Rode ui', 'uien rood');
  same('Witte kool', 'Kool, wit');
  same('Ui', 'Uien');
  assert.notEqual(m.wordKey('Aardappelen'), m.wordKey('Aardappels kruimig'));
  assert.notEqual(m.wordKey('Rode ui'), m.wordKey('Rode uiensoep'));
});

test('recept herkent je eigen product, en maakt bij dubbele nooit een derde', () => {
  const s = m.newState();
  const kruimig = m.addProduct(s, { name: 'Aardappels kruimig' }), ui = m.addProduct(s, { name: 'Ui' });
  const rows = () => recipeRows(s, toRecipe(parseRecipe('Ingrediënten\n1 kg kruimige aardappelen\n2 uien\n500 g aardappelen'), s));
  assert.deepEqual(rows().map((r) => r.product?.id), [kruimig.id, ui.id, undefined]);
  // Twee eigen producten met dezelfde woorden: het vaakst gekochte.
  const twee = m.addProduct(s, { name: 'Kruimig aardappel' });
  m.updateProduct(s, twee.id, { useCount: 4 });
  assert.equal(rows()[0].product.id, twee.id);
});

// Twee dubbele producten met op de lijst de gegeven regels: [qty, checked].
function dubbel(a, b) {
  const s = m.newState();
  const x = m.addProduct(s, { name: 'Aardappels kruimig' }, 1).id, y = m.addProduct(s, { name: 'Kruimige aardappelen' }, 1).id;
  for (const [id, row] of [[x, a], [y, b]]) {
    if (!row) continue;
    const i = m.addToList(s, id, { qty: row[0] }, 2);
    if (row[1]) m.updateItem(s, i.id, { checked: true, checkedAt: 5 }, 3);
  }
  return { s, x, y, list: () => m.listItems(s).map((i) => [i.product.name, i.qty, !!i.checked]) };
}
const rust = (s) => JSON.stringify(s, (k, v) => (k === 'updatedAt' || (k === 'deleted' && !v) ? undefined : v));

test('samenvoegen telt getypte hoeveelheden op, en Terugzetten herstelt', () => {
  const d = dubbel(['3 kg'], ['1 kg']);
  const before = rust(d.s);
  const rec = m.mergeProducts(d.s, d.x, d.y, 10, { add: true });
  assert.deepEqual(d.list(), [['Aardappels kruimig', '4 kg', false]]);
  m.undoMerge(d.s, rec, 20);
  assert.deepEqual(d.list(), [['Aardappels kruimig', '3 kg', false], ['Kruimige aardappelen', '1 kg', false]]);
  assert.equal(JSON.stringify(JSON.parse(rust(d.s)).list), JSON.stringify(JSON.parse(before).list));
});

test('samenvoegen met een recept erbij: de delen blijven, het recept wijst naar wat blijft', () => {
  const d = dubbel(['3 kg'], null);
  const r = m.saveRecipe(d.s, { name: 'Stamppot', items: [{ text: '1 kg kruimige aardappelen', name: 'Kruimige aardappelen', qty: '1 kg', productId: d.y }] }, 4);
  m.putRecipeOnList(d.s, r, [{ productId: d.y, qty: '1 kg', text: r.items[0].text }], 5);
  const rec = m.mergeProducts(d.s, d.x, d.y, 10, { add: true });
  assert.deepEqual(d.list(), [['Aardappels kruimig', '4 kg', false]]);
  assert.deepEqual(m.listItems(d.s)[0].parts.map((p) => [p.recipeId, p.qty]), [[null, '3 kg'], [r.id, '1 kg']]);
  assert.equal(d.s.recipes[r.id].items[0].productId, d.x);
  // Recept van de lijst: alleen de eigen 3 kg blijft.
  const copy = structuredClone(d.s);
  m.takeRecipeOff(copy, r.id, 11);
  assert.equal(m.listItems(copy)[0].qty, '3 kg');
  m.undoMerge(d.s, rec, 20);
  assert.deepEqual(d.list().map((i) => i[1]), ['3 kg', '1 kg']);
  assert.equal(d.s.recipes[r.id].items[0].productId, d.y);
});

test('samenvoegen met het mandje: afgevinkt en nog te halen blijven apart', () => {
  let d = dubbel(['3 kg', true], ['1 kg']);
  m.mergeProducts(d.s, d.x, d.y, 10, { add: true });
  assert.deepEqual(d.list().sort(), [['Aardappels kruimig', '1 kg', false], ['Aardappels kruimig', '3 kg', true]]);
  d = dubbel(['3 kg', true], ['1 kg', true]);
  m.mergeProducts(d.s, d.x, d.y, 10, { add: true });
  assert.deepEqual(d.list(), [['Aardappels kruimig', '4 kg', true]]);
});

test('samenvoegen op één toestel komt goed aan op het andere', () => {
  const d = dubbel(['3 kg'], ['1 kg']);
  const ander = structuredClone(d.s);
  m.mergeProducts(d.s, d.x, d.y, 10, { add: true });
  for (const samen of [m.merge(d.s, ander), m.merge(ander, d.s)]) {
    assert.deepEqual(m.listItems(samen).map((i) => [i.product.name, i.qty]), [['Aardappels kruimig', '4 kg']]);
  }
});

test('voorstellen bij Samenvoegen: dezelfde woorden eerst, zonder het product zelf', () => {
  const s = m.newState();
  const a = m.addProduct(s, { name: 'Aardappels kruimig' });
  for (const name of ['Aardappelen', 'Kruimige aardappelen', 'Melk', 'Aardappels vastkokend']) m.addProduct(s, { name });
  const names = m.similarProducts(s, a.id).map((p) => p.name);
  assert.equal(names[0], 'Kruimige aardappelen');
  assert.ok(!names.includes('Melk') && !names.includes('Aardappels kruimig') && names.includes('Aardappelen'));
});

test('aantal ingrediënten: bananen en banaan zijn één, ook voor het op je lijst stond', () => {
  const s = m.newState();
  const r = m.saveRecipe(s, toRecipe(parseRecipe(TAART), s));
  assert.equal(countIngredients(s, r), 2); // bananen, boter
  productFor(s, r.id, 0); // alleen de eerste regel is al aan een eigen product gekoppeld
  assert.equal(countIngredients(s, s.recipes[r.id]), 2);
  // Twijfelgevallen tellen elk apart, ook met dezelfde naam.
  assert.equal(countIngredients(s, { items: [{ name: 'Paprika', doubt: true }, { name: 'Paprika', doubt: true }] }), 2);
});
