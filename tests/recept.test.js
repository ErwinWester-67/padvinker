// Tests voor recipe.js (recept lezen). Draaien met: node --test tests/
// Alle recepten hier zijn zelf geschreven; de repo is openbaar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipe, parseIngredient, htmlToText, markUnknown, looksLikeRecipe } from '../js/recipe.js';
import { parseLine } from '../js/import.js';
import { catalogMatch } from '../js/catalog.js';
import { newState, addProduct } from '../js/model.js';

// Kort opschrijven: "Naam|hoeveelheid", met "-" ervoor als het vinkje uit staat.
const short = (items) => items.map((i) => `${i.on ? '' : '-'}${i.name}|${i.qty}`);
const one = (line) => short(parseIngredient(line)).join(' + ');
const check = (cases) => { for (const [line, want] of cases) assert.equal(one(line), want, line); };

test('winkelmaten en losse aantallen komen op de lijst', () => check([
  ['500 g bloem', 'Bloem|500 gram'],
  ['500g bloem', 'Bloem|500 gram'],
  ['1 ui', 'Ui|1'],
  ['3 eieren', 'Eieren|3'],
  ['1 grote ui', 'Ui|1'],
  ['2 kleine blikjes tomatenpuree', 'Tomatenpuree|2 blikjes'],
  ['1 blik tomatenblokjes (400 g)', 'Tomatenblokjes|1 blik'],
  ['2 blikken à 400 g tomatenblokjes', 'Tomatenblokjes|2 blikken'],
  ['1 potje (200 g) pesto', 'Pesto|1 potje'],
  ['Pak melk', 'Melk|1 pak'],
  ['1.000 g aardappelen', 'Aardappelen|1000 gram'],
  ['4 kipfilets van 150 g', 'Kipfilets|4'],
]));

test('breuken, bereik en telwoorden', () => check([
  ['½ bosje peterselie', 'Peterselie|½ bosje'],
  ['1/2 komkommer', 'Komkommer|½'],
  ['1½ dl melk', 'Melk|1,5 dl'],
  ['1 1/2 kg aardappelen', 'Aardappelen|1,5 kg'],
  ['1,5 kg aardappelen', 'Aardappelen|1,5 kg'],
  ['2-3 wortels', 'Wortels|3'],
  ['2 à 3 wortels', 'Wortels|3'],
  ['1 of 2 uien', 'Uien|2'],
  ['een halve ui', 'Ui|½'],
  ['Twee eieren', 'Eieren|2'],
  ['een half bosje koriander', 'Koriander|½ bosje'],
  ['1 pond gehakt', 'Gehakt|1 pond'],
  ['ca. 300 gram spinazie', 'Spinazie|300 gram'],
]));

test('keukenmaten: geen hoeveelheid op de lijst, wel in de tekst', () => {
  check([
    ['2 el sojasaus', 'Sojasaus|'],
    ['Eetlepel sojasaus', 'Sojasaus|'],
    ['1 tl. komijn', 'Komijn|'],
    ['2 teentjes knoflook', 'Knoflook|'],
    ['Teentjes knoflook', 'Knoflook|'],
    ['een flinke scheut melk', 'Melk|'],
    ['handje rucola', 'Rucola|'],
    ['3 cm gember', 'Gember|'],
    ['snufje suiker', 'Suiker|'],
    ['een paar takjes munt', 'Munt|'],
    ['enkele druppels tabasco', 'Tabasco|'],
  ]);
  assert.equal(parseIngredient('- 2 el sojasaus')[0].text, '2 el sojasaus');
});

test('bijzinnen en voorbewerking gaan van de naam af', () => check([
  ['500 g aardappelen, geschild en in blokjes', 'Aardappelen|500 gram'],
  ['1 ui, gesnipperd', 'Ui|1'],
  ['1 ui gesnipperd', 'Ui|1'],
  ['1 gesnipperde ui', 'Ui|1'],
  ['Kipdijfilets in reepjes', 'Kipdijfilets|'],
  ['1 rode peper zonder zaadjes', 'Rode peper|1'],
  ['50 g boter + extra om in te vetten', 'Boter|50 gram'],
  ['1 bosje bieslook (optioneel)', 'Bieslook|1 bosje'],
  ['evt. 1 bosje bieslook', 'Bieslook|1 bosje'],
  ['100 ml slagroom + een scheutje extra', 'Slagroom|100 ml'],
  ['400 g kikkererwten (uitlekgewicht)', 'Kikkererwten|400 gram'],
  ['200 ml crème fraîche of zure room', 'Crème fraîche|200 ml'],
  ['1 rode of gele paprika', 'Rode paprika|1'],
  ['(volkoren) pasta', 'Volkoren pasta|'],
  ['sap van 1 citroen', 'Citroen|1'],
  ['het sap en de rasp van ½ limoen', 'Limoen|½'],
]));

test('woorden die op voorbewerking lijken maar bij het product horen', () => check([
  ['300 g gehakt', 'Gehakt|300 gram'],
  ['300 g half om half gehakt', 'Half om half gehakt|300 gram'],
  ['100 g geraspte kaas', 'Geraspte kaas|100 gram'],
  ['300 g gesneden boerenkool', 'Gesneden boerenkool|300 gram'],
  ['1 blik tonijn in olie', 'Tonijn in olie|1 blik'],
  ['1 potje olijven zonder pit', 'Olijven zonder pit|1 potje'],
]));

test('hoeveelheid achteraan en twee ingrediënten op een regel', () => check([
  ['Bloem 500 g', 'Bloem|500 gram'],
  ['Bloem: 500 gram', 'Bloem|500 gram'],
  ['Ui, 1 grote', 'Ui|1'],
  ['Kipfilet (300 g)', 'Kipfilet|300 gram'],
  ['Sojasaus 2 el', 'Sojasaus|'],
  ['1 ui, 2 tenen knoflook', 'Ui|1 + Knoflook|'],
  ['400 g zalm, 2 cm dik', 'Zalm|400 gram'],
]));

test('meestal in huis: vinkje uit', () => check([
  ['2 el olijfolie', '-Olijfolie|'],
  ['peper en zout', '-Peper|' + ' + ' + '-Zout|'],
  ['snufje zout en peper naar smaak', '-Zout|' + ' + ' + '-Peper|'],
  ['300 ml water', '-Water|300 ml'],
  ['versgemalen peper', '-Peper|'],
  // Een los aantal pepers is groente.
  ['1 peper', 'Rode peper|1'],
  ['1 rode peper', 'Rode peper|1'],
]));

test('recept 1: met koppen, personen en link', () => {
  const r = parseRecipe(`Stamppot van Opa Jan
Hoofdgerecht
30 minuten
Voor 4 personen
https://voorbeeld.nl/stamppot?id=3

Ingrediënten
- 1 kg kruimige aardappelen
- 300 g gesneden boerenkool
- 1 rookworst
- 2 el mosterd
- zout en peper

Bereiding
1. Schil de aardappelen en kook ze 20 minuten met 300 g boerenkool.
2. Stamp alles fijn.
Eet smakelijk!`);
  assert.equal(r.name, 'Stamppot van Opa Jan');
  assert.equal(r.persons, 4);
  assert.equal(r.url, 'https://voorbeeld.nl/stamppot?id=3');
  assert.deepEqual(short(r.items), ['Kruimige aardappelen|1 kg', 'Gesneden boerenkool|300 gram', 'Rookworst|1', 'Mosterd|', '-Zout|', '-Peper|']);
  assert.deepEqual(r.skipped, []);
});

test('recept 2: zonder koppen, met bereiding eronder', () => {
  const r = parseRecipe(`Snelle tomatensoep

1 ui
2 blikken tomatenblokjes
500 ml groentebouillon
basilicum
Snipper de ui en bak hem glazig.
Voeg de tomaten en bouillon toe.
De soep 10 minuten zachtjes laten koken.
Eet smakelijk!`);
  assert.equal(r.name, 'Snelle tomatensoep');
  assert.deepEqual(short(r.items), ['Ui|1', 'Tomatenblokjes|2 blikken', 'Groentebouillon|500 ml', 'Basilicum|']);
  assert.equal(r.skipped.length, 4);
});

test('recept 3: recept-app met Engelse koppen', () => {
  const r = parseRecipe(`Pannenkoeken

Prep Time: 10 min
Servings: 2

Ingredients:
250 g bloem
500 ml melk
2 eieren
1 snufje zout

Directions:
Klop alles tot een glad beslag.

Notes:
Lekker met 2 appels.`);
  assert.equal(r.name, 'Pannenkoeken');
  assert.equal(r.persons, 2);
  assert.deepEqual(short(r.items), ['Bloem|250 gram', 'Melk|500 ml', 'Eieren|2', '-Zout|']);
});

test('recept 4: hoeveelheid op een eigen regel', () => {
  const r = parseRecipe('Kipcurry\n4 personen\nIngrediënten\nHoeveelheid voor 4 personen\n500 g\nkipfilet\n1\nui\n2 el\nkerriepoeder\nBereiding\nBak de kip.');
  assert.equal(r.name, 'Kipcurry');
  assert.deepEqual(short(r.items), ['Kipfilet|500 gram', 'Ui|1', 'Kerriepoeder|']);
});

test('recept 5: tussenkopjes tellen niet als product', () => {
  const r = parseRecipe('Gehaktballen\n\nIngrediënten voor 3 personen:\nVoor de ballen\n300 g gehakt\n1 ei\nSaus:\n1 pakje roomboter\nVoor erbij\nsperziebonen\n\nBereidingswijze:\nBraad de ballen.');
  assert.equal(r.persons, 3);
  assert.deepEqual(short(r.items), ['Gehakt|300 gram', 'Ei|1', 'Roomboter|1 pakje', 'Sperziebonen|']);
});

test('recept 6: alles op één regel achter de kop', () => {
  const r = parseRecipe('Omelet\nIngrediënten: 3 eieren, 1 ui, gesnipperd, 50 g geraspte kaas, zout\nBereiding: klop de eieren los.');
  assert.deepEqual(short(r.items), ['Eieren|3', 'Ui|1', 'Geraspte kaas|50 gram', '-Zout|']);
});

test('recept 7: tabbladen van een website boven de echte koppen', () => {
  const r = parseRecipe('Broccolisoep\nIngrediënten\nBereiding\n\nIngrediënten\n▢ 1 broccoli\n▢ 1 bouillonblokje\n\nKeukenspullen\nstaafmixer\n\nBereiding\nKook de broccoli.');
  assert.equal(r.name, 'Broccolisoep');
  assert.deepEqual(short(r.items), ['Broccoli|1', 'Bouillonblokje|1']);
});

test('recept 8: "Dit heb je nodig" als kop', () => {
  const r = parseRecipe('Salade\nDit heb je nodig:\n* 1 krop sla\n* ½ komkommer\n* 1 bakje feta\nZo maak je het:\nMeng alles.');
  assert.deepEqual(short(r.items), ['Sla|1 krop', 'Komkommer|½', 'Feta|1 bakje']);
});

test('recept 9: alleen ingrediënten, geen naam', () => {
  const r = parseRecipe('Melk\n3 eieren\n200 g bloem');
  assert.equal(r.name, '');
  assert.deepEqual(short(r.items), ['Melk|', 'Eieren|3', 'Bloem|200 gram']);
});

test('recept 10: kop zonder naam erboven, bereiding zonder kop', () => {
  const r = parseRecipe('Ingrediënten\n400 g spaghetti\n1 courgette, in plakjes\nKook de spaghetti volgens de verpakking.\nBak de courgette in 5 minuten goudbruin.');
  assert.equal(r.name, '');
  assert.deepEqual(short(r.items), ['Spaghetti|400 gram', 'Courgette|1']);
  assert.equal(r.skipped.length, 2);
});

test('lege of rare invoer geeft geen fout', () => {
  for (const t of ['', null, undefined, '\n\n', '1/0 ui', '()', '----', '4', 'https://voorbeeld.nl/recept']) {
    const r = parseRecipe(t);
    assert.ok(Array.isArray(r.items) && Array.isArray(r.skipped));
  }
  // Alleen http(s) telt als link.
  assert.equal(parseRecipe('javascript:alert(1)\nSoep').url, '');
});

test('Lijst plakken is niet veranderd', () => {
  assert.deepEqual(parseLine('2 el olijfolie'), { name: '2 el olijfolie', qty: '' });
});

test('twijfelgevallen: de hele receptregel, zonder hoeveelheid', () => {
  for (const line of ['1 rode, gele en groene paprika', 'Rode en gele paprika', "2 tortilla's per persoon"]) {
    const [i] = parseIngredient(line);
    assert.deepEqual([i.name, i.qty, i.doubt, i.on], [line, '', true, true]);
  }
  // Geen twijfel: één product.
  for (const line of ['1 rode paprika', '1 rode of gele paprika', 'peper en zout']) {
    assert.ok(parseIngredient(line).every((i) => !i.doubt), line);
  }
});

test('onbekend product wordt een twijfelgeval, behalve als je het zelf al hebt', () => {
  const state = newState();
  const items = parseRecipe('Ingrediënten\n1 bouquet garni\n2 kruimige aardappelen\n1 pureestamper').items;
  assert.deepEqual(markUnknown(items, state).map((i) => [i.name, i.qty, !!i.doubt]),
    [['1 bouquet garni', '', true], ['Kruimige aardappelen', '2', false], ['Pureestamper', '1', false]]);
  addProduct(state, { name: 'Bouquet garni' });
  assert.equal(markUnknown(items, state)[0].name, 'Bouquet garni');
  assert.equal(items[0].doubt, undefined); // de lijst zelf verandert niet
});

test('keukenspullen: vinkje uit, met en zonder kop', () => {
  check([['pureestamper', '-Pureestamper|'], ['staafmixer', '-Staafmixer|'], ['1 ovenschaal (20 x 30 cm)', '-Ovenschaal|1'], ['marsepein', 'Marsepein|']]);
  assert.deepEqual(short(parseRecipe('1 ui\n2 wortels\nstaafmixer').items), ['Ui|1', 'Wortels|2', '-Staafmixer|']);
});

test('extra woorden in de Productgids', () => {
  for (const [w, want] of [['Spekreepjes', 'Spekjes'], ['Venkelknol', 'Venkel'], ['Eidooiers', 'Eieren'], ['Lente-uitjes', 'Bosui'], ['Runderpoulet', 'Stoofvlees']]) {
    assert.equal(catalogMatch(w)?.name, want, w);
  }
});

test('naam in hoofdletters wordt gewoon geschreven', () => {
  assert.equal(parseRecipe('SOEP MET PREI EN SPEK\n\n1 prei').name, 'Soep met prei en spek');
  assert.equal(parseRecipe('Soep met BBQ-saus\n\n1 prei').name, 'Soep met BBQ-saus');
});

// Zelfde opbouw als de HTML-export van Paprika op Windows, met een eigen recept.
const HTML = `<!DOCTYPE html>
<html><head><style>.name { font-size: 18px; } /* 2 eieren */</style></head><body>
<!-- Recipe -->
<div class="recipe" itemscope itemtype="http://schema.org/Recipe">
  <div class="photobox"><a href="#"><img src="Images/a.jpg"/></a></div>
  <h1 itemprop="name" class="name">PREISOEP MET CR&Egrave;ME</h1>
  <p class="rating" value="4">★★★★</p><p class="categories">Soep</p>
  <p class="metadata"><b>Total Time: </b><span>30 MIN.</span> <b>Servings: </b><span>4 PERS.</span>
  <b>Source: </b><a itemprop="url" href="https://voorbeeld.nl/soep?a=1&amp;b=2">voorbeeld.nl</a></p>
  <h3 class="subhead">Ingredients</h3>
  <div class="ingredients text">
    <p class="line" itemprop="recipeIngredient"><strong>3</strong> preien</p><p class="line"><strong>&frac12;</strong> bosje peterselie</p><p class="line"><strong>125</strong> ml cr&egrave;me fra&#238;che</p><p class="line">staafmixer</p>
  </div>
  <h3 class="subhead">Directions</h3>
  <div><p>Snijd 2 preien in ringen.</p></div>
  <h3 class="subhead">Nutrition</h3><div><p>P.P. 300 KCAL</p></div>
</div>
<script>var items = ['5 appels'];</script></body></html>`;

test('HTML-export van een recept-app', () => {
  const r = parseRecipe(HTML);
  assert.equal(r.name, 'Preisoep met crème');
  assert.equal(r.persons, 4);
  assert.equal(r.url, 'https://voorbeeld.nl/soep?a=1&b=2');
  assert.deepEqual(short(r.items), ['Preien|3', 'Peterselie|½ bosje', 'Crème fraîche|125 ml', '-Staafmixer|']);
  // Zonder bronlink telt schema.org niet als link.
  assert.equal(parseRecipe(HTML.replace(/<a itemprop.*?<\/a>/, '')).url, '');
  assert.ok(!/[<>]|appels|font-size/.test(htmlToText(HTML)));
});

test('zoekveld: recept of gewone lijst?', () => {
  assert.ok(looksLikeRecipe('Soep\nIngrediënten:\n1 ui\n2 preien'));
  assert.ok(looksLikeRecipe(HTML));
  assert.ok(!looksLikeRecipe('Melk 2 liter\n- brood\nboodschappen voor ingrediënten'));
  assert.ok(!looksLikeRecipe(''));
});
