// Padvinker - suggesties op basis van wat je kortgeleden kocht (v1.23.0).
// Pure functies zonder DOM of opslag, zodat ze los te testen zijn.
//
// Drie dingen gebruiken dit:
//   stockInfo    bij een recept: "2 dagen geleden gekocht, nog in huis?"
//   suggestion   de strook op Lijst maken: "Spinazie nog in huis? Stamppot, nog 3 nodig"
//   suggestions  het blokje bij Recepten: "Met wat je kortgeleden kocht"
//
// De drempel (aantal dagen) zegt hoelang na de laatste aankoop Padvinker er nog iets over
// voorstelt. Het is GEEN houdbaarheid: Padvinker weet niet hoe lang iets goed blijft. Dingen
// die snel bederven krijgen wel een lage drempel, zodat ze eerder aan de beurt komen.
//
// Velden op een product (zie ook de woordenlijst in model.js):
//   bought   aankoopdagen; de laatste telt
//   tipDays  drempel die de gebruiker zelf koos (0 = nooit iets voorstellen)
//   out      true = "Op": niets meer voorstellen tot de volgende aankoop
//   noTip    true = voorstel in de strook weggetikt, tot het product weer op de lijst komt
import { allRecipes, dayOf, findProductByName, fold, listItems, recipeOnList, wordKey } from './model.js';
import { category } from './categories.js';
import { isHome, recipeRows } from './recipe.js';

export const ASK_DAYS = 28; // houdbare dingen: zo lang vragen we bij een recept nog "nog in huis?"
export const TIP_LEFT = 2;  // strook: vanaf zoveel dagen vóór de drempel

// Drempel per categorie. Staat een categorie hier niet, dan hangt het van de groep af.
const CAT_DAYS = {
  vis: 2, vlees: 2, brood: 3, maaltijden: 4, vega: 4, vleeswaren: 5,
  'groente-fruit': 7, zuivel: 7, kaas: 14, eieren: 14,
};
// Groente en fruit loopt erg uiteen. Kort: blad, paddenstoelen, zacht fruit, kruiden, gesneden.
// Lang: knollen, uien en harde kool. De rest houdt 7 dagen. Kort gaat voor lang: wortelsalade.
const SHORT = /sla\b|slamix|lollo rosso|little gem|spinazie|andijvie|rucola|postelein|raapstelen|waterkers|tuinkers|alfalfa|microgroente|taug|champignon|paddenstoel|zwam|shiitake|portobello|aardbei|framb|\bbramen|\bbraam|\bbes(sen)?\b|kruisbes|kruiden|peterselie|basilicum|koriander|bieslook|\bdille|\bmunt\b|salade|rauwkost|coleslaw|gesneden|stukjes|fruitbakje/;
const LONG = /aardappel|krieltje|roseval|bildstar|\bui(en|tjes)?\b|sjalot|knoflook|wortel|winterpeen|pompoen|butternut|\bbiet|pastinaak|knolselderij|(rode|witte|groene|savooie) ?kool/;
const COOKED = /gekookt|partjes|schijfjes|teentjes/; // bewerkte knollen: gewoon 7 dagen

// Drempel van een product: { days, tip }, of null als Padvinker er niets over zegt (non-food).
//   days  tot en met zoveel dagen na de laatste aankoop
//   tip   mag het ook in de strook? Niet bij houdbare dingen, tenzij de gebruiker zelf
//         een aantal dagen koos.
// own = false geeft de schatting van Padvinker, voor de grijze tekst in Wijzigen.
export function tipLimit(product, own = true) {
  if (own && Number.isInteger(product.tipDays) && product.tipDays >= 0) {
    return product.tipDays ? { days: product.tipDays, tip: true } : null;
  }
  const cat = category(product.cat);
  if (cat.id === 'groente-fruit') {
    const name = fold(product.name);
    if (SHORT.test(name)) return { days: 3, tip: true };
    if (LONG.test(name) && !COOKED.test(name)) return { days: 21, tip: true };
  }
  if (CAT_DAYS[cat.id]) return { days: CAT_DAYS[cat.id], tip: true };
  return cat.group === 'non-food' ? null : { days: ASK_DAYS, tip: false };
}

// Aantal kalenderdagen tussen twee dagen ('JJJJ-MM-DD'). Via UTC, zodat een dag van 23 of
// 25 uur (zomertijd) niets uitmaakt.
function daysBetween(from, to) {
  const utc = (d) => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n); };
  return Math.round((utc(to) - utc(from)) / 864e5);
}

// Is dit product waarschijnlijk nog in huis? { days, left, tip } of null (niets zeggen).
//   days  dagen sinds de laatste aankoop (0 = vandaag)
//   left  dagen tot de drempel (0 = vandaag voor het laatst)
export function stockInfo(product, t = Date.now()) {
  const last = product?.bought?.at(-1);
  if (!last || product.deleted || product.loose || product.out) return null;
  const limit = tipLimit(product);
  if (!limit) return null;
  // Een dag in de toekomst (klok van een ander toestel) telt als vandaag.
  const days = Math.max(0, daysBetween(last, dayOf(t)));
  return days > limit.days ? null : { days, left: limit.days - days, tip: limit.tip };
}

// Recepten die nog niet op de lijst staan, met de producten erin die je misschien nog hebt.
// wants(product, info) bepaalt welke producten meetellen (info = stockInfo). Niet mee doen:
// houdbare dingen (info.tip), altijd in huis, al op de lijst, en een vinkje dat bij dat recept
// uit staat. Geeft { onList, found: [{ recipe, hits: [{ product, left }], rough(ids) }] }.
// Gaat bij elke keer tekenen mee. Daarom hier alleen een snelle vergelijking (koppeling of
// dezelfde woorden als de naam, gidsnaam of een andere naam); het trage opzoeken (needOf) alleen voor wat echt op het scherm komt.
function matches(state, t, wants) {
  const onList = new Map(); // productId -> ligt alles ervan al in het mandje?
  for (const i of listItems(state)) onList.set(i.productId, !!i.checked && onList.get(i.productId) !== false);
  const soon = new Map(), byWords = new Map(), found = [];
  for (const product of Object.values(state.products)) {
    if (onList.has(product.id)) continue;
    const info = stockInfo(product, t);
    if (!info?.tip || isHome(product) || !wants(product, info)) continue;
    soon.set(product.id, { product, left: info.left });
    byWords.set(wordKey(product.name), product.id);
  }
  // Ook op gidsnaam en andere namen (aka), zolang die naam niet van een ander product is.
  for (const { product } of soon.values()) {
    for (const name of [product.gid, ...(product.aka || [])].filter(Boolean)) {
      const k = wordKey(name);
      if (!byWords.has(k) && (findProductByName(state, name) || product).id === product.id) byWords.set(k, product.id);
    }
  }
  for (const recipe of soon.size ? allRecipes(state) : []) {
    const ids = recipe.items.map((i) => {
      if (i.doubt) return null;
      const linked = state.products[i.productId];
      return linked && !linked.deleted ? linked.id : byWords.get(wordKey(i.name)) || null;
    });
    const hits = new Set(ids.filter((id, k) => recipe.items[k].on && soon.has(id)));
    if (!hits.size || recipeOnList(state, recipe.id)) continue;
    // Ongeveer hoeveel je nog nodig hebt als je de producten in have al hebt; alleen voor de volgorde.
    const rough = (have) => new Set(recipe.items.map((i, k) => (i.on && !have.includes(ids[k]) ? ids[k] || `${i.name}|${i.doubt ? k : ''}` : null)).filter(Boolean)).size;
    found.push({ recipe, hits: [...hits].map((id) => soon.get(id)), rough });
  }
  return { onList, found };
}
// Precies hoeveel producten je nog nodig hebt: hetzelfde aantal als op de knop "Op mijn lijst (n)"
// als je de producten in have (ids) op "Nog in huis" zet.
function needOf(state, recipe, have, onList) {
  return new Set(recipeRows(state, recipe)
    .filter((r) => r.on && !have.includes(r.product?.id) && !onList.get(r.product?.id))
    .map((r) => r.key || r.index)).size;
}
const byName = (a, b) => a.name.localeCompare(b.name, 'nl');

// Het voorstel voor de strook: { product, recipe, need, left }, of null.
//   product  kortgeleden gekocht (niet vandaag: dan weet je het zelf nog), bijna bij de drempel
//            en niet weggetikt met ✕ (noTip)
//   need     zie needOf
// Volgorde: het dichtst bij de drempel, dan het minst nodig, dan op naam.
export function suggestion(state, t = Date.now()) {
  const { onList, found } = matches(state, t, (p, info) => !p.noTip && info.days > 0 && info.left <= TIP_LEFT);
  const best = found.flatMap(({ recipe, hits, rough }) => hits.map((x) => ({ ...x, recipe, rough: rough([x.product.id]) })))
    .sort((a, b) => a.left - b.left || a.rough - b.rough || byName(a.recipe, b.recipe) || byName(a.product, b.product))[0];
  if (!best) return null;
  const { product, recipe, left } = best;
  return { product, recipe, need: needOf(state, recipe, [product.id], onList), left };
}

// Alle suggesties, voor het blokje bij Recepten: [{ recipe, products, need, left }], hooguit max.
// Hier vraagt de gebruiker er zelf om. Daarom ook wat vandaag gekocht is, wat nog lang niet bij
// de drempel is, en wat in de strook is weggetikt.
//   products  wat je misschien nog hebt, het dichtst bij de drempel eerst
//   need      zie needOf, met al deze producten in huis
export function suggestions(state, t = Date.now(), max = 6) {
  const { onList, found } = matches(state, t, () => true);
  return found.map(({ recipe, hits, rough }) => {
    const sorted = [...hits].sort((a, b) => a.left - b.left || byName(a.product, b.product));
    const products = sorted.map((x) => x.product);
    return { recipe, products, left: sorted[0].left, need: rough(products.map((p) => p.id)) };
  }).sort((a, b) => a.left - b.left || a.need - b.need || byName(a.recipe, b.recipe)).slice(0, max)
    .map((x) => ({ ...x, need: needOf(state, x.recipe, x.products.map((p) => p.id), onList) }));
}
