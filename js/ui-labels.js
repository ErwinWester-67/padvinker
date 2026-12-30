// Padvinker - labels voor categorie en plek. Overal dezelfde, zodat de gebruiker
// ze altijd herkent:
// - categorie = label-chip (afgerond, label-icoon, accentkleur): "[🏷 Bier en wijn]";
// - plek      = gewone tekst met een pin: "📍 Bij het bier (zoals Pils)".
// De iconen zijn CSS-masks (styles.css: .cat-chip::before, .spot-text::before),
// zodat ze de tekstkleur volgen, ook in donkere modus.
// Met onPick is de chip een knop (tik = categorie-sheet openen, zie ui-category.js);
// zonder is hij alleen een label, bijv. in een treffer die zelf al een knop is.
//
// VASTE REGEL voor alle teksten in de app (1.17.0, Erwin): de app heet "Padvinker" of
// "de Productgids" en de gebruiker is "jij". "Ik" en "mijn" alleen op knoppen en keuzes
// waarmee de gebruiker zelf iets zegt ("Ik ben uitgenodigd", "Ja, ik plak mijn lijst").
// Anders is niet duidelijk wie "ik" is.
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
// onPick: als gegeven, wordt het een knop; de tik gaat niet door naar de rij.
export function catChip(cat, onPick = null) {
  const c = category(cat);
  const cls = c.id === OTHER ? 'cat-chip other' : 'cat-chip';
  const chip = el(onPick ? 'button' : 'span', onPick ? `${cls} tap` : cls, '');
  chip.title = onPick ? `Categorie: ${c.name} (tik om te wijzigen)` : c.name;
  if (onPick) {
    chip.type = 'button';
    chip.addEventListener('click', (e) => { e.stopPropagation(); onPick(); });
  }
  chip.append(el('span', 'cat-name', c.name)); // eigen span: nodig voor afkappen met …
  return chip;
}

// Plek van een product in een winkel, uit routeInfo (via placeText).
// Zonder winkel: niets. data-label = wie dat zegt ("Padvinker denkt:"), voor Wijzigen.
export function spotText(state, storeId, productId) {
  if (!storeId) return null;
  const { text, known, label } = placeText(state, storeId, productId);
  const e = el('span', known ? 'spot-text' : 'spot-text unknown', text);
  if (label) e.dataset.label = label;
  return e;
}

// Regel onder de productnaam: chip, plek en eventueel extra tekst ("in je mandje").
export function labelLine(...parts) {
  const line = el('span', 'labels', '');
  for (const p of parts) if (p) line.append(typeof p === 'string' ? el('span', 'label-extra', p) : p);
  return line;
}
