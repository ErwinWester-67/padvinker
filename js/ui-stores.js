// Padvinker - beheer van winkels en plekken (in routevolgorde).
// In het model heten plekken "spots", in de UI "Plek" (zie de woordenlijst in model.js).
// Per plek staat ter info welke producten er liggen (eigen plek of geleerd);
// aanpassen doet de gebruiker per product in Wijzigen of met Verplaatsen.
import * as m from './model.js';
import { ask } from './ask.js';

const HERE_MAX = 3; // zoveel namen bij "Hier liggen", de rest als "+N"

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
    const id = m.addStore(st(), name).id;
    input.value = '';
    adding = false;
    // Eerst kiezen, dan pas changed(): dat tekent opnieuw en neemt de gekozen winkel over.
    // Andersom bleef de oude winkel gekozen en kwamen nieuwe plekken daar terecht (1.19.1).
    ctx.setStoreId(id);
    ctx.changed();
  });

  nameInput.addEventListener('change', () => {
    const name = nameInput.value.trim();
    if (name && store()) { m.updateStore(st(), storeId, { name }); ctx.changed(); }
  });

  // Geleerde volgorde wissen: daarna weer op plek en categorie.
  $('#learned-clear').addEventListener('click', async () => {
    const s = store();
    if (!s) return;
    if (!(await ask({
      title: 'Geleerde volgorde wissen?',
      text: `Wat Padvinker in ${s.name} heeft geleerd van je afvinken, wordt gewist. ${s.name} sorteert dan weer op plek en categorie, en het leren begint opnieuw.\n\nZelf gekozen plekken blijven staan.`,
      yes: 'Volgorde wissen', danger: true,
    }))) return;
    m.clearLearned(st(), s.id);
    ctx.changed();
  });

  // Alle plekken van producten wissen: elk product in deze winkel weer zonder plek
  // (Padvinker gokt weer via lijkt op en categorie). De plekken zelf en de geleerde
  // volgorde blijven; die laatste heeft een eigen knop hierboven.
  $('#spots-clear').addEventListener('click', async () => {
    const s = store();
    if (!s) return;
    const n = m.spotCount(st(), storeId);
    if (!(await ask({
      title: 'Plekken van producten wissen?',
      text: `De plek van ${n} ${n === 1 ? 'product' : 'producten'} in ${s.name} wordt gewist (zelf gekozen of in de winkel vastgelegd). Padvinker gokt de plek dan weer en leert opnieuw.\n\nDe plekken zelf (zoals gangpaden) en de geleerde volgorde blijven staan.`,
      yes: 'Plekken wissen', danger: true,
    }))) return;
    m.clearSpots(st(), s.id);
    ctx.changed();
  });

  $('#store-delete').addEventListener('click', async () => {
    const s = store();
    if (!s || !(await ask({ title: `${s.name} weghalen?`, text: 'De winkel gaat weg, met alle plekken.', yes: 'Winkel weghalen', danger: true }))) return;
    m.deleteStore(st(), s.id);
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

  // spotId → namen van producten die daar liggen (vaakst gekocht eerst).
  function productsPerSpot() {
    const per = new Map();
    const known = m.knownPlaces(st(), storeId)
      .sort((a, b) => b.useCount - a.useCount || a.name.localeCompare(b.name, 'nl'));
    for (const k of known) if (k.spotId) per.set(k.spotId, [...(per.get(k.spotId) || []), k.name]);
    return per;
  }

  function hereText(names) {
    if (!names.length) return 'Hier liggen nog geen producten';
    const more = names.length - HERE_MAX;
    return `Hier liggen: ${names.slice(0, HERE_MAX).join(', ')}${more > 0 ? ` +${more}` : ''}`;
  }

  function spotRow(spot, i, names) {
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
          onclick: async () => {
            const sid = storeId; // de winkel van nu, ook als er tijdens de vraag iets binnenkomt
            if (!(await ask({ title: `${spot.name} weghalen?`, text: 'Producten van deze plek worden losgekoppeld. Wat Padvinker al heeft geleerd van je afvinken, blijft staan.', yes: 'Plek weghalen', danger: true }))) return;
            m.removeSpot(st(), sid, spot.id);
            ctx.changed();
          },
        }, '✕')),
      h('p', { class: 'hint spot-here', title: names.join(', ') }, hereText(names)));
    return li;
  }

  function render() {
    if (drag) { renderLater = true; return; }
    const stores = m.listStores(st());
    storeId = ctx.getStoreId();
    // Knopjes per winkel, en "+ Winkel" voor het invoerveld.
    chipsEl.replaceChildren(...stores.map((s) => h('button', {
      type: 'button', class: s.id === storeId ? 'chip on' : 'chip', 'aria-pressed': String(s.id === storeId),
      onclick: () => ctx.setStoreId(s.id),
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
    const placed = m.spotCount(st(), storeId);
    $('#spots-clear').textContent = `Alle plekken van producten in ${store().name} wissen…`;
    $('#spots-clear').disabled = !placed;
    $('#spots-clear-hint').textContent = placed
      ? `${placed} ${placed === 1 ? 'product heeft' : 'producten hebben'} een plek in ${store().name}, zelf gekozen of in de winkel vastgelegd.`
      : 'Nog geen producten met een plek.';
    $('#spots-store').textContent = `In ${store().name}, van ingang naar kassa. Deze volgorde bepaalt de volgorde van je winkellijst.`;
    const spots = store().spots;
    const per = productsPerSpot();
    spotsEl.replaceChildren(...spots.map((s, i) => spotRow(s, i, per.get(s.id) || [])));
    $('#spots-empty').hidden = spots.length > 0;
  }

  return {
    render,
    open() { render(); },
  };
}
