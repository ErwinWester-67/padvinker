// Padvinker - beheer van winkels, plekken (in routevolgorde) en categorieën per plek.
// In het model heten plekken "spots", in de UI "Plek" (zie de woordenlijst in model.js).
import * as m from './model.js';
import { CATEGORIES, OTHER } from './categories.js';
import { catChip } from './ui-labels.js';

// Categorieën die je aan een spot kunt koppelen: alle behalve 'anders', in routevolgorde.
const PICKABLE = CATEGORIES.filter((c) => c.id !== OTHER).sort((a, b) => a.route - b.route);

// ctx = { getState, h, changed, getStoreId, setStoreId }  (staat in
// Instellingen). De gekozen winkel is dezelfde als in de winkellijst (app.js).
export function initStores(ctx) {
  const { h } = ctx;
  const $ = (sel) => document.querySelector(sel);
  const chipsEl = $('#store-chips');
  const addForm = $('#store-add-form');
  const nameInput = $('#store-name');
  const spotsEl = $('#spots');
  const spotNew = $('#spot-new');
  let storeId = null;
  let openDepts = null; // plek waarvan "Hier liggen" open staat
  let adding = false;   // invoerveld voor een nieuwe winkel zichtbaar
  let drag = null;      // lopende sleepbeweging (dan niet opnieuw tekenen)
  let renderLater = false;

  const st = () => ctx.getState();
  const store = () => st().stores[storeId];

  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#store-new');
    const name = input.value.trim();
    if (!name) return;
    storeId = m.addStore(st(), name).id;
    input.value = '';
    adding = false;
    ctx.changed();
    ctx.setStoreId(storeId);
  });

  nameInput.addEventListener('change', () => {
    const name = nameInput.value.trim();
    if (name && store()) { m.updateStore(st(), storeId, { name }); ctx.changed(); }
  });

  // Geleerde volgorde wissen: daarna weer op plek en categorie.
  $('#learned-clear').addEventListener('click', () => {
    const s = store();
    if (!s) return;
    if (!confirm(`De volgorde die Padvinker in ${s.name} heeft geleerd van je afvinken, wordt gewist. ${s.name} sorteert dan weer op plek en categorie, en het leren begint opnieuw.\n\nZelf gekozen plekken blijven staan. Doorgaan?`)) return;
    m.clearLearned(st(), storeId);
    ctx.changed();
  });

  $('#store-delete').addEventListener('click', () => {
    if (!store() || !confirm(`Winkel "${store().name}" met alle plekken weghalen?`)) return;
    m.deleteStore(st(), storeId);
    storeId = null;
    ctx.changed();
  });

  $('#spot-add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = spotNew.value.trim();
    if (!name || !store()) return;
    m.addSpot(st(), storeId, name);
    spotNew.value = '';
    ctx.changed();
    spotNew.focus();
  });

  // "Bij de ..." met je eigen artikelen, als suggestie voor een plek.
  spotNew.addEventListener('focus', () => {
    $('#spot-suggest').replaceChildren(...m.searchProducts(st(), '')
      .map((p) => h('option', { value: `Bij de ${p.name.toLocaleLowerCase('nl')}` })));
  });

  // ---------- Slepen met de greep ⠿ (aanraken of muis) ----------
  // De rij schuift mee met je vinger; zodra je voorbij het midden van een buurrij
  // komt, wisselt hij van plek. Loslaten bewaart de nieuwe volgorde.
  function startDrag(e, li, spot) {
    if (e.button > 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    try { handle.setPointerCapture(e.pointerId); } catch { /* synthetisch event */ }
    drag = { li, spot, startY: e.clientY, startTop: li.offsetTop };
    li.classList.add('dragging');
    const move = (ev) => {
      const y = ev.clientY;
      let prev = li.previousElementSibling, next = li.nextElementSibling;
      while (prev && y < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { li.after(prev); prev = li.previousElementSibling; }
      while (next && y > next.getBoundingClientRect().top + next.offsetHeight / 2) { li.before(next); next = li.nextElementSibling; }
      li.style.transform = `translateY(${y - drag.startY + drag.startTop - li.offsetTop}px)`;
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      li.classList.remove('dragging');
      li.style.transform = '';
      const index = [...spotsEl.children].indexOf(li);
      drag = null;
      m.moveSpotTo(st(), storeId, spot.id, index);
      ctx.changed();
      if (renderLater) { renderLater = false; render(); }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  // Toetsenbord op de greep: ↑/↓ verplaatst één plek.
  function keyMove(e, spot, i) {
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    m.moveSpotTo(st(), storeId, spot.id, i + d);
    ctx.changed();
    spotsEl.querySelector(`[data-spot="${spot.id}"] .drag-handle`)?.focus();
  }

  function spotRow(spot, i) {
    const cats = m.spotCats(store(), spot.id);
    const spotName = (id) => store().spots.find((x) => x.id === id)?.name;
    const open = openDepts === spot.id;
    const li = h('li', { class: 'row spot', 'data-spot': spot.id });
    li.append(
      h('div', { class: 'row-main' },
        h('button', {
          type: 'button', class: 'drag-handle', title: 'Slepen om te verplaatsen',
          'aria-label': `${spot.name} verplaatsen (pijltjestoetsen)`,
          onpointerdown: (e) => startDrag(e, li, spot),
          onkeydown: (e) => keyMove(e, spot, i),
        }, '⠿'),
        h('span', { class: 'spot-nr' }, String(i + 1)),
        h('input', {
          class: 'spot-name', value: spot.name, autocapitalize: 'sentences', 'aria-label': 'Naam van de plek',
          onchange: (e) => { if (e.target.value.trim()) { m.renameSpot(st(), storeId, spot.id, e.target.value); ctx.changed(); } },
        }),
        h('button', {
          type: 'button', class: 'icon-btn', title: 'Plek weghalen', 'aria-label': `Plek weghalen: ${spot.name}`,
          onclick: () => { if (confirm(`Plek "${spot.name}" weghalen?\n\nProducten en categorieën van deze plek worden losgekoppeld. Wat Padvinker al heeft geleerd van je afvinken, blijft staan.`)) { m.removeSpot(st(), storeId, spot.id); ctx.changed(); } },
        }, '✕')),
      // Welke categorieën hier liggen: artikelen daarvan komen vanzelf op deze plek.
      // Een categorie hoort bij hooguit één plek; ligt hij al ergens anders, dan
      // staat die naam erbij en verhuist hij met een tik.
      h('button', {
        type: 'button', class: 'link-btn dept-toggle', 'aria-expanded': String(open),
        onclick: () => { openDepts = open ? null : spot.id; render(); },
      }, cats.length ? ['Hier liggen: ', ...cats.map(catChip)] : 'Kies wat hier ligt', open ? ' ▴' : ' ▾'),
      open ? h('div', { class: 'chips dept-chips' }, PICKABLE.map((c) => {
        const at = store().catSpot[c.id];
        const elsewhere = at && at !== spot.id ? spotName(at) : '';
        return h('button', {
          type: 'button', class: at === spot.id ? 'chip on' : 'chip', 'aria-pressed': String(at === spot.id),
          onclick: () => { m.toggleCatSpot(st(), storeId, c.id, spot.id); ctx.changed(); },
        }, elsewhere ? `${c.name} (${elsewhere})` : c.name);
      })) : '');
    return li;
  }

  function render() {
    if (drag) { renderLater = true; return; }
    const stores = m.listStores(st());
    storeId = ctx.getStoreId();
    // Knopjes per winkel, en "+ Winkel" voor het invoerveld.
    chipsEl.replaceChildren(...stores.map((s) => h('button', {
      type: 'button', class: s.id === storeId ? 'chip on' : 'chip', 'aria-pressed': String(s.id === storeId),
      onclick: () => { openDepts = null; ctx.setStoreId(s.id); },
    }, s.name)), h('button', {
      type: 'button', class: adding ? 'chip add on' : 'chip add', 'aria-expanded': String(adding),
      onclick: () => { adding = !adding; render(); if (adding) $('#store-new').focus(); },
    }, '+ Winkel'));
    addForm.hidden = !(adding || stores.length === 0);
    $('#store-edit').hidden = !storeId;
    $('#stores-empty').hidden = stores.length > 0;
    if (!storeId) return;
    if (document.activeElement !== nameInput) nameInput.value = store().name;
    $('#store-delete').textContent = `Winkel ${store().name} weghalen…`;
    const learned = m.learnedCount(st(), storeId);
    $('#learned-clear').textContent = `Geleerde volgorde van ${store().name} wissen…`;
    $('#learned-clear').disabled = !learned;
    $('#learned-hint').textContent = learned
      ? `Padvinker heeft van ${learned} ${learned === 1 ? 'artikel' : 'artikelen'} geleerd waar ${learned === 1 ? 'het ligt' : 'ze liggen'}, uit de volgorde waarin je afvinkt.`
      : 'Nog niets geleerd. Padvinker leert van de volgorde waarin je in de winkel afvinkt.';
    $('#spots-store').textContent = `In ${store().name}, van ingang naar kassa. Deze volgorde bepaalt de volgorde van je winkellijst.`;
    const spots = store().spots;
    spotsEl.replaceChildren(...spots.map((s, i) => spotRow(s, i)));
    $('#spots-empty').hidden = spots.length > 0;
  }

  return {
    render,
    open() { openDepts = null; render(); },
  };
}
