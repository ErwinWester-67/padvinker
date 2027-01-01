// Tests voor het optellen van hoeveelheden (qty.js) en een recept op de lijst (item.parts).
// Draaien met: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { sumQty } from '../js/qty.js';

test('sumQty: zelfde maat optellen, anders erachter', () => {
  for (const [list, want] of [
    [['2', '3'], '5'], [['2', '3 stuks'], '5'], [['500 gram', '1 kg'], '1,5 kg'], [['250 g', '250 gram'], '500 gram'],
    [['1 pond', '250 gram'], '750 gram'], [['1,5 dl', '1 dl'], '2,5 dl'], [['200 ml', '1 dl'], '300 ml'], [['750 ml', '0,5 liter'], '1,25 liter'],
    [['1 blik', '2 blikken'], '3 blikken'], [['½ bosje', '½ bosje'], '1 bosje'], [['½', '1'], '1½'],
    [['1 zak', '500 gram'], '1 zak + 500 gram'], [['1 zak', '500 gram', '1 kg'], '1 zak + 1,5 kg'],
    [['groot pak', '2'], 'groot pak + 2'], [['groot pak', 'Groot pak'], 'groot pak'], [['2-3', '1'], '2-3 + 1'],
    [['', '3'], '3'], [['500 g', ''], '500 g'], [['', ''], ''], [[], ''], [[null, undefined], ''],
    [['1 constructor', '2'], '1 constructor + 2'],
  ]) assert.equal(sumQty(list), want, JSON.stringify(list));
});

// Lijst met uien (zelf: 2) en twee recepten.
const CURRY = { id: 'r1', name: 'Kipcurry' }, SOEP = { id: 'r2', name: 'Soep' };
function start(qty = '2') {
  const s = m.newState();
  const ui = m.addProduct(s, { name: 'Uien' }, 1).id, rijst = m.addProduct(s, { name: 'Rijst' }, 1).id;
  const item = m.addToList(s, ui, { qty }, 2);
  return { s, ui, rijst, item, row: (p = ui) => m.listItems(s).find((i) => i.productId === p) };
}
const curry = (x) => [{ productId: x.ui, qty: '3', text: '3 uien, gesnipperd' }, { productId: x.rijst, qty: '300 gram', text: '300 g rijst' }];

test('recept erbij: telt op en onthoudt waar het vandaan komt', () => {
  const x = start();
  const { added, undo } = m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  assert.equal(added, 2);
  assert.equal(x.row().qty, '5');
  assert.deepEqual(x.row().parts.map((p) => [p.recipeId, p.qty, p.text]), [[null, '2', ''], ['r1', '3', '3 uien, gesnipperd']]);
  assert.equal(x.row(x.rijst).qty, '300 gram');
  assert.ok(m.recipeOnList(x.s, 'r1') && !m.recipeOnList(x.s, 'r2'));
  // De som komt niet bij de voorstellen van Hoeveel.
  assert.deepEqual(x.s.products[x.ui].qtyHistory ?? {}, {});
  m.undoRecipeList(x.s, undo, 20);
  assert.equal(x.row().qty, '2');
  assert.equal(x.row().parts, undefined);
  assert.equal(x.row(x.rijst), undefined);
});

test('hetzelfde recept twee keer telt niet dubbel', () => {
  const x = start();
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  assert.equal(m.putRecipeOnList(x.s, CURRY, curry(x), 20).added, 0);
  assert.equal(x.row().qty, '5');
});

test('hetzelfde product twee keer in één recept telt wel op', () => {
  const x = start('');
  m.putRecipeOnList(x.s, CURRY, [{ productId: x.ui, qty: '1', text: '1 ui' }, { productId: x.ui, qty: '2', text: '2 uien' }], 10);
  assert.equal(x.row().qty, '3');
});

test('recept van de lijst: zelf toegevoegd en andere recepten blijven', () => {
  const x = start();
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  m.putRecipeOnList(x.s, SOEP, [{ productId: x.ui, qty: '1', text: '1 ui' }], 11);
  assert.equal(x.row().qty, '6');
  const undo = m.takeRecipeOff(x.s, 'r1', 12);
  assert.equal(x.row().qty, '3');
  assert.equal(x.row(x.rijst), undefined);
  m.undoRecipeList(x.s, undo, 13);
  assert.deepEqual([x.row().qty, x.row(x.rijst).qty], ['6', '300 gram']);
  // Alles eraf: weer een gewone regel.
  m.takeRecipeOff(x.s, 'r1', 14); m.takeRecipeOff(x.s, 'r2', 15);
  assert.deepEqual([x.row().qty, 'parts' in x.row()], ['2', false]);
});

test('zelf toegevoegd zonder hoeveelheid blijft ook staan', () => {
  const x = start('');
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  assert.equal(x.row().qty, '3');
  m.takeRecipeOff(x.s, 'r1', 11);
  assert.equal(x.row().qty, '');
});

test('één deel eraf met ✕, en terug', () => {
  const x = start();
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  m.undoRecipeList(x.s, m.removePart(x.s, x.item.id, 1, 11), 12);
  assert.equal(x.row().qty, '5');
  m.removePart(x.s, x.item.id, 1, 13);
  assert.equal(x.row().qty, '2');
  // Alleen van het recept: dan gaat het product van de lijst.
  m.removePart(x.s, x.row(x.rijst).id, 0, 14);
  assert.equal(x.row(x.rijst), undefined);
  assert.equal(m.removePart(x.s, x.item.id, 0, 15), null);
});

test('zelf iets anders typen: dat telt, met de weg terug', () => {
  const x = start();
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  assert.equal(m.isTyped(x.row()), false);
  m.setQty(x.s, x.item.id, '4', 11);
  assert.deepEqual([x.row().qty, m.isTyped(x.row()), m.partsQty(x.row())], ['4', true, '5']);
  assert.deepEqual(x.s.products[x.ui].qtyHistory, { 4: 1 }); // zelf getypt: wel een voorstel
  m.setQty(x.s, x.item.id, m.partsQty(x.row()), 12);
  assert.equal(m.isTyped(x.row()), false);
  assert.deepEqual(x.s.products[x.ui].qtyHistory, { 4: 1 }); // de som niet
  // Nog een recept erbij na zelf typen: telt op bij wat je typte.
  m.setQty(x.s, x.item.id, '4', 13);
  m.putRecipeOnList(x.s, SOEP, [{ productId: x.ui, qty: '1', text: '1 ui' }], 14);
  assert.equal(x.row().qty, '5');
});

test('in het mandje: recept eraf laat het liggen; recept erbij haalt het terug', () => {
  const x = start();
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  m.setChecked(x.s, x.item.id, true, 11);
  m.takeRecipeOff(x.s, 'r1', 12);
  assert.deepEqual([x.row().checked, x.row().qty], [true, '5']);
  const { undo } = m.putRecipeOnList(x.s, SOEP, [{ productId: x.ui, qty: '1', text: '1 ui' }], 13);
  assert.deepEqual([x.row().checked, x.row().qty], [false, '6']);
  m.undoRecipeList(x.s, undo, 14);
  assert.deepEqual([x.row().checked, x.row().qty], [true, '5']);
});

test('klaar met boodschappen en terugzetten houdt de delen', () => {
  const x = start();
  m.putRecipeOnList(x.s, CURRY, curry(x), 10);
  m.setChecked(x.s, x.item.id, true, 11);
  const rec = m.finishShopping(x.s, {}, 12);
  assert.equal(x.row(), undefined);
  m.undoFinish(x.s, rec, 13);
  assert.equal(x.row().parts.length, 2);
});

test('twee toestellen zetten hetzelfde product op de lijst: delen samen, geen recept dubbel', () => {
  const a = m.newState();
  const ui = m.addProduct(a, { name: 'Uien' }, 1).id;
  const b = JSON.parse(JSON.stringify(a));
  m.addToList(a, ui, { qty: '2' }, 5);
  m.putRecipeOnList(a, CURRY, [{ productId: ui, qty: '3', text: '3 uien' }], 6);
  m.putRecipeOnList(b, CURRY, [{ productId: ui, qty: '3', text: '3 uien' }], 7);
  m.putRecipeOnList(b, SOEP, [{ productId: ui, qty: '1', text: '1 ui' }], 8);
  const done = [m.merge(a, b), m.merge(b, a)].map((s) => { m.mergeDoubles(s); return s; });
  assert.deepEqual(done[0], done[1]);
  const rows = m.listItems(done[0]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].qty, '6');
  assert.deepEqual(rows[0].parts.map((p) => p.recipeId), [null, 'r1', 'r2']);
});

test('producten samenvoegen telt op als er een recept bij hoort, en terug', () => {
  const x = start();
  const ui2 = m.addProduct(x.s, { name: 'Gele uien' }, 3).id;
  m.putRecipeOnList(x.s, CURRY, [{ productId: ui2, qty: '3', text: '3 gele uien' }], 10);
  const rec = m.mergeProducts(x.s, x.ui, ui2, 20);
  assert.equal(x.row().qty, '5');
  m.undoMerge(x.s, rec, 30);
  assert.deepEqual([x.row().qty, x.row().parts, x.row(ui2).qty], ['2', undefined, '3']);
});

test('recept verwijderd: de lijst en de receptregel blijven', () => {
  const x = start();
  const r = m.saveRecipe(x.s, { name: 'Kipcurry', items: [] }, 5);
  m.putRecipeOnList(x.s, r, curry(x), 10);
  m.deleteRecipe(x.s, r.id, 11);
  const s = m.normalizeState(JSON.parse(JSON.stringify(x.s)));
  assert.equal(m.listItems(s).find((i) => i.productId === x.ui).parts[1].text, '3 uien, gesnipperd');
});

test('eerste koppeling: recept bestaat al in de gedeelde lijst, de lijst wijst daarnaar', () => {
  const items = [{ name: 'Ui', text: '1 ui', qty: '1' }];
  const near = m.newState(), far = m.newState();
  const mine = m.saveRecipe(near, { name: 'Soep', items }, 5), theirs = m.saveRecipe(far, { name: 'Soep', items }, 5);
  const ui = m.addProduct(near, { name: 'Uien' }, 5).id;
  m.putRecipeOnList(near, mine, [{ productId: ui, qty: '1', text: '1 ui' }], 6);
  const { state } = m.alignNames(near, far, 90);
  assert.ok(m.recipeOnList(state, theirs.id) && !m.recipeOnList(state, mine.id));
});

test('los ingrediënt erbij van een recept dat al op de lijst staat', () => {
  const x = start('');
  const een = { productId: x.ui, qty: '1', text: '1 ui' }, twee = { productId: x.ui, qty: '2', text: '2 uien voor de saus' };
  m.putRecipeOnList(x.s, CURRY, [een], 10);
  m.putRecipeOnList(x.s, CURRY, [een, twee], 11);
  assert.equal(x.row().qty, '3');
});
