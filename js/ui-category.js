// Padvinker - categorie-sheet: een categorie kiezen uit de lijst én door te typen.
// Een bottom sheet (geen native select), zodat typen en kiezen op één plek kan:
// - bovenaan een zoekveld; typen filtert op naam en zoekwoorden, en vindt ook
//   via gangbare artikelen ("kool" → Groente en fruit), zie searchCategories();
// - daaronder hooguit 3 voorstellen voor dit product (guessCats) als grote chips;
// - daaronder de hele lijst in routevolgorde, 'Nog niet ingedeeld' onderaan.
// Een tik kiest en sluit; ernaast tikken of Esc sluit zonder te kiezen.
//
// Gebruik: const cat = await pickCategory({ name: 'Boerenkool', current: 'anders' });
//          cat = categorie-id, of null als de gebruiker niets koos.
import { category } from './categories.js';
import { guessCats, searchCategories } from './catalog.js';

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

// Het venster één keer maken en hergebruiken.
function build() {
  const input = el('input', {
    type: 'search', class: 'cat-q', placeholder: 'Zoek, bijv. fris of kool', autocomplete: 'off',
    enterkeyhint: 'done', 'aria-label': 'Zoek een categorie',
  });
  const title = el('h2', { class: 'sheet-title' });
  const suggest = el('div', { class: 'cat-suggest' });
  const list = el('ul', { class: 'cat-list' });
  const dlg = el('dialog', { class: 'sheet', 'aria-label': 'Categorie kiezen' },
    el('div', { class: 'sheet-body' }, title, input, suggest, list));
  document.body.append(dlg);
  sheet = { dlg, input, title, suggest, list, resolve: null };

  // Ernaast tikken: sluiten zonder kiezen.
  dlg.addEventListener('click', (e) => { if (e.target === dlg) finish(null); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); }); // Esc
  input.addEventListener('input', renderList);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = list.querySelector('.cat-row');
    if (first) finish(first.dataset.cat);
  });
}

function finish(cat) {
  const { dlg, resolve } = sheet;
  sheet.resolve = null;
  dlg.style.height = ''; // vaste hoogte van dit keer weer los (zie pickCategory)
  if (dlg.open) dlg.close();
  resolve?.(cat);
}

function renderList() {
  const { input, list, dlg } = sheet;
  const current = dlg.dataset.current;
  const rows = searchCategories(input.value).map((c) => el('li', {
    class: c.id === current ? 'cat-row on' : 'cat-row', 'data-cat': c.id, role: 'button', tabindex: '0',
    'aria-current': c.id === current ? 'true' : 'false',
    onclick: () => finish(c.id),
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(c.id); } },
  }, el('span', { class: 'cat-row-text' }, el('span', { class: 'cat-row-name' }, c.name),
    c.examples ? el('span', { class: 'cat-row-ex' }, c.examples) : null), c.id === current ? el('span', { class: 'cat-row-check', 'aria-hidden': 'true' }, '✓') : null));
  list.replaceChildren(...(rows.length ? rows : [el('li', { class: 'cat-empty' }, 'Geen categorie gevonden. Kies er een uit de lijst (zoekveld leegmaken).')]));
}

export function pickCategory({ name = '', current = '' } = {}) {
  if (!sheet) build();
  if (sheet.resolve) finish(null); // er stond nog een open: die eerst afsluiten
  const { dlg, input, title, suggest } = sheet;
  dlg.dataset.current = current;
  title.textContent = name ? `Categorie van ${name}` : 'Categorie';
  input.value = '';
  // Voorstellen voor dit product (zonder de huidige, die staat al aangevinkt in de lijst).
  const ideas = guessCats(name).filter((id) => id !== current);
  suggest.replaceChildren(...(ideas.length ? [el('span', { class: 'cat-suggest-label' }, 'Voorstel:'),
    ...ideas.map((id) => el('button', { type: 'button', class: 'cat-chip big', onclick: () => finish(id) },
      el('span', { class: 'cat-name' }, category(id).name)))] : []));
  suggest.hidden = !ideas.length;
  renderList();
  return new Promise((resolve) => {
    sheet.resolve = resolve;
    dlg.style.height = '';
    dlg.showModal();
    // Hoogte vastzetten zoals hij nu is (met de hele lijst): bij typen worden er
    // minder regels, maar het sheet (onderaan vast) wordt niet korter, zodat het
    // zoekveld op zijn plek blijft. max-height (toetsenbord) gaat nog steeds voor.
    dlg.style.height = `${dlg.offsetHeight}px`;
    sheet.list.scrollTop = 0;
    input.focus();
  });
}
