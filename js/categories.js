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
//          ("fris" vindt "Fris, water en sap") en later voor het automatisch indelen.
//
// `anders` is geen echte categorie maar een status: "nog niet ingedeeld".
// Hij staat altijd onderaan (route 999) en hoort niet in de keuzelijst-voorstellen.

export const OTHER = 'anders';

export const CATEGORIES = [
  { id: 'groente-fruit', name: 'Groente en fruit', route: 10, words: ['groente', 'groenten', 'fruit', 'aardappel', 'aardappelen', 'sla', 'verse kruiden'] },
  { id: 'brood', name: 'Brood en bakkerij', route: 20, words: ['brood', 'bakker', 'bakkerij', 'broodjes', 'croissant', 'gebak'] },
  { id: 'vlees', name: 'Vlees', route: 30, words: ['vlees', 'slager', 'slagerij', 'kip', 'gehakt', 'biefstuk', 'worst'] },
  { id: 'vis', name: 'Vis', route: 40, words: ['vis', 'zalm', 'garnalen', 'kabeljauw'] },
  { id: 'vega', name: 'Vegetarisch', route: 50, words: ['vega', 'vegetarisch', 'vegan', 'tofu', 'tempeh', 'vleesvervanger'] },
  { id: 'maaltijden', name: 'Maaltijden en salades', route: 60, words: ['maaltijd', 'maaltijden', 'salade', 'salades', 'kant-en-klaar', 'verse soep', 'hummus'] },
  { id: 'vleeswaren', name: 'Vleeswaren', route: 70, words: ['vleeswaren', 'ham', 'salami', 'kipfilet'] },
  { id: 'kaas', name: 'Kaas', route: 80, words: ['kaas', 'brie', 'smeerkaas'] },
  { id: 'zuivel', name: 'Zuivel', route: 90, words: ['zuivel', 'melk', 'yoghurt', 'boter', 'vla', 'toetje', 'toetjes', 'kwark', 'sojamelk', 'havermelk', 'plantaardig'] },
  { id: 'eieren', name: 'Eieren', route: 100, words: ['ei', 'eieren'] },
  { id: 'pasta-rijst', name: 'Pasta en rijst', route: 110, words: ['pasta', 'rijst', 'spaghetti', 'macaroni', 'couscous', 'noedels', 'granen'] },
  { id: 'wereldkeuken', name: 'Wereldkeuken', route: 120, words: ['wereldkeuken', 'oosters', 'mexicaans', 'wraps', 'sambal', 'ketjap', 'kokosmelk', 'nasi', 'bami'] },
  { id: 'conserven-soep', name: 'Conserven en soep', route: 130, words: ['conserven', 'blik', 'pot', 'soep', 'bonen', 'augurken'] },
  { id: 'sauzen-olie', name: 'Sauzen en olie', route: 140, words: ['saus', 'sauzen', 'olie', 'mayonaise', 'mayo', 'mosterd', 'azijn', 'dressing', 'ketchup'] },
  { id: 'kruiden', name: 'Kruiden en specerijen', route: 150, words: ['kruiden', 'specerijen', 'zout', 'peper', 'bouillon', 'gedroogde kruiden'] },
  { id: 'bakken', name: 'Bakken', route: 160, words: ['bakken', 'meel', 'bloem', 'suiker', 'gist', 'bakpoeder', 'bakmix'] },
  { id: 'ontbijt', name: 'Ontbijt', route: 170, words: ['ontbijt', 'muesli', 'cornflakes', 'havermout', 'beschuit', 'crackers', 'ontbijtkoek'] },
  { id: 'beleg', name: 'Houdbaar beleg', route: 180, words: ['beleg', 'jam', 'pindakaas', 'hagelslag', 'honing', 'chocopasta'] },
  { id: 'koffie-thee', name: 'Koffie en thee', route: 190, words: ['koffie', 'thee', 'cups', 'pads', 'koffiebonen', 'theezakjes'] },
  { id: 'koek-snoep', name: 'Koek en snoep', route: 200, words: ['koek', 'koekjes', 'snoep', 'drop', 'chocolade', 'reep'] },
  { id: 'chips-noten', name: 'Chips en noten', route: 210, words: ['chips', 'noten', 'nootjes', "pinda's", 'popcorn', 'zoutjes', 'snacks', 'borrel'] },
  { id: 'fris-water-sap', name: 'Fris, water en sap', route: 220, words: ['fris', 'frisdrank', 'water', 'sap', 'cola', 'limonade', 'siroop', 'mineraalwater'] },
  { id: 'alcohol', name: 'Bier en wijn', route: 230, words: ['bier', 'wijn', 'alcohol', 'sterke drank', 'jenever', 'whisky', 'drank'] },
  { id: 'diepvries', name: 'Diepvries', route: 240, words: ['diepvries', 'bevroren', 'ijs', 'pizza', 'diepvriesgroente'] },
  { id: 'baby', name: 'Baby en kind', route: 250, words: ['baby', 'kind', 'luiers', 'babyvoeding'] },
  { id: 'verzorging', name: 'Verzorging', route: 260, words: ['verzorging', 'drogist', 'shampoo', 'tandpasta', 'deo', 'deodorant', 'pleisters', 'zeep'] },
  { id: 'huishouden', name: 'Huishouden', route: 270, words: ['huishouden', 'schoonmaak', 'wasmiddel', 'wc-papier', 'keukenrol', 'afwas'] },
  { id: 'huisdier', name: 'Huisdier', route: 280, words: ['huisdier', 'kat', 'hond', 'kattenvoer', 'hondenvoer', 'kattenbakvulling'] },
  { id: 'overig', name: 'Overig non-food', route: 290, words: ['overig', 'non-food', 'batterijen', 'kaarsen', 'bloemen', 'planten'] },
  { id: OTHER, name: 'Nog niet ingedeeld', route: 999, words: [] },
];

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
