// Tests voor match.js: namen koppelen aan de ken-ik-al-lijst. node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../js/model.js';
import { matchRow, candidates, searchKnown, doubtOf } from '../js/match.js';

const names = (r) => (r.options || []).map((o) => o.name);

test('matchRow: al van jou = gevonden (had)', () => {
  const s = m.newState();
  m.addProduct(s, { name: 'Melk bio halfvol' });
  const r = matchRow(s, 'melk bio halfvol');
  assert.equal(r.kind, 'found');
  assert.equal(r.had, true);
});

test('matchRow: naam of alias uit de ken-ik-al-lijst = gevonden', () => {
  const s = m.newState();
  assert.equal(matchRow(s, 'Melk').kind, 'found');
  assert.equal(matchRow(s, 'toiletpapier').kind, 'found'); // alias van Wc-papier
});

test('matchRow: meervoud of tikfout = kiezen, sterk en dekt de hele naam', () => {
  const s = m.newState();
  for (const [n, want] of [['Tomaat', 'Tomaten'], ['banaan', 'Bananen'], ['pindakas', 'Pindakaas']]) {
    const r = matchRow(s, n);
    assert.equal(r.kind, 'choose', n);
    assert.equal(names(r)[0], want, n);
    assert.equal(r.strong, true, n);
    assert.equal(r.full, true, n);
  }
});

test('matchRow: woordvolgorde en -e maken niet uit (Melk halfvol = Halfvolle melk)', () => {
  const r = matchRow(m.newState(), 'Melk bio halfvol');
  assert.equal(names(r)[0], 'Halfvolle melk');
  assert.equal(r.full, true);
});

test('matchRow: extra details = kiezen, maar eigen naam ligt voor de hand', () => {
  const r = matchRow(m.newState(), 'Kipfilet blokjes');
  assert.equal(names(r)[0], 'Kipfilet');
  assert.equal(r.strong, true);
  assert.equal(r.full, false);
  const sam = matchRow(m.newState(), 'Rundrookvlees');
  assert.equal(names(sam)[0], 'Rookvlees');
  assert.equal(sam.full, false, 'samenstelling is nooit dezelfde naam');
});

test('matchRow: niets gevonden', () => {
  assert.equal(matchRow(m.newState(), 'Xyzzy').kind, 'none');
});

test('candidates: hooguit 3, beste eerst', () => {
  const c = candidates('Chips paprika');
  assert.ok(c.length <= 3);
  assert.equal(c[0].item.name, 'Chips');
});

test('searchKnown: zoeken, met voorstellen als terugval', () => {
  assert.ok(searchKnown('wc').some((c) => c.name === 'Wc-papier'));
  assert.equal(searchKnown('Kipfilet blokjes')[0].name, 'Kipfilet');
});

test('like: een eigen naam vindt de plek van een product waar hij op lijkt', () => {
  const s = m.newState();
  const st = m.addStore(s, 'Jumbo');
  const spot = m.addSpot(s, st.id, 'Gangpad 9');
  const wc = m.addProduct(s, { name: 'Wc-papier', cat: 'huishouden' });
  m.setProductSpot(s, st.id, wc.id, spot.id);
  const page = m.addProduct(s, { name: 'Page dubbellaags', cat: 'huishouden', like: 'Wc-papier' });
  assert.equal(page.like, 'Wc-papier');
  const info = m.routeInfo(s, st.id, page.id);
  assert.equal(info.source, 'like');
  assert.equal(info.spotId, spot.id);
});

test('haakjes: de tekst tussen haakjes telt mee bij het opzoeken', () => {
  const r = matchRow(m.newState(), 'Uien (rode)');
  assert.equal(r.kind, 'choose');
  assert.equal(r.options[0].name, 'Rode uien');
  assert.ok(r.full, 'dekt de hele naam');
});

test('vega = vegetarisch: "Vega spekjes" → Vegetarische spekjes (staat al aan)', () => {
  const r = matchRow(m.newState(), 'Vega spekjes');
  assert.equal(r.kind, 'choose');
  assert.equal(r.options[0].name, 'Vegetarische spekjes');
  assert.ok(r.strong, 'duidelijk de beste');
  assert.ok(!names(r).includes('Vleesvervanger'), 'er is al een vega-voorstel');
});

test('vega zonder vega-voorstel: Vleesvervanger komt er achteraan bij, niet als beste', () => {
  const ijs = matchRow(m.newState(), 'IJs vegan');
  assert.equal(ijs.options[0].name, 'IJs');
  assert.equal(names(ijs).at(-1), 'Vleesvervanger');
  const snacks = matchRow(m.newState(), 'Vega snacks');
  assert.equal(snacks.kind, 'choose');
  assert.deepEqual(names(snacks), ['Vleesvervanger']);
  assert.ok(!snacks.strong, 'staat niet al aan');
  // Zonder vega-woord geen extra keuze.
  assert.ok(!names(matchRow(m.newState(), 'Spek blokjes')).includes('Vleesvervanger'));
});

test('doubtOf: waarom staat er niets aan (melding "Niets gekozen")', () => {
  const s = m.newState();
  assert.deepEqual(matchRow(s, 'Aarbeien saus voor ijs').doubt, { kind: 'part', a: 'IJs' });
  assert.deepEqual(matchRow(s, 'Vega snacks').doubt, { kind: 'vega' });
  assert.equal(matchRow(s, 'Tomatn').doubt.kind, 'typo');
  assert.deepEqual(matchRow(s, 'Kaas belegen').doubt, { kind: 'likely', a: 'Belegen kaas' });
  // Gelijkspel: twee kandidaten met dezelfde score.
  const it = (name, score) => ({ item: { name }, score, full: false });
  assert.deepEqual(doubtOf([it('Aardappelen', 100), it('Krieltjes', 100)], []), { kind: 'tie', a: 'Aardappelen', b: 'Krieltjes' });
  assert.equal(doubtOf([], []), null);
});

test('mix in de naam: "mix voor …" gaat voor ("Bloemkool Maggi oven mix")', () => {
  const r = matchRow(m.newState(), 'Bloemkool Maggi oven mix');
  assert.equal(r.options[0].name, 'Mix voor ovenschotel');
  assert.equal(matchRow(m.newState(), 'Groente mix 450 gram').options[0].name, 'Gesneden groente');
});

test('kwarktaart mix: Kwarktaartmix bij Bakken', () => {
  const r = matchRow(m.newState(), 'Kwarktaart mix - let op ingrediënten op verpakking');
  assert.equal(r.options[0].name, 'Kwarktaartmix');
  assert.equal(r.options[0].cat, 'bakken');
});

test('searchKnown met context: wat bij de naam past eerst; zonder max alles', () => {
  const hits = searchKnown('mix', Infinity, 'Macaroni Stroganoffsaus').map((c) => c.name);
  assert.deepEqual(hits.slice(0, 2), ['Mix voor macaroni', 'Mix voor stroganoff']);
  assert.ok(hits.includes('Kruidenmix'));
  assert.equal(searchKnown('mix', 8).length, 8);
});
