// Padvinker - vaste lijst met productcategorieën.
//
// Waarom een vaste lijst: de gebruiker kan geen categorieën toevoegen,
// hernoemen of verwijderen. Zo ontstaat er geen wildgroei ("zuivel", "Zuivel ",
// "melkproducten"), en kan elke winkel dezelfde categorieën aan een spot koppelen.
//
// Keten (zie ook model.js):  product.cat  →  store.catSpot[cat]  →  spot  →  positie
//
// Velden per categorie:
// - id:    stabiele sleutel. Staat in de data (product.cat, store.catSpot).
//          NOOIT wijzigen of hergebruiken. Een nieuwe naam mag wel: die staat alleen hier.
// - name:  weergavenaam in de UI (label-chip). Kort houden (liefst < 20 tekens):
//          de chip staat in een smalle rij op de telefoon.
// - route: standaardplek in de looproute (kleiner = eerder). Gebruikt zolang
//          Padvinker in een winkel nog niets weet. Een schatting van een
//          gangbare supermarkt, niet onderzocht; leren corrigeert dit per winkel.
//          Stappen van 10, zodat er later iets tussen kan zonder alles te hernummeren.
// - words: zoekwoorden en synoniemen (kleine letters). Voor het categorie-sheet
//          ("fris" vindt "Fris, water en sap") en voor de gok (guessCats in catalog.js).
// - examples: grijze regel onder de naam in het categorie-sheet, zodat de gebruiker
//          ziet wat erin hoort zonder de lijst uit zijn hoofd te kennen. Moet kloppen
//          met de catalogus: een voorbeeld dat daar elders staat, verwart (test).
//
// - group: kleurgroep (GROUPS hieronder): categorieën die in vrijwel elke supermarkt
//          bij elkaar liggen, delen een kleur. Zo zie je op de Zoeken-pagina aan de
//          kleur waar je een product ongeveer vindt. Alleen voor de weergave.
//
// `anders` is geen echte categorie maar een status: "nog niet ingedeeld".
// Hij staat altijd onderaan (route 999) en hoort niet in de keuzelijst-voorstellen.

export const OTHER = 'anders';

export const CATEGORIES = [
  { id: 'groente-fruit', group: 'vers', name: 'Groente en fruit', route: 10, words: ['groente', 'groenten', 'fruit', 'aardappel', 'aardappelen', 'sla', 'verse kruiden'], examples: 'aardappelen, sla, appels, verse kruiden' },
  { id: 'brood', group: 'brood-ontbijt', name: 'Brood en bakkerij', route: 20, words: ['brood', 'bakker', 'bakkerij', 'broodjes', 'croissant', 'gebak'], examples: 'brood, broodjes, croissants, gebak' },
  { id: 'vlees', group: 'vlees-vis', name: 'Vlees', route: 30, words: ['vlees', 'slager', 'slagerij', 'kip', 'gehakt', 'biefstuk', 'worst'], examples: 'kip, gehakt, worst, spekjes' },
  { id: 'vis', group: 'vlees-vis', name: 'Vis', route: 40, words: ['vis', 'zalm', 'garnalen', 'kabeljauw'], examples: 'zalm, kibbeling, garnalen' },
  { id: 'vega', group: 'vlees-vis', name: 'Vegetarisch', route: 50, words: ['vega', 'vegetarisch', 'vegan', 'tofu', 'tempeh', 'vleesvervanger'], examples: 'tofu, vegaburger, vleesvervangers' },
  { id: 'maaltijden', group: 'houdbaar', name: 'Maaltijden en salades', route: 60, words: ['maaltijd', 'maaltijden', 'salade', 'salades', 'kant-en-klaar', 'verse soep', 'hummus'], examples: 'kant-en-klaar, salades, verse pasta, verse soep' },
  { id: 'vleeswaren', group: 'vlees-vis', name: 'Vleeswaren', route: 70, words: ['vleeswaren', 'ham', 'salami', 'kipfilet'], examples: 'ham, salami, rookvlees' },
  { id: 'kaas', group: 'koeling', name: 'Kaas', route: 80, words: ['kaas', 'brie', 'smeerkaas'], examples: 'jong belegen, brie, geraspte kaas' },
  { id: 'zuivel', group: 'koeling', name: 'Zuivel', route: 90, words: ['zuivel', 'melk', 'yoghurt', 'boter', 'vla', 'toetje', 'toetjes', 'kwark', 'sojamelk', 'havermelk', 'plantaardig'], examples: 'melk, yoghurt, boter, slagroom' },
  { id: 'eieren', group: 'koeling', name: 'Eieren', route: 100, words: ['ei', 'eieren'], examples: 'eieren' },
  { id: 'pasta-rijst', group: 'houdbaar', name: 'Pasta en rijst', route: 110, words: ['pasta', 'rijst', 'spaghetti', 'macaroni', 'couscous', 'noedels', 'granen'], examples: 'spaghetti, macaroni, rijst, couscous' },
  { id: 'wereldkeuken', group: 'houdbaar', name: 'Wereldkeuken', route: 120, words: ['wereldkeuken', 'oosters', 'mexicaans', 'wraps', 'sambal', 'ketjap', 'kokosmelk', 'nasi', 'bami'], examples: 'sambal, ketjap, wraps, kroepoek' },
  { id: 'conserven-soep', group: 'houdbaar', name: 'Conserven en soep', route: 130, words: ['conserven', 'blik', 'pot', 'soep', 'bonen', 'augurken', 'zilveruitjes', 'appelmoes', 'zuur'], examples: 'blik en pot, augurken, appelmoes, soep' },
  { id: 'sauzen-olie', group: 'houdbaar', name: 'Sauzen en olie', route: 140, words: ['saus', 'sauzen', 'olie', 'mayonaise', 'mayo', 'mosterd', 'azijn', 'dressing', 'ketchup'], examples: 'azijn, mayonaise, olie, pesto' },
  { id: 'kruiden', group: 'houdbaar', name: 'Kruiden en specerijen', route: 150, words: ['kruiden', 'specerijen', 'zout', 'peper', 'bouillon', 'gedroogde kruiden', 'mix', 'mixen', 'maaltijdmix', 'ovenmix'], examples: 'peper en zout, bouillon, maaltijdmixen, gedroogde kruiden' },
  { id: 'bakken', group: 'houdbaar', name: 'Bakken', route: 160, words: ['bakken', 'meel', 'bloem', 'suiker', 'gist', 'bakpoeder', 'bakmix'], examples: 'meel, suiker, gist, bakmix' },
  { id: 'ontbijt', group: 'brood-ontbijt', name: 'Ontbijt', route: 170, words: ['ontbijt', 'muesli', 'cornflakes', 'havermout', 'beschuit', 'crackers', 'ontbijtkoek'], examples: 'muesli, havermout, beschuit, crackers' },
  { id: 'beleg', group: 'brood-ontbijt', name: 'Houdbaar beleg', route: 180, words: ['beleg', 'jam', 'pindakaas', 'hagelslag', 'honing', 'chocopasta'], examples: 'jam, pindakaas, hagelslag, honing' },
  { id: 'koffie-thee', group: 'drank', name: 'Koffie en thee', route: 190, words: ['koffie', 'thee', 'cups', 'pads', 'koffiebonen', 'theezakjes'], examples: 'koffie, thee, cups, koffiemelk' },
  { id: 'koek-snoep', group: 'snoep', name: 'Koek en snoep', route: 200, words: ['koek', 'koekjes', 'snoep', 'drop', 'chocolade', 'reep'], examples: 'koekjes, chocolade, drop, snoep' },
  { id: 'chips-noten', group: 'snoep', name: 'Chips en noten', route: 210, words: ['chips', 'noten', 'nootjes', "pinda's", 'popcorn', 'zoutjes', 'snacks', 'borrel'], examples: 'chips, nootjes, zoutjes, popcorn' },
  { id: 'fris-water-sap', group: 'drank', name: 'Fris, water en sap', route: 220, words: ['fris', 'frisdrank', 'water', 'sap', 'cola', 'limonade', 'siroop', 'mineraalwater'], examples: 'frisdrank, water, sap, siroop' },
  { id: 'alcohol', group: 'drank', name: 'Bier en wijn', route: 230, words: ['bier', 'wijn', 'alcohol', 'sterke drank', 'jenever', 'whisky', 'drank'], examples: 'bier, wijn, sterke drank' },
  { id: 'diepvries', group: 'diepvries', name: 'Diepvries', route: 240, words: ['diepvries', 'bevroren', 'ijs', 'pizza', 'diepvriesgroente'], examples: 'ijs, pizza, friet, diepvriesgroente' },
  { id: 'baby', group: 'non-food', name: 'Baby en kind', route: 250, words: ['baby', 'kind', 'luiers', 'babyvoeding'], examples: 'luiers, babyvoeding, billendoekjes' },
  { id: 'verzorging', group: 'non-food', name: 'Verzorging', route: 260, words: ['verzorging', 'drogist', 'shampoo', 'tandpasta', 'deo', 'deodorant', 'pleisters', 'zeep'], examples: 'shampoo, tandpasta, deo, vitamines' },
  { id: 'huishouden', group: 'non-food', name: 'Huishouden', route: 270, words: ['huishouden', 'schoonmaak', 'vaatwasser', 'wasmiddel', 'wc-papier', 'keukenrol', 'afwas'], examples: 'wasmiddel, wc-papier, schoonmaak, vuilniszakken' },
  { id: 'huisdier', group: 'non-food', name: 'Huisdier', route: 280, words: ['huisdier', 'kat', 'hond', 'kattenvoer', 'hondenvoer', 'kattenbakvulling'], examples: 'kattenvoer, hondenvoer, kattenbakvulling' },
  { id: 'overig', group: 'non-food', name: 'Overig non-food', route: 290, words: ['overig', 'non-food', 'batterijen', 'kaarsen', 'bloemen', 'planten'], examples: 'batterijen, lampen, kaarsen, bloemen' },
  { id: OTHER, group: 'non-food', name: 'Nog niet ingedeeld', route: 999, words: [] },
];

// Kleurgroepen (Zoeken-pagina: kleurband op tegels, strook links met plaatjes).
// short = kort woord onder het plaatje in de strook (past in ±64px).
// Altijd dezelfde kleur per groep; goed van elkaar te onderscheiden.
export const GROUPS = {
  vers: { short: 'Vers', name: 'Vers', color: '#3f9b3a' },
  'vlees-vis': { short: 'Vlees/vis', name: 'Vlees en vis', color: '#d2453b' },
  koeling: { short: 'Koeling', name: 'Koeling', color: '#2f74c8' },
  'brood-ontbijt': { short: 'Brood', name: 'Brood en ontbijt', color: '#e0a400' },
  houdbaar: { short: 'Houdbaar', name: 'Houdbaar', color: '#e5761f' },
  snoep: { short: 'Snoep', name: 'Snoep en chips', color: '#d0469a' },
  drank: { short: 'Drank', name: 'Drank', color: '#14a3a8' },
  diepvries: { short: 'Diepvries', name: 'Diepvries', color: '#7fb6e6' },
  'non-food': { short: 'Overig', name: 'Non-food', color: '#8a8f87' },
};

const fold = (s) => (s || '').trim().toLocaleLowerCase('nl');
const byId = new Map(CATEGORIES.map((c) => [c.id, c]));

// Categorie op id; een onbekende id (bijv. uit oudere data) telt als "anders",
// zodat de app nooit stukloopt op een categorie die niet (meer) bestaat.
export function category(id) {
  return byId.get(id) || byId.get(OTHER);
}

// Categorie die past bij een tekst: eerst de exacte naam, dan een zoekwoord.
// Alleen hele overeenkomsten; dit is géén vrij zoeken (dat doet het categorie-sheet).
// Voorbeeld: "fris" → Fris, water en sap; "Zuivel" → Zuivel; "boerenkool" → null.
export function categoryByText(text) {
  const t = fold(text);
  if (!t) return null;
  return CATEGORIES.find((c) => c.id !== OTHER && fold(c.name) === t)
    || CATEGORIES.find((c) => c.id !== OTHER && c.words.includes(t))
    || null;
}

// Kleur van een categorie (via zijn groep); onbekende id → grijs (non-food).
export function catColor(id) {
  return GROUPS[category(id).group]?.color || GROUPS['non-food'].color;
}
