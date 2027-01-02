// Padvinker - een geplakt recept lezen. Pure functies, te testen met node --test.
//
// parseRecipe(tekst) -> { name, url, persons, items, skipped }
//   name     naam van het recept ('' als die niet te vinden is)
//   url      eerste http(s)-link in de tekst, of ''
//   persons  aantal personen (getal), of null
//   items    ingrediënten: [{ text, name, qty, on, doubt }]
//              text  de regel zoals hij in het recept staat ("2 el olijfolie, extra vierge")
//              name  productnaam voor de lijst ("Olijfolie")
//              qty   hoeveelheid voor de lijst, alleen winkelmaten ("500 gram", "3", "1 blik");
//                    bij keukenmaten (el, tl, snufje) leeg: die staan alleen in text
//              on    staat het vinkje aan? Uit bij spullen die je meestal in huis hebt
//              doubt (alleen als het zo is) twijfelgeval: name is dan de hele receptregel en
//                    qty is leeg, zodat er nooit een verkeerd aantal op de lijst komt
//   skipped  regels die geen ingrediënt leken; de gebruiker kan ze er alsnog bij zetten.
//            De bereiding (onder een eigen kop) staat hier niet in.
//
// De tekst mag ook HTML-code zijn (export uit een recept-app); zie htmlToText.
//
// Waarom niet gewoon parseLine uit import.js? Een boodschappenlijst en een recept
// zien er anders uit: breuken, keukenmaten en bijzinnen ("geschild en in blokjes").
// parseLine blijft zoals hij is, zodat Lijst plakken niet verandert.
import { capFirst, norm, compact, findProductByName, findProductByWords, findGidsProduct, addGidsProduct, addProduct, addLoose, findLoose, updateRecipeItem, wordKey, looseKey, allProducts, isRefused } from './model.js';
import { cleanLine } from './import.js';
import { GLYPHS, toNumber, showNumber, sumQty } from './qty.js';
import { catalogMatch, autoCat } from './catalog.js';
import { candidates, doubtOf, matchRow } from './match.js';

// ---------------------------------------------------------------------------
// Alle taalwoorden bij elkaar, zodat een tweede taal later kan. De Engelse koppen
// staan erbij omdat recept-apps (Paprika) die ook bij een Nederlands recept zetten.
// ---------------------------------------------------------------------------
const WORDS = {
  // Koppen waar de ingrediënten beginnen. startSoft telt alleen als start niet voorkomt.
  start: ['ingrediënten', 'ingredienten', 'ingrediëntenlijst', 'ingredients'],
  startSoft: ['benodigdheden', 'dit heb je nodig', 'wat heb je nodig', 'je hebt nodig', 'nodig', 'boodschappen'],
  // Koppen waar iets anders begint.
  end: ['bereiding', 'bereidingswijze', 'instructies', 'werkwijze', 'zo maak je het', 'aan de slag', 'stappen',
    'keukenspullen', 'keukengerei', 'materialen', 'voedingswaarde', 'voedingswaarden', 'tip', 'tips', 'notities',
    'variatietip', 'combinatietip', 'serveertip', 'bewaartip', 'directions', 'instructions', 'method', 'notes', 'nutrition',
    'description', 'beschrijving', 'omschrijving'],
  // Winkelmaten: schrijfwijze in het recept -> zo komt hij op de lijst.
  shop: {
    gram: 'gram', gr: 'gram', g: 'gram', kilogram: 'kg', kilo: 'kg', kg: 'kg',
    liter: 'liter', l: 'liter', ml: 'ml', cl: 'cl', dl: 'dl', milliliter: 'ml', deciliter: 'dl',
    stuks: 'stuks', stuk: 'stuk', st: 'stuks', pond: 'pond', ons: 'ons',
    ...Object.fromEntries(['pak', 'pakken', 'pakje', 'pakjes', 'zak', 'zakken', 'zakje', 'zakjes',
      'blik', 'blikken', 'blikje', 'blikjes', 'fles', 'flessen', 'flesje', 'flesjes', 'pot', 'potten', 'potje', 'potjes',
      'bos', 'bossen', 'bosje', 'bosjes', 'doos', 'dozen', 'doosje', 'doosjes', 'rol', 'rollen', 'bak', 'bakken', 'bakje', 'bakjes',
      'beker', 'bekers', 'bekertje', 'bekertjes', 'kuipje', 'kuipjes', 'krop', 'kroppen', 'struik', 'struiken', 'stronk', 'stronken',
      'bol', 'bollen', 'bolletje', 'bolletjes', 'plak', 'plakken', 'plakje', 'plakjes', 'vel', 'vellen', 'velletje', 'velletjes',
      'tros', 'trossen', 'net', 'netje', 'blokje', 'blokjes'].map((u) => [u, u])),
  },
  // Maten met een decimaal getal ("1,5 kg"); de andere krijgen een breuk ("½ bosje").
  metric: ['gram', 'kg', 'liter', 'ml', 'cl', 'dl'],
  // Losse winkelmaat zonder getal: "Pak melk" = 1 pak.
  single: ['pak', 'pakje', 'zak', 'zakje', 'blik', 'blikje', 'fles', 'flesje', 'pot', 'potje', 'bos', 'bosje',
    'doos', 'doosje', 'bakje', 'beker', 'bekertje', 'kuipje', 'krop'],
  // Keukenmaten: die koop je niet per stuk, dus geen hoeveelheid op de lijst.
  kitchen: ['el', 'eetl', 'eetlepel', 'eetlepels', 'tl', 'theel', 'theelepel', 'theelepels', 'lepel', 'lepels',
    'snuf', 'snufje', 'snufjes', 'scheut', 'scheutje', 'scheutjes', 'teen', 'tenen', 'teentje', 'teentjes',
    'hand', 'handje', 'handjes', 'handvol', 'handenvol', 'tak', 'takken', 'takje', 'takjes', 'blaadje', 'blaadjes', 'blad', 'bladeren',
    'stengel', 'stengels', 'steeltje', 'steeltjes', 'mespunt', 'mespuntje', 'druppel', 'druppels', 'klontje', 'klont', 'klontjes',
    'kneepje', 'knijpje', 'stukje', 'stukjes', 'kop', 'koppen', 'kopje', 'kopjes', 'mok', 'glas', 'glazen', 'cup', 'cups', 'cm'],
  numbers: { een: 1, één: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, half: 0.5, halve: 0.5, anderhalve: 1.5, anderhalf: 1.5 },
  approx: ['ca', 'circa', 'ongeveer', 'plm', 'ruim', 'krap', 'minimaal', 'evt', 'eventueel', 'optioneel', 'nog', 'extra'],
  // Vage aantallen: geen hoeveelheid op de lijst ("een paar takjes munt").
  vague: ['paar', 'enkele', 'beetje', 'wat'],
  // Alleen weg direct na het getal: "1 grote ui" -> Ui.
  size: ['grote', 'groot', 'kleine', 'klein', 'middelgrote', 'middelgroot', 'flinke', 'flink', 'dikke', 'dunne', 'volle',
    'afgestreken', 'royale', 'forse', 'mooie', 'stevige', 'rijpe', 'overrijpe'],
  // Voorbewerking vóór de naam: "gesnipperde ui". Niet: geraspte, gesneden en gepelde
  // ("geraspte kaas", "gesneden boerenkool" en "gepelde tomaten" zijn zo te koop).
  prepFront: ['gesnipperde', 'fijngesneden', 'fijngehakte', 'grofgehakte', 'gehakte', 'geschilde', 'gewassen', 'uitgelekte',
    'versgemalen', 'gemalen verse', 'geperste', 'uitgeperste', 'geklopte', 'gesmolten'],
  // Voorbewerking achter de naam. "gehakt" alleen staat hier bewust niet: dat is vlees.
  prepBack: ['gesnipperd', 'fijngesneden', 'fijngehakt', 'grofgehakt', 'fijn gehakt', 'grof gehakt', 'fijn gesneden', 'grof gesneden',
    'geschild', 'gewassen', 'uitgelekt', 'geperst', 'uitgeperst', 'geraspt', 'gepeld', 'gehalveerd', 'ontdooid', 'geklopt',
    'gesmolten', 'optioneel', 'eventueel', 'evt', 'uitlekgewicht'],
  // Bijzinnen zonder komma. "zonder pit" blijft staan (olijven zonder pit is een product).
  clauses: [
    String.raw`in (?:\p{L}+ ){0,2}(?:reep|repen|reepjes|blokjes|blokken|plakjes|plakken|stukjes|stukken|ringen|ringetjes|parten|partjes|schijfjes|schijven|dobbelsteentjes|roosjes|kwarten|vieren|tweeën|helften)`,
    String.raw`zonder (?:zaadjes|zaden|zaad|zaadlijsten|korst|steeltjes|steel|vel)`,
    String.raw`(?:naar (?:smaak|keuze|wens)|op kamertemperatuur|ter garnering)`,
    String.raw`(?:om|voor) (?:in |mee |erin |ermee |het |de |te |erbij|bij |erover|eroverheen|op |over )`,
    String.raw`(?:\+|plus) (?:\p{L}+ ){0,2}extra`,
    'per persoon',
    String.raw`(?:van|à) (?:ca\.? |circa |ongeveer )?\d`,
  ],
  colours: ['rode', 'gele', 'groene', 'oranje', 'witte', 'zwarte', 'bruine', 'blauwe', 'verse', 'gedroogde', 'zoete', 'zure'],
  // Meer kleuren in één regel zijn meer producten: "1 rode, gele en groene paprika".
  trueColours: ['rode', 'gele', 'groene', 'oranje', 'witte', 'zwarte', 'bruine', 'blauwe', 'paarse'],
  // Keukenspullen: staan soms tussen de ingrediënten; vinkje uit. Ook als eind van een
  // woord ("pureestamper"). Een product uit de Productgids gaat altijd voor.
  tools: ['stamper', 'mixer', 'ovenschaal', 'bakblik', 'bakplaat', 'bakvorm', 'springvorm', 'pan', 'wok', 'keukenmachine',
    'blender', 'garde', 'rasp', 'zeef', 'vergiet', 'deegroller', 'dunschiller', 'snijplank', 'keukenweegschaal', 'maatbeker'],
  juice: String.raw`^(?:het |de )?(?:\p{L}+ )?(?:sap|rasp|schil|zeste)(?: en (?:het |de )?(?:\p{L}+ )?(?:sap|rasp|schil|zeste))? van (?:de |het )?`,
  // Meestal in huis: vinkje uit.
  pantry: ['zout', 'zeezout', 'grof zeezout', 'grof zout', 'keukenzout', 'peper', 'zwarte peper', 'witte peper', 'verse peper',
    'gemalen peper', 'gemalen zwarte peper', 'olie', 'olijfolie', 'milde olijfolie', 'extra vierge olijfolie', 'zonnebloemolie',
    'arachideolie', 'bakolie', 'plantaardige olie', 'water', 'warm water', 'koud water', 'lauw water', 'lauwwarm water', 'kokend water'],
  // Eerste woord van een stap in de bereiding.
  verbs: ['verwarm', 'verhit', 'snijd', 'snij', 'kook', 'bak', 'meng', 'voeg', 'roer', 'doe', 'schep', 'giet', 'breng', 'laat',
    'schil', 'hak', 'snipper', 'pel', 'was', 'serveer', 'bestrooi', 'strooi', 'leg', 'zet', 'haal', 'klop', 'kneed', 'rooster',
    'braad', 'fruit', 'stamp', 'pureer', 'verdeel', 'besmeer', 'vet', 'bereid', 'maak', 'neem', 'spoel', 'rasp', 'halveer',
    'garneer', 'dek', 'prik', 'rol', 'vul', 'bewaar', 'bekijk', 'kies', 'proef', 'blus', 'wok', 'grill', 'marineer', 'begin', 'ondertussen', 'intussen'],
  persons: String.raw`(?:personen|persoon|pers|porties|portie|eters|servings|serves)`,
  // Regels met gegevens over het recept: tijd, soort gerecht, calorieën.
  meta: String.raw`^(?:(?:bereidingstijd|voorbereiding(?:stijd)?|kooktijd|oventijd|wachttijd|totale tijd|totaal|tijd|prep time|cook time|total time|moeilijkheid(?:sgraad)?|niveau|difficulty|categorie(?:ën)?|categories|gang|keuken|soort gerecht|bron|source|rating|beoordeling)\b.*|(?:ca\.? )?\d+(?:\s*[-–]\s*\d+)?\s*(?:min|minuten|uur|kcal|calorieën)\b.*|(?:hoofd|voor|na|bij|lunch)gerecht)$`,
};

// ---------------------------------------------------------------------------
// Regels (regex) die uit de woorden hierboven volgen
// ---------------------------------------------------------------------------
const alt = (ws) => [...ws].sort((a, b) => b.length - a.length).join('|');
const END = String.raw`(?![\p{L}\d])`; // einde van een woord, ook na ë of é
const rx = (s, flags = 'iu') => new RegExp(s, flags);

const NUM = String.raw`(?:\d+\s*[${GLYPHS}]|[${GLYPHS}]|\d+\s+\d\/\d|\d\/\d|\d+(?:[.,]\d+)?)`;
// "2", "2-3", "2 à 3", "1 of 2"
const RANGE = String.raw`(${NUM})(?:\s*(?:-|–|à|a|tot|of)\s*(${NUM}))?`;
const SHOP = alt(Object.keys(WORDS.shop));
const KITCHEN = alt(WORDS.kitchen);

const BULLET = /^(?:[\s\-–—*•·◦▪▫●○■□▢☐☑☒✓✔✗✘>]+|\[[ xX✓]?\]\s*|\d+[.)]\s+)+/;
const LEAD_NUM = rx(String.raw`^${RANGE}\s*(?:[x×]\s+)?`);
const LEAD_WORD = rx(String.raw`^(${alt(Object.keys(WORDS.numbers))})\s+(?!om half)`);
const LEAD_APPROX = rx(String.raw`^(?:(?:${alt(WORDS.approx)})${END}\.?\s*|[±~]\s*)+`);
const LEAD_VAGUE = rx(String.raw`^(?:een )?(?:${alt(WORDS.vague)})\s+(?:(?:${SHOP}|${KITCHEN})${END}\.?\s*)?`);
// "1 extra banaan" is een banaan; "extra vierge olijfolie" blijft heel.
const LEAD_SIZE = rx(String.raw`^(?:(?:${alt(WORDS.size)}|extra(?!\s+(?:vierge|virgin)))\s+)+`);
const LEAD_UNIT = rx(String.raw`^(?:(${SHOP})|(${KITCHEN}))${END}\.?\s*`);
// Inhoud van een verpakking: "2 blikken à 400 g tomaten"
const LEAD_CONTENT = rx(String.raw`^(?:(?:à|a|van)\s+)?(?:ca\.?\s*)?${RANGE}\s*(?:${alt(['gram', 'gr', 'g', 'kg', 'ml', 'cl', 'dl', 'liter', 'l', 'cm'])})${END}\.?\s*`);
const SINGLE = rx(String.raw`^(?:${alt(WORDS.single)})\s`);
const JUICE = rx(WORDS.juice);
const CLAUSE = rx(String.raw`\s+(?:${WORDS.clauses.join('|')}).*$`);
const PREP_FRONT = rx(String.raw`^(?:(?:fijn |grof |vers )?(?:${alt(WORDS.prepFront)})(?: en)?\s+)+(?=\p{L})`);
const PREP_BACK = rx(String.raw`(?:\s+(?:en\s+)?(?:${alt(WORDS.prepBack)}))+$`);
const PREP_ONLY = rx(String.raw`^(?:${alt([...WORDS.prepBack, ...WORDS.prepFront, ...WORDS.size, ...WORDS.approx])})$`);
const COLOUR = alt(WORDS.colours);
const COLOUR_ONLY = rx(String.raw`^(?:${COLOUR})$`);
const MORE = rx(String.raw`^(?:${alt(WORDS.trueColours)})(?:,\s*(?:${alt(WORDS.trueColours)}))*\s+en\s+(?:${alt(WORDS.trueColours)})\s`);
const TOOL = rx(String.raw`(?:${alt(WORDS.tools)})$`);
const PERSONS = [
  rx(String.raw`(\d+)(?:\s*(?:-|–|à|tot|of)\s*\d+)?\s*${WORDS.persons}${END}`),
  rx(String.raw`${WORDS.persons}\s*:?\s*(\d+)`),
];
const PERSONS_LINE = rx(String.raw`^(?:(?:\p{L}+ ){0,2}voor\s+|aantal\s+)?(?:\d+[\s\d\-–àtof]*${WORDS.persons}|${WORDS.persons}\s*:?\s*\d+.*)[.:]?$`);
const META = rx(WORDS.meta);
const VERB = rx(String.raw`^(?:${alt(WORDS.verbs)})${END}`);
const URL_RE = /https?:\/\/[^\s<>"']+/i;
const PANTRY = new Set(WORDS.pantry.map(norm));

// ---------------------------------------------------------------------------
// Hoeveelheden
// ---------------------------------------------------------------------------
// Hoeveelheid vooraan lezen. Geeft { rest, qty, found, unit }:
//   found  er stond een hoeveelheid (ook een keukenmaat); qty is dan alleen gevuld
//          bij een winkelmaat of een los aantal.
// Bij "2-3" telt het hoogste getal, zodat je genoeg koopt.
function readAmount(s) {
  let rest = s.replace(LEAD_APPROX, '');
  const vague = rest.match(LEAD_VAGUE);
  if (vague) return { rest: rest.slice(vague[0].length), qty: '', found: true, unit: 'vaag' };
  let n = null;
  const word = rest.match(LEAD_WORD);
  if (word) {
    n = WORDS.numbers[word[1].toLowerCase()];
    rest = rest.slice(word[0].length);
    const half = n === 1 && rest.match(/^hal(?:f|ve)\s+/i); // "een halve ui"
    if (half) { n = 0.5; rest = rest.slice(half[0].length); }
  } else {
    const num = rest.match(LEAD_NUM);
    if (num) {
      n = Math.max(toNumber(num[1]), num[2] ? toNumber(num[2]) : 0);
      rest = rest.slice(num[0].length);
    }
  }
  const single = n === null && SINGLE.test(rest);
  if (n !== null) rest = rest.replace(LEAD_SIZE, '');
  const unit = rest.match(LEAD_UNIT);
  if (unit?.[2]) return { rest: rest.slice(unit[0].length).replace(/^van (?:de |het )?/i, ''), qty: '', found: true, unit: unit[2].toLowerCase() };
  if (unit?.[1] && (n !== null || single)) {
    const u = WORDS.shop[unit[1].toLowerCase()];
    rest = rest.slice(unit[0].length).replace(LEAD_CONTENT, '');
    return { rest, qty: `${showNumber(n ?? 1, WORDS.metric.includes(u))} ${u}`, found: true, unit: u };
  }
  if (n === null) return { rest, qty: '', found: false, unit: '' };
  return { rest, qty: showNumber(n, false), found: true, unit: '' };
}

// Tekst die alléén een hoeveelheid is ("500 g", "2 el", "1 grote").
const amountOnly = (s) => {
  const a = readAmount(`${s} `);
  return a.found && !a.rest.trim() ? a : null;
};

// ---------------------------------------------------------------------------
// Eén ingrediënt
// ---------------------------------------------------------------------------
// Haakjes: een los woord dat iets over het product zegt blijft ("uien (rode)",
// "(volkoren) pasta"), de rest gaat weg ("(400 g)", "(sap en rasp)", "(optioneel)").
function withoutParens(s) {
  return s.replace(/\(([^()]*)\)/g, (all, inner, at) => {
    const t = inner.trim();
    if (!/^[\p{L}-]+$/u.test(t) || PREP_ONLY.test(t)) return ' ';
    return s.slice(at + all.length).trim() ? t : all;
  }).replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}

// Alles wat geen product is van de naam af halen.
function cleanName(s) {
  let t = s.replace(/^(?:de|het|een|wat|beetje)\s+/i, '').replace(JUICE, '');
  t = t.split(/;|\s[-–]\s/)[0];
  const comma = t.search(/,\s/);
  // "rode, gele en groene paprika": de komma hoort hier bij de naam.
  if (comma > 0 && !COLOUR_ONLY.test(t.slice(0, comma).trim())) t = t.slice(0, comma);
  t = t.replace(rx(String.raw`^(${COLOUR}) (?:en\/of|of) (?:${COLOUR}) `), '$1 '); // "rode of gele paprika"
  t = t.replace(/\s+(?:en\/of|of)\s+.*$/i, '');                                    // "crème fraîche of zure room"
  t = t.replace(CLAUSE, '').replace(PREP_FRONT, '').replace(PREP_BACK, '');
  return t.replace(/[\s:;,.*]+$/, '').trim();
}

// Keukenspul in plaats van een product?
const isTool = (name) => TOOL.test(name) && !catalogMatch(name);

// Twijfelgeval van een ingrediënt maken: de receptregel letterlijk, zonder hoeveelheid.
const asDoubt = (i) => ({ ...i, name: capFirst(i.text), qty: '', doubt: true });

// Ingrediënten die nergens op lijken (niet in de Productgids en niet bij de eigen
// producten in state) ook als twijfelgeval. Apart van parseRecipe, want alleen de
// app kent de eigen producten. Keukenspullen blijven zoals ze zijn: die staan toch uit.
export function markUnknown(items, state) {
  return items.map((i) => (!i.doubt && !isTool(i.name) && matchRow(state, i.name).kind === 'none' && !findProductByWords(state, i.name) ? asDoubt(i) : i));
}

// Eén regel (zonder opsommingsteken) -> [{ text, name, qty, on }], [] als er geen
// product in staat. Meestal één; "peper en zout" en "1 ui, 2 tenen knoflook" geven er twee.
export function parseIngredient(line) {
  const text = cleanLine(line).replace(BULLET, '').trim();
  const s = withoutParens(text);
  if (!/\p{L}/u.test(s)) return [];

  // "1 ui, 2 tenen knoflook": na de komma begint een nieuw ingrediënt als daar een
  // maat staat of een bekend product. "2 cm dik" is geen ingrediënt.
  const cut = [...s.matchAll(rx(String.raw`,\s+(?=${NUM}\s*\p{L})`, 'giu'))].find((m) => {
    const a = readAmount(s.slice(m.index + m[0].length));
    return a.unit !== 'cm' && a.rest.trim() && (a.unit || catalogMatch(cleanName(a.rest)));
  });
  if (cut && readAmount(s).found) {
    return [s.slice(0, cut.index), s.slice(cut.index + cut[0].length)].flatMap(parseIngredient);
  }

  // "Het sap van 1 citroen": eerst de aanloop weg, dan staat het getal vooraan.
  let a = readAmount(s.replace(JUICE, ''));
  // Hoeveelheid achteraan: "Bloem 500 g", "Bloem: 500 gram", "Ui, 1 grote", "kipfilet (300 g)".
  if (!a.found) {
    const paren = text.match(/^(.+?)\s*\(([^()]+)\)$/);
    const tail = paren || s.match(rx(String.raw`^(\D+?)\s*[:,–-]?\s+(${NUM}.*)$`));
    const t = tail && amountOnly(tail[2]);
    if (t) a = { ...t, rest: paren ? withoutParens(tail[1]) : tail[1] };
  }

  // "peper en zout", "olijfolie, zout en peper": alleen splitsen als alles voorraad is.
  const parts = a.rest.replace(CLAUSE, '').split(/\s*,\s*|\s+en\s+|\s*&\s*/).map(cleanName).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => PANTRY.has(norm(p)))) {
    return parts.map((p) => ({ text, name: capFirst(p), qty: '', on: false }));
  }

  let name = capFirst(cleanName(a.rest));
  if (!/\p{L}{2}/u.test(name) || PREP_ONLY.test(name)) return [];
  // "1 peper" (los aantal) is de groente, geen peper uit de molen.
  if (/^pepers?$/i.test(name) && a.qty && !a.unit) name = 'Rode peper';
  const item = { text, name, qty: a.qty, on: !(PANTRY.has(norm(name)) || isTool(name)) };
  // Het juiste aantal weten we niet bij "1 rode, gele en groene paprika" en "2 tortilla's per persoon".
  return [MORE.test(a.rest) || /\sper persoon/i.test(s) ? asDoubt(item) : item];
}

// ---------------------------------------------------------------------------
// Het hele recept
// ---------------------------------------------------------------------------
// Kop van een deel herkennen: 'start', 'soft', 'end' of null, met de tekst die er op
// dezelfde regel achter staat ("Ingrediënten: 500 g bloem, 2 eieren").
function sectionOf(line) {
  const t = line.replace(/^[#*_\s]+/, '').replace(/[*_]+/g, '').trim();
  const test = (ws) => {
    const m = t.match(rx(String.raw`^(?:${alt(ws)})${END}\s*(.*)$`));
    if (!m) return null;
    const rest = m[1].trim();
    if (!rest || rest === ':') return '';
    // Alleen iets erachter na een dubbele punt, tussen haakjes of "voor 4 personen".
    if (rest.startsWith(':')) return rest.slice(1).trim();
    return /^\(.*\):?$/.test(rest) || /^voor\s+\d+[^,]*$/i.test(rest) ? '' : null;
  };
  for (const [kind, ws] of [['start', WORDS.start], ['soft', WORDS.startSoft], ['end', WORDS.end]]) {
    const rest = test(ws);
    if (rest !== null) return { kind, rest };
  }
  return null;
}

// Tussenkopje binnen de ingrediënten: "Voor de saus", "Saus:", "## Topping".
const isSubHeading = (line) => /^#/.test(line) || /:$/.test(line) || /^voor (?:de|het|een|erbij|op)\b[^\d,]{0,40}$/i.test(line);

// Lijkt deze regel een zin (bereiding, uitleg) in plaats van een ingrediënt?
function isSentence(line) {
  const t = line.replace(BULLET, '');
  const words = t.split(' ').length;
  if (VERB.test(t) && words >= 3) return true;
  if (/[!?]$/.test(t)) return true;
  if (readAmount(t).found) return words > 18;
  return words >= 9 || (/\.$/.test(t) && words >= 4);
}

// Losse regels van één deel -> ingrediënten. strict = er waren geen koppen: dan moet
// een regel zonder hoeveelheid op een bekend product lijken, en telt na de eerste stap
// van de bereiding alleen nog een regel met een hoeveelheid.
function readItems(lines, strict) {
  const items = [];
  const skipped = [];
  let steps = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (!line || isSubHeading(line) || META.test(line) || PERSONS_LINE.test(line)) continue;
    // Sommige sites zetten de hoeveelheid op een eigen regel: "500 g" / "bloem".
    const next = lines[i + 1];
    if (next && amountOnly(line.replace(BULLET, '')) && !readAmount(next).found && !isSentence(next)) {
      line = `${line} ${next}`;
      i += 1;
    }
    if (isSentence(line)) { steps = true; skipped.push(line); continue; }
    const found = parseIngredient(line);
    const loose = strict && !readAmount(line.replace(BULLET, '')).found && !found.some((f) => f.qty);
    if (!found.length || (loose && (steps || !found.every((f) => !f.on || candidates(f.name, 1).length)))) skipped.push(line);
    else items.push(...found);
  }
  return { items, skipped };
}

// Is dit HTML-code? (De export van Paprika op Windows is een webpagina.)
const HTML_RE = /<!doctype html|<\/(?:html|body|div|p|li|h[1-6])>/i;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '–', rsquo: '’', lsquo: '‘', deg: '°' };
const ACCENTS = { acute: '\u0301', grave: '\u0300', uml: '\u0308', circ: '\u0302', cedil: '\u0327', tilde: '\u0303' };

// HTML-code -> gewone tekst, elk blok op een eigen regel. De code wordt nooit getoond
// of uitgevoerd: alle tags gaan eruit. Een bronlink (itemprop="url", anders de eerste
// gewone link) komt vooraan te staan; adressen in de code zelf, zoals schema.org, niet.
export function htmlToText(html) {
  const s = html.replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const links = (s.match(/<a\b[^>]*>/gi) || [])
    .map((a) => ({ a, href: a.match(/\bhref\s*=\s*["']\s*(https?:\/\/[^"'\s]+)/i)?.[1] })).filter((l) => l.href);
  const url = (links.find((l) => /itemprop\s*=\s*["']url["']/i.test(l.a)) || links[0])?.href || '';
  const decode = (t) => t
    .replace(/&#(x?)([0-9a-f]{1,6});/gi, (all, hex, n) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&([a-z])(acute|grave|uml|circ|cedil|tilde);/gi, (all, l, acc) => (l + ACCENTS[acc.toLowerCase()]).normalize('NFC'))
    .replace(/&([a-z]+\d*);/gi, (all, n) => ENTITIES[n.toLowerCase()] ?? all);
  const text = decode(s.replace(/\s+/g, ' ')
    .replace(/<\/?(?:p|div|h[1-6]|li|ul|ol|br|tr|table|section|article|header|footer|dt|dd)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ''));
  return url ? `${decode(url)}\n${text}` : text;
}

// Naam die helemaal in hoofdletters staat gewoon schrijven.
const calm = (s) => (/\p{L}{4}/u.test(s) && s === s.toLocaleUpperCase('nl') ? s.toLocaleLowerCase('nl') : s);

const MAX_TEXT = 200000; // tekens in het hele recept (een Paprika-export is ongeveer 15.000)
const MAX_LINE = 1000;   // tekens op één regel
export function parseRecipe(text) {
  text = text || '';
  // Grenzen tegen vastlopen op rare invoer: een recept is nooit zo lang.
  text = text.slice(0, MAX_TEXT);
  const raw = (HTML_RE.test(text) ? htmlToText(text) : text).split(/\r?\n/).map((l) => cleanLine(l.slice(0, MAX_LINE)));
  const url = (raw.join('\n').match(URL_RE)?.[0] || '').replace(/[).,;]+$/, '');
  // Regels met een link tellen verder niet mee.
  const lines = raw.map((l) => (URL_RE.test(l) ? '' : l));

  let persons = null;
  for (const l of lines) {
    const m = PERSONS.map((p) => l.match(p)).find(Boolean);
    if (m) { persons = Number(m[1]) || null; break; }
  }

  // Delen zoeken. Zonder kop "Ingrediënten" telt "Benodigdheden" en dergelijke.
  const sections = lines.map(sectionOf);
  const startKind = sections.some((s) => s?.kind === 'start') ? 'start' : 'soft';
  const firstStart = sections.findIndex((s) => s?.kind === startKind);

  // Naam: de eerste gewone regel vóór de ingrediënten.
  const plain = (l, i) => l && !sections[i] && !META.test(l) && !PERSONS_LINE.test(l);
  const at = lines.findIndex(plain);
  const title = at < 0 ? '' : lines[at].replace(/^#+\s*/, '').replace(/^recept\s*:\s*/i, '').replace(/[*_]+/g, '').trim();
  let hasName = at >= 0 && (firstStart < 0 || at < firstStart) && title.length <= 100 && !BULLET.test(lines[at]);
  if (hasName && firstStart < 0) {
    // Geen koppen: de eerste regel kan ook al een ingrediënt zijn. Een naam heeft geen
    // hoeveelheid, en staat los (lege regel, personen) of is geen bekend product.
    const alone = !lines[at + 1] || !plain(lines[at + 1], at + 1);
    hasName = !parseIngredient(title).some((f) => f.qty) && !readAmount(title).found && (alone || !catalogMatch(title));
  }
  const name = hasName ? capFirst(calm(title.replace(/[:.]+$/, ''))) : '';

  // Eerst alleen de regels onder de goede kop; levert dat niets op, dan de hele tekst.
  if (firstStart >= 0) {
    const mine = [];
    let on = false;
    sections.forEach((s, i) => {
      if (s) {
        on = s.kind === startKind;
        // "Ingrediënten: 500 g bloem, 2 eieren, zout" op één regel.
        if (on && s.rest) mine.push(...s.rest.split(/,\s+/));
      } else if (on) mine.push(lines[i]);
    });
    const res = readItems(mine, false);
    if (res.items.length) return { name, url, persons, ...res };
  }
  // Zonder bruikbare kop: alles behalve de naam, tot een kop als "Bereiding".
  const body = lines.filter((_, i) => !(hasName && i === at) && !sections[i]);
  const stop = sections.findIndex((s) => s?.kind === 'end');
  const before = lines.slice(0, stop < 0 ? undefined : stop).filter((_, i) => !(hasName && i === at) && !sections[i]);
  const res = readItems(before, true);
  return { name, url, persons, ...(res.items.length ? res : readItems(body, true)) };
}

// ---------------------------------------------------------------------------
// Van gelezen recept naar bewaard recept, en van ingrediënt naar product
// ---------------------------------------------------------------------------
// Gelezen recept klaarmaken voor m.saveRecipe: onbekende regels worden twijfelgevallen.
// Spullen die standaard in huis zijn krijgen on: true; of hun vinkje uit staat, bepaalt
// isHome op het moment zelf. Zet de gebruiker "Altijd in huis" uit, dan doen ze gewoon mee.
export function toRecipe(parsed, state) {
  const items = markUnknown(parsed.items, state)
    .map((i) => (PANTRY.has(norm(i.name)) ? { ...i, on: true } : i));
  return { name: parsed.name, url: parsed.url, persons: parsed.persons, items };
}

// Waar hoort dit ingrediënt bij? Geeft { product } (heb je al), { item } (artikel uit de
// Productgids), { like } (eigen naam, lijkt op dat artikel; like kan null zijn). Maakt niets aan.
function lookup(state, i) {
  const linked = i.productId && state.products[i.productId];
  if (linked && !linked.deleted) return { product: linked };
  const c = candidates(i.name);
  // Lijkt op: alleen als het om het product zelf gaat, niet bij een tikfout of gelijkspel
  // tussen verschillende soorten.
  const d = doubtOf(c, c.map((x) => x.item));
  const like = d && (d.kind === 'likely' || d.kind === 'part' || (d.kind === 'tie' && c[0].item.cat === c[1].item.cat)) ? c[0].item : null;
  if (i.doubt) { const product = findLoose(state, i.name); return product ? { product } : { like }; }
  const m = matchRow(state, i.name);
  if (m.product) return { product: m.product };
  const item = m.item || (m.strong && m.full ? m.options[0] : null); // "Ui" is Uien
  const product = item && (findGidsProduct(state, item.name) || findProductByName(state, item.name));
  if (product) return { product };
  // Dezelfde woorden als een eigen product: "kruimige aardappelen" is je "Aardappels kruimig".
  const own = findProductByWords(state, i.name);
  if (own) return { product: own };
  return item ? { item } : { like };
}

// ---------- Is dit hetzelfde product? (v1.24.0) ----------
// De naam waaronder we een ingrediënt onthouden (product.aka): die uit de Productgids als het
// daarin staat, anders zoals gelezen. null als er al een product bij hoort of bij twijfel.
export function freeName(state, item) {
  if (item.doubt) return null;
  const found = lookup(state, item);
  return found.product ? null : found.item?.name || item.name;
}
// Heb je dit ingrediënt misschien al onder een eigen naam? { name, options } of null.
//   name     zie freeName ("IJsbergsla")
//   options  hooguit 3 eigen producten: eerst met dezelfde woorden op de verpakking na
//            ("IJsbergsla krop"), dan die op dit gidsartikel lijken; vaakst gekocht eerst
// Padvinker koppelt dit nooit zelf: "Slamix Italiaans" lijkt op Slamix, maar is iets anders.
export function akaQuestion(state, item) {
  const name = freeName(state, item);
  if (!name) return null;
  const gids = catalogMatch(name), key = looseKey(name);
  const options = allProducts(state).filter((p) => !p.gid && !isRefused(p, name))
    .map((p) => ({ p, same: !!key && looseKey(p.name) === key }))
    .filter((x) => x.same || (gids && x.p.like && compact(x.p.like) === compact(gids.name)))
    .sort((a, b) => b.same - a.same || (b.p.useCount || 0) - (a.p.useCount || 0)).slice(0, 3).map((x) => x.p);
  return options.length ? { name, options } : null;
}

// Altijd in huis? De keuze van de gebruiker (product.home) gaat voor; anders de standaard.
export function isHome(product, name) {
  return product?.home ?? PANTRY.has(norm(product?.name || name));
}

// De ingrediënten van een recept met hun vinkje van nu: [{ item, index, product, home, on, key }].
// key is gelijk voor regels van hetzelfde product (voor groupRows), null bij een twijfelgeval.
// product is null als je het nog niet hebt; er wordt niets aangemaakt.
export function recipeRows(state, recipe) {
  return recipe.items.map((item, index) => {
    const found = lookup(state, item), product = found.product || null;
    const key = item.doubt ? null : product ? `p:${product.id}` : found.item ? `g:${found.item.name}` : `n:${compact(item.name)}`;
    const home = !item.doubt && isHome(product, item.name);
    return { item, index, product, home, on: !home && item.on, key };
  });
}

// Regels van hetzelfde product bij elkaar: "3 rijpe bananen" en "1 extra banaan" worden op het
// scherm één regel Bananen 4. Geeft een lijst van groepen (meestal één regel per groep):
//   { rows, qty }   rows = de regels (volgorde van het recept), qty = samen
// Los blijven: twijfelgevallen, regels die de gebruiker los maakte (item.apart), en regels
// met een ander vinkje (ticked geeft per regel aan of hij aan staat).
export function groupRows(rows, ticked = (r) => r.on) {
  const groups = new Map();
  for (const r of rows) {
    const k = r.key && !r.item.apart ? `${r.key}|${!!ticked(r)}` : `${r.index}|los`;
    if (groups.has(k)) groups.get(k).rows.push(r);
    else groups.set(k, { rows: [r] });
  }
  return [...groups.values()].map((g) => ({ ...g, qty: sumQty(g.rows.map((r) => r.item.qty)) }));
}

// Aantal ingrediënten op een tegel: hetzelfde product telt één keer, ook bij enkelvoud en
// meervoud (wordKey: banaan = bananen). Zonder opzoeken in de Productgids: dat duurt te lang om
// voor elke tegel te doen. Het receptvenster telt de regels die het toch al heeft opgezocht.
export function countIngredients(state, recipe) {
  return new Set(recipe.items.map((i, k) => (i.doubt ? k : wordKey(state.products[i.productId]?.name || i.name)))).size;
}

// Vinkje onthouden voor de volgende keer. Bij "in huis" niet: aantikken betekent daar
// "op", en dat geldt alleen voor deze keer. Geeft true als er iets is onthouden.
export function rememberTick(state, recipeId, index, on, t = Date.now()) {
  const recipe = state.recipes[recipeId];
  const row = recipe && recipeRows(state, recipe)[index];
  if (!row || row.home || row.item.on === on) return false;
  updateRecipeItem(state, recipeId, index, { on }, t);
  return true;
}

// Het product bij een ingrediënt, en maak het als het er nog niet is. De koppeling wordt in
// het recept bewaard. Is het product intussen verwijderd, dan wordt het opnieuw gezocht.
export function productFor(state, recipeId, index, t = Date.now()) {
  const i = state.recipes[recipeId]?.items[index];
  if (!i) return null;
  const { product, item, like } = lookup(state, i);
  const cat = like?.cat || autoCat(i.name);
  const p = product || (item ? addGidsProduct(state, item, t)
    : (i.doubt ? addLoose : addProduct)(state, { name: i.name, cat, like: like?.name || '' }, t));
  if (i.productId !== p.id) updateRecipeItem(state, recipeId, index, { productId: p.id }, t);
  return p;
}

// Is geplakte tekst een recept? Ja als er een kop "Ingrediënten" in staat. Voor het zoekveld:
// dan opent het receptvenster in plaats van Lijst plakken.
export function looksLikeRecipe(text) {
  const t = (text || '').slice(0, MAX_TEXT);
  return (HTML_RE.test(t) ? htmlToText(t) : t).split(/\r?\n/).some((l) => sectionOf(cleanLine(l.slice(0, MAX_LINE)))?.kind === 'start');
}
