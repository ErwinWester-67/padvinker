// Suggesties op basis van de laatste aankoop (stock.js, v1.23.0): de drempel per product,
// "nog in huis?" bij een recept, en het voorstel voor de strook op Lijst maken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { tipLimit, stockInfo, suggestion, suggestions } from '../js/stock.js';

const DAY = 24 * 60 * 60 * 1000;
const T = new Date(2027, 0, 10, 12).getTime(); // 10 januari 2027, 12 uur op dit toestel
const ago = (n) => m.dayOf(T - n * DAY);

// Product dat n dagen geleden gekocht is (n = null: nooit).
function prod(s, name, cat, n = null, extra = {}) {
  const p = m.addProduct(s, { name, cat }, T - 50 * DAY);
  return m.updateProduct(s, p.id, { ...(n === null ? {} : { bought: [ago(n)], useCount: 1 }), ...extra }, T - 40 * DAY);
}
const recipe = (s, name, ...items) => m.saveRecipe(s, { name, items: items.map((i) => (typeof i === 'string' ? { name: i } : i.id ? { name: i.name, productId: i.id } : i)) }, T - 30 * DAY);
const finish = (s, id, t) => { m.setChecked(s, m.addToList(s, id, {}, t).id, true, t); return m.finishShopping(s, {}, t + 60000); };

test('Drempel per soort', () => {
  const days = (name, cat) => { const l = tipLimit({ name, cat }); return l && [l.days, l.tip]; };
  for (const [name, cat, n] of [['Zalm', 'vis', 2], ['Gehakt', 'vlees', 2], ['Brood', 'brood', 3], ['Hummus', 'maaltijden', 4],
    ['Tofu', 'vega', 4], ['Ham', 'vleeswaren', 5], ['Melk', 'zuivel', 7], ['Brie', 'kaas', 14], ['Eieren', 'eieren', 14]]) {
    assert.deepEqual(days(name, cat), [n, true], name);
  }
  for (const name of ['Spinazie', 'Sla', 'IJsbergsla', 'Kastanjechampignons', 'Aardbeien', 'Frambozen', 'Verse kruiden', 'Basilicum', 'Wortelsalade', 'Gesneden groente', 'Blauwe bessen']) {
    assert.deepEqual(days(name, 'groente-fruit'), [3, true], name);
  }
  for (const name of ['Aardappels kruimig', 'Ui', 'Rode uien', 'Knoflook', 'Wortels', 'Rode kool', 'Pompoen', 'Savooiekool']) {
    assert.deepEqual(days(name, 'groente-fruit'), [21, true], name);
  }
  for (const name of ['Komkommer', 'Bosui', 'Bloemkool', 'Appels', 'Voorgekookte aardappelen', 'Fruit', 'Cranberries']) {
    assert.deepEqual(days(name, 'groente-fruit'), [7, true], name);
  }
  for (const [name, cat] of [['Rijst', 'pasta-rijst'], ['Cola', 'fris-water-sap'], ['Pizza', 'diepvries'], ['Jam', 'beleg']]) {
    assert.deepEqual(days(name, cat), [28, false], name);
  }
  assert.equal(days('Afwasmiddel', 'huishouden'), null);
  assert.equal(days('Iets', 'anders'), null);
});

test('Eigen aantal dagen gaat voor; 0 = nooit; onzin telt niet', () => {
  const p = { name: 'Spinazie', cat: 'groente-fruit' };
  assert.deepEqual(tipLimit({ ...p, tipDays: 6 }), { days: 6, tip: true });
  assert.deepEqual(tipLimit({ ...p, tipDays: 6 }, false), { days: 3, tip: true }, 'de schatting, voor Wijzigen');
  assert.equal(tipLimit({ ...p, tipDays: 0 }), null);
  assert.deepEqual(tipLimit({ name: 'Rijst', cat: 'pasta-rijst', tipDays: 60 }), { days: 60, tip: true });
  for (const tipDays of [-1, 2.5, 'x', null]) assert.equal(tipLimit({ ...p, tipDays }).days, 3);
});

test('Nog in huis: van de dag zelf tot en met de drempel', () => {
  const s = m.newState();
  const p = prod(s, 'Spinazie', 'groente-fruit', 0);
  assert.deepEqual(stockInfo(p, T), { days: 0, left: 3, tip: true });
  assert.deepEqual(stockInfo(p, T + 3 * DAY), { days: 3, left: 0, tip: true });
  assert.equal(stockInfo(p, T + 4 * DAY), null);
  assert.equal(stockInfo(p, T - DAY).days, 0, 'klok van een ander toestel loopt voor');
  assert.equal(stockInfo(prod(s, 'Andijvie', 'groente-fruit'), T), null, 'nooit gekocht');
  assert.equal(stockInfo({ ...p, loose: true }, T), null);
  assert.equal(stockInfo({ ...p, deleted: true }, T), null);
  assert.equal(stockInfo(null, T), null);
});

test('Kalenderdagen: laat kopen en vroeg kijken is één dag, ook rond de zomertijd', () => {
  const p = { name: 'Melk', cat: 'zuivel', bought: ['2027-03-27'] };
  assert.equal(stockInfo(p, new Date(2027, 2, 28, 0, 5).getTime()).days, 1);
  assert.equal(stockInfo(p, new Date(2027, 2, 29, 0, 5).getTime()).days, 2);
});

test('"Op" geldt tot de volgende aankoop, ook op dezelfde dag; Terugzetten herstelt het', () => {
  const s = m.newState();
  const { id } = prod(s, 'Spinazie', 'groente-fruit', 0);
  m.updateProduct(s, id, { out: true }, T);
  assert.equal(stockInfo(s.products[id], T), null);
  const rec = finish(s, id, T + 3600000);
  assert.deepEqual(s.products[id].bought, [ago(0)], 'zelfde dag, dus geen nieuwe dag in het logboek');
  assert.equal(stockInfo(s.products[id], T + 2 * 3600000).days, 0);
  m.undoFinish(s, rec, T + 3 * 3600000);
  assert.equal(s.products[id].out, true);
});

test('Strook: alleen in de laatste twee dagen voor de drempel, met een recept erbij', () => {
  const s = m.newState();
  const spinazie = prod(s, 'Spinazie', 'groente-fruit', 0), ui = prod(s, 'Uien', 'groente-fruit', 0);
  assert.equal(suggestion(s, T + DAY), null, 'geen recepten');
  const r = recipe(s, 'Stamppot', spinazie, ui, 'Rookworst', 'Zout');
  assert.equal(suggestion(s, T), null, 'net gekocht');
  const tip = suggestion(s, T + DAY);
  assert.equal(tip.product.id, spinazie.id);
  assert.equal(tip.recipe.id, r.id);
  assert.equal(tip.need, 2, 'uien en rookworst; zout is altijd in huis');
  assert.equal(suggestion(s, T + 3 * DAY).left, 0);
  assert.equal(suggestion(s, T + 4 * DAY), null);
});

test('Strook: niet bij houdbare dingen, altijd in huis, "Op" of 0 dagen', () => {
  for (const [name, cat, n, extra] of [['Rijst', 'pasta-rijst', 27, {}], ['Melk', 'zuivel', 6, { home: true }], ['Melk', 'zuivel', 6, { out: true }], ['Melk', 'zuivel', 6, { tipDays: 0 }]]) {
    const s = m.newState();
    recipe(s, 'Pap', prod(s, name, cat, n, extra), 'Havermout');
    assert.equal(suggestion(s, T), null, name + JSON.stringify(extra));
  }
});

test('Strook: niet op de dag van aankoop, en niet als het vinkje bij dat recept uit staat', () => {
  const s = m.newState();
  const spek = prod(s, 'Spekreepjes', 'vlees', 0);
  const r = recipe(s, 'Stamppot', spek, 'Boerenkool');
  assert.equal(suggestion(s, T), null, 'vandaag gekocht');
  assert.equal(suggestion(s, T + DAY).product.id, spek.id);
  m.updateRecipeItem(s, r.id, 0, { on: false }, T);
  assert.equal(suggestion(s, T + DAY), null, 'hoort bij dit recept niet mee');
});

test('Strook: herkent een ingrediënt zonder koppeling aan dezelfde woorden', () => {
  const s = m.newState();
  const p = prod(s, 'Champignons', 'groente-fruit', 2);
  recipe(s, 'Omelet', 'Champignon', 'Eieren');
  const tip = suggestion(s, T);
  assert.equal(tip.product.id, p.id);
  assert.equal(tip.need, 1);
});

test('Strook: dichtst bij de drempel eerst, dan het recept waar je het minst voor nodig hebt', () => {
  const s = m.newState();
  const melk = prod(s, 'Melk', 'zuivel', 6), sla = prod(s, 'Sla', 'groente-fruit', 3);
  recipe(s, 'Pap', melk);
  recipe(s, 'Aardige salade', sla, 'Tomaten', 'Feta');
  const klein = recipe(s, 'Broodje', sla, 'Tomaten');
  assert.equal(suggestion(s, T).recipe.id, klein.id);
  m.updateProduct(s, sla.id, { noTip: true }, T);
  assert.equal(suggestion(s, T).product.id, melk.id, 'na ✕ het volgende product');
  assert.equal(suggestion(s, T).need, 0);
});

test('Strook: niet als het product of het recept al op de lijst staat', () => {
  const s = m.newState();
  const sla = prod(s, 'Sla', 'groente-fruit', 2), feta = prod(s, 'Feta', 'kaas');
  const r = recipe(s, 'Salade', sla, feta);
  const item = m.addToList(s, sla.id, {}, T);
  assert.equal(suggestion(s, T), null);
  m.removeItem(s, item.id, T);
  assert.ok(suggestion(s, T));
  m.putRecipeOnList(s, r, [{ productId: feta.id, text: 'feta' }], T);
  assert.equal(suggestion(s, T), null);
});

test('Strook: wat al in je mandje ligt, hoef je niet meer te halen', () => {
  const s = m.newState();
  const sla = prod(s, 'Sla', 'groente-fruit', 2), feta = prod(s, 'Feta', 'kaas');
  recipe(s, 'Salade', sla, feta, 'Tomaten');
  assert.equal(suggestion(s, T).need, 2);
  m.setChecked(s, m.addToList(s, feta.id, {}, T).id, true, T);
  assert.equal(suggestion(s, T).need, 1);
});

// ---------- Blokje bij Recepten (suggestions) ----------
const kort = (list) => list.map((x) => [x.recipe.name, x.products.map((p) => p.name).join('+'), x.need]);

test('Blokje: alle producten die je nog kunt hebben, ook van vandaag en na ✕', () => {
  const s = m.newState();
  const spinazie = prod(s, 'Spinazie', 'groente-fruit', 2, { noTip: true }), kaas = prod(s, 'Brie', 'kaas', 0);
  recipe(s, 'Quiche', kaas, spinazie, 'Eieren', 'Zout');
  assert.equal(suggestion(s, T), null, 'de strook noemt ze niet');
  assert.deepEqual(kort(suggestions(s, T)), [['Quiche', 'Spinazie+Brie', 1]]);
});

test('Blokje: dichtst bij de drempel eerst, dan het minst nodig, dan op naam; hooguit zes', () => {
  const s = m.newState();
  const sla = prod(s, 'Sla', 'groente-fruit', 2), kaas = prod(s, 'Brie', 'kaas', 2);
  recipe(s, 'Broodje brie', kaas);
  recipe(s, 'Salade groot', sla, 'Tomaten', 'Komkommer');
  recipe(s, 'Salade klein', sla, 'Tomaten');
  recipe(s, 'Andere salade', sla, 'Komkommer');
  assert.deepEqual(kort(suggestions(s, T)).map((x) => x[0]), ['Andere salade', 'Salade klein', 'Salade groot', 'Broodje brie']);
  for (let i = 0; i < 5; i++) recipe(s, `Extra ${i}`, kaas);
  assert.equal(suggestions(s, T).length, 6);
});

test('Blokje: niet bij "Op", 0 dagen, alleen rijst, vinkje uit, of al op de lijst', () => {
  const s = m.newState();
  const sla = prod(s, 'Sla', 'groente-fruit', 1), rijst = prod(s, 'Rijst', 'pasta-rijst', 1);
  const r = recipe(s, 'Salade', sla, 'Tomaten');
  recipe(s, 'Rijstepap', rijst, 'Melk');
  assert.deepEqual(kort(suggestions(s, T)), [['Salade', 'Sla', 1]]);
  for (const [aan, uit] of [[{ out: true }, { out: undefined }], [{ tipDays: 0 }, { tipDays: undefined }], [{ home: true }, { home: undefined }]]) {
    m.updateProduct(s, sla.id, aan, T);
    assert.deepEqual(suggestions(s, T), [], JSON.stringify(aan));
    m.updateProduct(s, sla.id, uit, T);
  }
  m.updateRecipeItem(s, r.id, 0, { on: false }, T);
  assert.deepEqual(suggestions(s, T), []);
  m.updateRecipeItem(s, r.id, 0, { on: true }, T);
  const undo = m.putRecipeOnList(s, r, [{ productId: m.addProduct(s, { name: 'Tomaten' }).id, text: 'Tomaten' }], T).undo;
  assert.deepEqual(suggestions(s, T), [], 'recept staat op de lijst');
  m.undoRecipeList(s, undo, T);
  m.addToList(s, sla.id, {}, T);
  assert.deepEqual(suggestions(s, T), [], 'sla staat zelf op de lijst');
});

test('✕ geldt tot het product weer op de lijst komt, los of via een recept', () => {
  for (const how of ['los', 'recept']) {
    const s = m.newState();
    const sla = prod(s, 'Sla', 'groente-fruit', 2);
    const r = recipe(s, 'Salade', sla, 'Tomaten');
    m.updateProduct(s, sla.id, { noTip: true }, T);
    assert.equal(suggestion(s, T), null);
    if (how === 'los') m.removeItem(s, m.addToList(s, sla.id, {}, T).id, T);
    else { m.putRecipeOnList(s, r, [{ productId: sla.id, text: 'sla' }], T); m.takeRecipeOff(s, r.id, T); }
    assert.equal(suggestion(s, T)?.product.id, sla.id, how);
  }
});

test('Samenvoegen: eigen dagen gaan mee, "Op" en ✕ horen bij de laatste aankoop', () => {
  const s = m.newState();
  const a = prod(s, 'Sla', 'groente-fruit', 3, { out: true }), b = prod(s, 'Kropsla', 'groente-fruit', 1, { tipDays: 5, noTip: true });
  const rec = m.mergeProducts(s, a.id, b.id, T);
  assert.equal(s.products[a.id].tipDays, 5);
  assert.ok(!s.products[a.id].out, 'later nog gekocht, dus niet op');
  assert.equal(s.products[a.id].noTip, true);
  m.undoMerge(s, rec, T + 1);
  assert.equal(s.products[a.id].out, true);
  assert.ok(!s.products[a.id].noTip && s.products[a.id].tipDays === undefined);
  m.mergeProducts(s, b.id, a.id, T + 2);
  assert.ok(!s.products[b.id].out, 'andersom: de oudere aankoop telt niet');
  assert.equal(s.products[b.id].tipDays, 5);
});

test('Sync: de velden komen op het andere toestel aan, en het weghalen ook', () => {
  const s = m.newState();
  const { id } = prod(s, 'Sla', 'groente-fruit', 2);
  const over = (from, to) => m.merge(m.normalizeState(to), m.normalizeState(JSON.parse(JSON.stringify(from))));
  m.updateProduct(s, id, { out: true, noTip: true, tipDays: 4 }, T);
  const ander = over(s, m.newState());
  assert.deepEqual([ander.products[id].out, ander.products[id].noTip, ander.products[id].tipDays], [true, true, 4]);
  finish(s, id, T + 1000);
  const samen = over(s, ander);
  assert.ok(!samen.products[id].out && !samen.products[id].noTip);
  assert.equal(samen.products[id].tipDays, 4);
});
