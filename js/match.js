// Padvinker - een naam koppelen aan de Productgids (de catalogus in catalog.js).
// Gebruikt bij het plakken van een lijst (import) en bij het toevoegen van een
// eigen product ("Waar lijkt het op?"). Pure functies, te testen met node --test.
//
// Waarom: een product uit de Productgids heeft al de goede soort (categorie).
// Die helpt Padvinker bij bepalen waar het in de winkel ligt. Staat een naam er
// niet precies in, dan stellen we de producten voor die erop lijken; de gebruiker
// kiest, en de soort komt van dat product (product.like, zie model.js).
import { findProductByName, nameWords, wordVariants, stem, rankMatches, spellingMatches, fold } from './model.js';
import { CATALOG, catalogMatch, catalogItem } from './catalog.js';

// Stam-sleutel van een groep woorden: meervoud, verkleinwoord en de -e van een
// bijvoeglijk naamwoord tellen niet ("halfvolle" = "halfvol"), en de volgorde
// ook niet: "Melk halfvol" en "Halfvolle melk" geven dezelfde sleutel.
const wordKey = (w) => stem(w.length > 4 ? w.replace(/e$/, '') : w);
const keyOf = (ws) => ws.map(wordKey).sort().join(' ');

// Woorden die "vegetarisch" betekenen (zie candidates en vegaExtra).
const VEGA = new Set(['vega', 'vegan', 'veggie', 'vegetarisch', 'vegetarische']);

// Vega-naam zonder vega-voorstel ("IJs vegan" → IJs, "Vega snacks" → niets):
// dan komt Vleesvervanger (soort Vegetarisch) er achteraan bij, als extra keuze.
// Geeft de voorstellen terug, eventueel met Vleesvervanger erbij.
export function vegaExtra(name, options) {
  if (!nameWords(name.replace(/[()]/g, ' ')).some((w) => VEGA.has(w))) return options;
  if (options.some((o) => o.cat === 'vega')) return options;
  const vv = catalogItem('vleesvervanger');
  return vv ? [...options, vv] : options;
}

// Eén keer opbouwen: stam-sleutel → artikel (namen en aliassen; de eerste wint),
// plus losse woorden van 4+ letters voor samenstellingen ("rundrookvlees").
let index = null;
function buildIndex() {
  const byKey = new Map();
  for (const c of CATALOG) {
    for (const n of [c.name, ...c.aliases]) {
      const k = keyOf(nameWords(n));
      if (k && !byKey.has(k)) byKey.set(k, c);
    }
  }
  const singles = [...byKey].filter(([k]) => !k.includes(' ') && k.length >= 4);
  return { byKey, singles };
}

// Producten uit de Productgids die op een naam lijken, beste eerst.
// Punten (per artikel telt de hoogste):
//   100 + 10·n − 10·i  een groep van n woorden (1–3) vanaf woord i staat erin:
//        "Melk bio halfvol" → Melk (110); langer en eerder wint.
//    70 + lengte − 10·i  een woord eindigt op een artikel ("rundrookvlees" → Rookvlees)
//    60 − k   gewoon zoeken in namen en aliassen (rankMatches), k = plaats in de uitslag
//    40       tikfout (één letter verschil), alleen als er verder niets is
// full = het artikel dekt de hele naam (alle woorden, of meervoud/tikfout van
// dezelfde woorden): "Tomaat" → Tomaten wel, "Kipfilet blokjes" → Kipfilet niet.
// Een samenstelling ("Smeerboter" → Boter) is nooit full.
// Geeft [{ item, score, full }], hooguit max.
// De uitkomst hangt alleen af van de naam en de Productgids, dus we onthouden hem: bij recepten
// komen dezelfde namen bij elke keer tekenen terug. Hooguit 2000 namen, daarna opnieuw beginnen.
const known = new Map();
export function candidates(name, max = 3) {
  const k = `${max}|${name}`;
  if (!known.has(k)) {
    if (known.size >= 2000) known.clear();
    known.set(k, findCandidates(name, max));
  }
  return [...known.get(k)];
}
function findCandidates(name, max) {
  // Tekst tussen haakjes telt hier mee ("Uien (rode)" → Rode uien). nameWords
  // laat die normaal weg (opmerkingen), maar bij het opzoeken is het vaak de soort.
  const words = nameWords(name.replace(/[()]/g, ' '));
  const score = new Map();
  const full = new Set();
  const add = (item, s, isFull = false) => {
    if (!item) return;
    if (s > (score.get(item) || 0)) score.set(item, s);
    if (isFull) full.add(item);
  };
  const sameCount = (item) => nameWords(item.name).length === words.length;
  index ||= buildIndex();
  const { byKey, singles } = index;
  // Vega, vegan en veggie zoeken ook als "vegetarisch(e)": "Vega spekjes" →
  // Vegetarische spekjes. Het woord zelf blijft ook staan (Vegaburger blijft werken).
  const vs = words.map((w) => (VEGA.has(w) ? [...wordVariants(w), 'vegetarisch', 'vegetarische'] : wordVariants(w)));
  // Alle combinaties van "woord zelf" en "grondwoord" binnen een groep.
  const combos = (i, n) => {
    let acc = [[]];
    for (let j = i; j < i + n; j++) acc = acc.flatMap((a) => vs[j].map((v) => [...a, v]));
    return acc;
  };
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      for (const ws of combos(i, n)) {
        // Los of aan elkaar: "paprika poeder" = Paprikapoeder.
        add(byKey.get(keyOf(ws)) || (n > 1 ? byKey.get(stem(ws.join(''))) : null), 100 + 10 * n - 10 * i, n === words.length);
      }
    }
  }
  vs.forEach((forms, i) => {
    for (const w of forms) {
      const sw = stem(w);
      let best = null;
      for (const [k, c] of singles) if (sw !== k && sw.endsWith(k) && (!best || k.length > best[0].length)) best = [k, c];
      if (best) add(best[1], 70 + best[0].length - 10 * i);
    }
  });
  rankMatches(CATALOG, name, (c) => c.name, (c) => c.aliases).slice(0, max).forEach((c, k) => add(c, 60 - k, sameCount(c)));
  if (!score.size) spellingMatches(CATALOG, name).slice(0, max).forEach((c) => add(c, 40, sameCount(c)));
  // "Bloemkool Maggi oven mix": een zakje maaltijdmix, geen bloemkool. Staat er
  // "mix" in de naam, dan gaat een gevonden "mix voor …" (Kruiden) voor.
  if (words.some((w) => w === 'mix' || w === 'mixen')) {
    const top = Math.max(0, ...score.values());
    for (const item of score.keys()) if (item.cat === 'kruiden' && /\bmix\b/.test(fold(item.name))) score.set(item, top + 5);
  }
  return [...score].map(([item, s]) => ({ item, score: s, full: full.has(item) }))
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'nl'))
    .slice(0, max);
}

// Eén geplakte of getypte naam beoordelen:
//   { kind: 'found', had: true, product }   staat al bij jouw producten
//   { kind: 'found', had: false, item }     staat op de Productgids (naam of alias)
//   { kind: 'choose', options, strong, full }  lijkt op 1–3 producten uit de lijst;
//                                           strong = de eerste is duidelijk de beste
//                                           (begint met dat woord, geen gelijkspel);
//                                           full = de eerste dekt de hele naam: dan
//                                           ligt "naam uit de lijst gebruiken" voor de
//                                           hand, anders "mijn naam houden" (details
//                                           zoals "blokjes" of een merk blijven staan)
//   { kind: 'none', options: [] }           niets gevonden
export function matchRow(state, name) {
  const product = findProductByName(state, name);
  if (product) return { kind: 'found', had: true, product };
  const item = catalogMatch(name);
  if (item) return { kind: 'found', had: false, item };
  const c = candidates(name);
  // Vleesvervanger als extra keuze telt niet mee voor strong/full (staat nooit al aan).
  const options = vegaExtra(name, c.map((x) => x.item));
  if (!options.length) return { kind: 'none', options: [] };
  const doubt = doubtOf(c, options);
  if (!c.length) return { kind: 'choose', options, strong: false, full: false, doubt };
  const strong = (c[0].score >= 110 || c[0].full) && (c.length === 1 || c[0].score > c[1].score);
  return { kind: 'choose', options, strong, full: c[0].full, doubt };
}

// Waarom staat er geen voorstel al aan? Voor de grijze regel "Niets gekozen"
// in het import-venster. c = candidates() (met score), options = de knopjes.
//   { kind: 'vega' }          alleen Vleesvervanger (extra keuze), niets precies
//   { kind: 'typo', a }       alleen gevonden met een tikfout (score 40)
//   { kind: 'tie', a, b }     de eerste twee scoren gelijk
//   { kind: 'part', a }       de beste dekt maar een deel van de naam
//   { kind: 'likely', a }     de beste is duidelijk (zou al aan staan), maar is uitgezet
export function doubtOf(c, options) {
  if (!c.length) return options.length ? { kind: 'vega' } : null;
  const a = c[0].item.name;
  if (c[0].score <= 40) return { kind: 'typo', a };
  if (c[1] && c[1].score === c[0].score) return { kind: 'tie', a, b: c[1].item.name };
  if (c[0].score < 110 && !c[0].full) return { kind: 'part', a };
  return { kind: 'likely', a };
}

// Zoeken in de Productgids (zoekveld bij "Waar lijkt het op?"):
// gewoon zoeken, en als dat niets geeft de voorstellen van candidates().
// Binnen de treffers eerst namen waarvan een woord met de zoekterm begint, dan
// samenstellingen die erop eindigen ("olie" → Olijfolie), dan de rest.
// context (optioneel): de naam van het product waarvoor je zoekt ("Macaroni
// Stroganoffsaus"). Treffers met een woord dat ook in die naam staat, komen
// vooraan: zoek je daar "mix", dan eerst Mix voor macaroni en Mix voor stroganoff.
// Een woord telt ook als deel van een samenstelling (stroganoff in stroganoffsaus).
export function searchKnown(query, max = 8, context = '') {
  const q = fold(query);
  const ctx = context ? nameWords(context).filter((w) => w.length >= 4) : [];
  const fits = (c) => ctx.length > 0 && nameWords(c.name)
    .some((w) => w.length >= 4 && !w.startsWith(q) && ctx.some((cw) => cw.includes(w) || w.includes(cw)));
  const rank = (c) => {
    const ws = fold(c.name).split(' ');
    return ws.some((w) => w.startsWith(q)) ? 0 : ws.some((w) => w.endsWith(q)) ? 1 : 2;
  };
  const hits = rankMatches(CATALOG, query, (c) => c.name, (c) => c.aliases)
    .map((c, i) => [fits(c) ? 0 : 1, rank(c), i, c])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map((x) => x[3]);
  if (hits.length) return hits.slice(0, max);
  return candidates(query, max).map((x) => x.item);
}
