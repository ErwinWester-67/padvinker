// Padvinker - labels voor categorie en plek. Overal dezelfde, zodat de gebruiker
// ze altijd herkent:
// - categorie = label-chip (afgerond, label-icoon, accentkleur): "[🏷 Bier en wijn]";
// - plek      = gewone tekst met een pin: "📍 Bij het bier (via categorie)".
// De iconen zijn CSS-masks (styles.css: .cat-chip::before, .spot-text::before),
// zodat ze de tekstkleur volgen, ook in donkere modus.
// Vanaf release 4 opent een tik op de chip het categorie-sheet; tot dan is het
// alleen een label (geen knop, dus ook niet zo vormgegeven).
import { OTHER, category } from './categories.js';
import { placeText } from './model.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

// Categorie-chip. 'anders' krijgt een gestippelde rand: "Nog niet ingedeeld"
// valt zo op als iets om nog te doen, zonder te schreeuwen.
export function catChip(cat) {
  const c = category(cat);
  const chip = el('span', c.id === OTHER ? 'cat-chip other' : 'cat-chip', '');
  chip.title = c.name;
  chip.append(el('span', 'cat-name', c.name)); // eigen span: nodig voor afkappen met …
  return chip;
}

// Plek van een product in een winkel, uit routeInfo (via placeText).
// Zonder winkel: niets.
export function spotText(state, storeId, productId) {
  if (!storeId) return null;
  const { text, known } = placeText(state, storeId, productId);
  return el('span', known ? 'spot-text' : 'spot-text unknown', text);
}

// Regel onder de productnaam: chip, plek en eventueel extra tekst ("in je mandje").
export function labelLine(...parts) {
  const line = el('span', 'labels', '');
  for (const p of parts) if (p) line.append(typeof p === 'string' ? el('span', 'label-extra', p) : p);
  return line;
}
