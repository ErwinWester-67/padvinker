// Padvinker - beheer van winkels, gangpaden (in routevolgorde) en afdelingen per gangpad.
// In het model heten gangpaden "spots".
import * as m from './model.js';

// ctx = { getState, h, changed, allDepartments }  (staat in Instellingen)
export function initStores(ctx) {
  const { h } = ctx;
  const $ = (sel) => document.querySelector(sel);
  const select = $('#store-edit-select');
  const nameInput = $('#store-name');
  const spotsEl = $('#spots');
  const spotNew = $('#spot-new');
  let storeId = null;
  let openDepts = null; // plek waarvan de afdelingen open staan

  const st = () => ctx.getState();
  const store = () => st().stores[storeId];

  $('#store-add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#store-new');
    const name = input.value.trim();
    if (!name) return;
    storeId = m.addStore(st(), name).id;
    input.value = '';
    ctx.changed();
  });

  select.addEventListener('change', () => { storeId = select.value; openDepts = null; render(); });

  nameInput.addEventListener('change', () => {
    const name = nameInput.value.trim();
    if (name && store()) { m.updateStore(st(), storeId, { name }); ctx.changed(); }
  });

  $('#store-delete').addEventListener('click', () => {
    if (!store() || !confirm(`Winkel "${store().name}" met alle gangpaden weghalen?`)) return;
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

  function spotRow(spot, i, n) {
    const depts = m.spotDepts(store(), spot.id);
    const open = openDepts === spot.id;
    const btn = (label, title, onclick, disabled = false) =>
      h('button', { type: 'button', class: 'icon-btn', title, 'aria-label': `${title}: ${spot.name}`, onclick, disabled }, label);
    return h('li', { class: 'row spot' },
      h('div', { class: 'row-main' },
        h('span', { class: 'spot-nr' }, String(i + 1)),
        h('input', {
          class: 'spot-name', value: spot.name, autocapitalize: 'sentences', 'aria-label': 'Naam van het gangpad',
          onchange: (e) => { if (e.target.value.trim()) { m.renameSpot(st(), storeId, spot.id, e.target.value); ctx.changed(); } },
        }),
        btn('↑\uFE0E', 'Eerder in de route', () => { m.moveSpot(st(), storeId, spot.id, -1); ctx.changed(); }, i === 0),
        btn('↓\uFE0E', 'Later in de route', () => { m.moveSpot(st(), storeId, spot.id, 1); ctx.changed(); }, i === n - 1),
        btn('✕', 'Gangpad weghalen', () => {
          if (confirm(`Gangpad "${spot.name}" weghalen?`)) { m.removeSpot(st(), storeId, spot.id); ctx.changed(); }
        })),
      h('button', {
        type: 'button', class: 'link-btn dept-toggle',
        onclick: () => { openDepts = open ? null : spot.id; render(); },
      }, depts.length ? `Afdelingen: ${depts.join(', ')}` : 'Afdelingen kiezen', open ? ' ▴' : ' ▾'),
      open ? h('div', { class: 'chips dept-chips' }, ctx.allDepartments().map((d) => h('button', {
        type: 'button', class: depts.includes(d) ? 'chip on' : 'chip',
        onclick: () => { m.toggleDeptSpot(st(), storeId, d, spot.id); ctx.changed(); },
      }, d))) : null);
  }

  function render() {
    const stores = m.listStores(st());
    if (!stores.some((s) => s.id === storeId)) storeId = stores[0]?.id || null;
    select.replaceChildren(...stores.map((s) => h('option', { value: s.id }, s.name)));
    select.value = storeId || '';
    $('#store-edit').hidden = !storeId;
    $('#stores-empty').hidden = stores.length > 0;
    $('#store-pick').hidden = stores.length === 0;
    if (!storeId) return;
    nameInput.value = store().name;
    $('#store-title').textContent = store().name;
    $('#spots-store').textContent = `In ${store().name}, van ingang naar kassa. Deze volgorde bepaalt de volgorde van je winkellijst.`;
    const spots = store().spots;
    spotsEl.replaceChildren(...spots.map((s, i) => spotRow(s, i, spots.length)));
    $('#spots-empty').hidden = spots.length > 0;
  }

  return {
    render,
    open(id) { if (id) storeId = id; openDepts = null; render(); },
  };
}
