// Padvinker - venster "Waar lijkt het op?": een product uit de ken-ik-al-lijst
// kiezen waar een eigen product op lijkt. De categorie komt dan van dat product.
// Gebruikt bij het toevoegen van een naam die niet op de ken-ik-al-lijst staat,
// en in Wijzigen (Lijkt op: … wijzigen).
//
// Waarom: een categorie zelf kiezen is lastig, want die heb je niet allemaal in
// je hoofd. "Lijkt op Olijfolie" kan iedereen. De categorie helpt Padvinker bij
// bepalen waar het product in de winkel ligt.
//
// Opbouw (bottom sheet, net als het categorie-sheet in ui-category.js):
// - uitleg in één zin;
// - hooguit 3 voorstellen (candidates uit match.js) als knopjes;
// - een zoekveld in de ken-ik-al-lijst (searchKnown), met treffers als knopjes;
// - als tweede keus "Zelf een categorie kiezen" (pickCategory);
// - klein onderaan "Sla over".
//
// Gebruik: const r = await pickLike({ name: 'Page toiletpapier' });
//   r = { item }   een product uit de ken-ik-al-lijst
//   r = { cat }    zelf een categorie gekozen
//   r = null       overgeslagen, of ernaast getikt
import { candidates, searchKnown, vegaExtra } from './match.js';
import { pickCategory } from './ui-category.js';
import { categoryByText } from './categories.js';

let sheet = null;

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...children.flat().filter((c) => c != null));
  return e;
}

const chip = (item, on = false) => el('button', {
  type: 'button', class: on ? 'chip on' : 'chip', onclick: () => finish({ item }),
}, item.name);

function build() {
  const title = el('h2', { class: 'sheet-title' });
  const intro = el('p', { class: 'hint' });
  const ideas = el('div', { class: 'chips like-ideas' });
  const input = el('input', {
    type: 'search', class: 'cat-q', placeholder: 'Zoek, bijv. olie of koekjes', autocomplete: 'off',
    enterkeyhint: 'search', 'aria-label': 'Zoeken in de ken-ik-al-lijst',
  });
  const hits = el('div', { class: 'chips like-hits' });
  const catHit = el('div', {}); // "Of kies de categorie …" (renderHits)
  const own = el('button', { type: 'button', class: 'link-btn', onclick: chooseCategory }, 'Zelf een categorie kiezen…');
  const skip = el('button', { type: 'button', class: 'link-btn like-skip', onclick: () => finish(null) }, 'Sla over, leer het in de winkel');
  const dlg = el('dialog', { class: 'sheet like-sheet', 'aria-label': 'Waar lijkt het op?' },
    el('div', { class: 'sheet-body' }, title, intro, ideas, input, hits, catHit, el('div', { class: 'like-more' }, own, skip)));
  document.body.append(dlg);
  sheet = { dlg, title, intro, ideas, input, hits, catHit, resolve: null, name: '', current: '' };
  dlg.addEventListener('click', (e) => { if (e.target === dlg) finish(null); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); }); // Esc
  input.addEventListener('input', renderHits);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    hits.querySelector('.chip')?.click();
  });
}

function finish(result) {
  const { dlg, resolve } = sheet;
  sheet.resolve = null;
  if (dlg.open) dlg.close();
  resolve?.(result);
}

// Zelf een categorie: het categorie-sheet erboven; daarna dit venster dicht.
async function chooseCategory() {
  const { dlg, name, currentCat } = sheet;
  dlg.close();
  const cat = await pickCategory({ name, current: currentCat });
  const resolve = sheet.resolve;
  sheet.resolve = null;
  resolve?.(cat ? { cat } : null);
}

// Treffers bij het zoeken. Is de zoekterm een categorie of een zoekwoord ervan
// ("vegetarisch", "zuivel"), dan staat eronder ook "Of kies de categorie …".
function renderHits() {
  const q = sheet.input.value.trim();
  // Wat bij de productnaam past eerst (searchKnown met context); eerst 8
  // knopjes, "Meer (n)…" toont de rest.
  const found = q ? searchKnown(q, Infinity, sheet.name) : [];
  const cat = q ? categoryByText(q) : null;
  const SHOW = 8;
  const more = found.length > SHOW ? el('button', {
    type: 'button', class: 'chip ghost',
    onclick: (e) => { e.currentTarget.replaceWith(...found.slice(SHOW).map((c) => chip(c, c.name === sheet.current))); },
  }, `Meer (${found.length - SHOW})…`) : null;
  sheet.hits.replaceChildren(...(q && !found.length && !cat
    ? [el('span', { class: 'hint' }, 'Niets gevonden. Probeer een algemener woord, zoals maaltijd, snack of brood.')]
    : [...found.slice(0, SHOW).map((c) => chip(c, c.name === sheet.current)), more].filter(Boolean)));
  sheet.catHit.replaceChildren(...(cat ? [el('button', { type: 'button', class: 'link-btn', onclick: () => finish({ cat: cat.id }) },
    'Of kies de categorie ', el('b', {}, cat.name))] : []));
}

// current = huidige like (naam), currentCat = huidige categorie-id (voor het categorie-sheet).
export function pickLike({ name = '', current = '', currentCat = '' } = {}) {
  if (!sheet) build();
  if (sheet.resolve) finish(null);
  Object.assign(sheet, { name, current, currentCat });
  sheet.title.textContent = name ? `Waar lijkt ${name} op?` : 'Waar lijkt het op?';
  sheet.intro.textContent = 'Kies een product uit mijn ken-ik-al-lijst. Dat helpt mij bij bepalen waar het in de winkel ligt.';
  const ideas = name ? vegaExtra(name, candidates(name).map((c) => c.item)) : [];
  sheet.ideas.replaceChildren(...ideas.map((c) => chip(c, c.name === current)));
  sheet.ideas.hidden = !ideas.length;
  sheet.input.value = '';
  renderHits();
  return new Promise((resolve) => {
    sheet.resolve = resolve;
    sheet.dlg.showModal();
    if (!ideas.length) sheet.input.focus();
  });
}
