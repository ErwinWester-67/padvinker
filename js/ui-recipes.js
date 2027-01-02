// Padvinker - recepten: tegels op Lijst maken en het receptvenster (v1.21.0).
//
// Eén venster met drie schermen:
//   plakken   tekst plakken of een bestand kiezen (.html of .txt)
//   nakijken  een nieuw recept, of Wijzigen: naam, personen, ingrediënten met vinkjes
//   recept    een bewaard recept: op of van je lijst, Wijzigen, Verwijderen
// Lezen gebeurt in recipe.js, bewaren en optellen in model.js. Geplakte tekst komt altijd
// via textContent op het scherm, nooit als HTML.
//
// Gebruik: const recipes = initRecipes({ getState, changed, save, showToast });
//   recipes.openPaste(tekst)  venster openen; met tekst meteen naar nakijken
//   recipes.open(id, { have }) een bewaard recept openen; have = producten (ids) die al op "Nog in huis" staan
//   recipes.hits(tekst)       recepten die bij de zoektekst passen ('' = alle)
//   recipes.tiles(tekst)      de tegels voor Lijst maken
import * as m from './model.js';
import { parseRecipe, parseIngredient, toRecipe, recipeRows, groupRows, countIngredients, rememberTick, productFor, akaQuestion, freeName } from './recipe.js';
import { searchKnown, candidates } from './match.js';
import { ask, askSave, tell } from './ask.js';
import { stockInfo, suggestions } from './stock.js';

const MAX_FILE = 5e6; // bytes; een export van één recept is ongeveer 15 kB

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) e.append(c);
  return e;
}
const btn = (text, onclick, cls = '') => el('button', { type: 'button', class: cls, onclick }, text);
const countItems = (n) => `${n} ${n === 1 ? 'ingrediënt' : 'ingrediënten'}`;
const X = '✕\uFE0E';
// "2 dagen geleden gekocht, nog in huis?" (days uit stockInfo)
const stockText = (days) => `${days === 0 ? 'Vandaag' : days === 1 ? 'Gisteren' : `${days} dagen geleden`} gekocht, nog in huis?`;
// Knop met een woord én een icoon: op een smal scherm zie je het icoon, anders het woord (styles.css).
const iconBtn = (word, icon, onclick, cls = '') => el('button', { type: 'button', class: cls, title: word, 'aria-label': word, onclick },
  el('span', { class: 'btn-word' }, word), el('span', { class: 'btn-icon', 'aria-hidden': 'true' }, icon));
// Prullenbak, dezelfde als in het venster Wijzigen (#product-delete in index.html).
function trashIcon() {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
  return t.content.firstChild;
}

export function initRecipes({ getState, changed, save, showToast }) {
  // draft    het recept bij nakijken: { id (bij wijzigen), name, url, persons, items }
  // skipped  regels die geen ingrediënt leken
  // ticks    vinkjes van nu, alleen afwijkingen. Sleutel: bij nakijken het ingrediënt zelf, bij
  //          een bewaard recept het rijnummer (na een sync zijn de objecten andere)
  // have     producten (id) waarbij "Nog in huis" gekozen is; alleen voor deze keer
  // gone     producten waarbij net "Op" gekozen is (id -> stockInfo), zodat je het nog kunt terugdraaien
  // answers  antwoorden op "Is dit jouw …?" (v1.24.0), zelfde sleutel als ticks. { name, id, kind, rec }:
  //          kind 'yes' of 'no' = onthouden (rec = terugdraaien), 'pick' = net zelf gekozen via ⋯
  // panel    ingrediënt waarvan de keuzes openstaan (Kies een product …)
  let view = null, draft = null, skipped = [], ticks = new Map(), have = new Set(), gone = new Map(), answers = new Map(), panel = null, openId = null, start = '', pasted = '';

  const title = el('h2', { id: 'recipe-title' });
  const body = el('div', { class: 'dialog-form-body recipe-body' });
  const actions = el('div', { class: 'dialog-actions wrap recipe-actions' });
  const tools = el('div', { class: 'recipe-tools' }); // knoppen onder de titel, alleen bij een bewaard recept
  const dlg = el('dialog', { id: 'recipe-dialog', 'aria-labelledby': 'recipe-title' },
    el('div', { class: 'dialog-form' },
      el('div', { class: 'qty-head' }, title, el('button', { type: 'button', class: 'qty-x close-x', 'aria-label': 'Sluiten', onclick: () => leave() }, X)),
      tools, body, actions));
  document.body.append(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
  // Ernaast tikken = sluiten; de tik moet er ook begonnen zijn (tekst selecteren telt niet).
  let downOutside = false;
  dlg.addEventListener('pointerdown', (e) => { downOutside = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && downOutside) leave(); });

  const snapshot = () => JSON.stringify([draft, [...ticks.values()]]);
  const close = () => { view = null; draft = null; panel = null; pasted = ''; if (dlg.open) dlg.close(); };
  // Sluiten. Nakijken met iets dat nog niet bewaard is: eerst vragen.
  async function leave() {
    if (view === 'check' && (!draft.id || snapshot() !== start)) {
      const yes = await askSave();
      if (yes === null) return;
      if (yes) { await keep(false); return; }
    }
    close();
  }
  // buttons: onderaan (plakken, nakijken). toolBtns: onder de titel (bewaard recept); scrolt niet mee.
  function show(next, heading, parts, buttons, toolBtns = []) {
    const same = view === next, top = dlg.scrollTop, bodyTop = body.scrollTop;
    view = next;
    title.textContent = heading;
    body.replaceChildren(...parts.flat().filter(Boolean));
    actions.replaceChildren(...buttons.filter(Boolean));
    actions.hidden = !buttons.length;
    tools.replaceChildren(...toolBtns);
    tools.hidden = !toolBtns.length;
    if (!dlg.open) dlg.showModal();
    // Zelfde scherm opnieuw getekend (vinkje, keuze): blijf staan waar je was.
    dlg.scrollTop = same ? top : 0;
    body.scrollTop = same ? bodyTop : 0;
  }

  // ---------- Plakken ----------
  function showPaste(message = '') {
    const text = el('textarea', { rows: '8', 'aria-label': 'Recept', placeholder: 'Plak hier het hele recept' });
    text.value = pasted;
    const file = el('input', { type: 'file', accept: '.html,.htm,.txt,text/html,text/plain', hidden: true });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      if (f.size > MAX_FILE || !/\.(html?|txt)$/i.test(f.name)) {
        tell('Dit bestand kan Padvinker niet lezen', 'Kies een recept als .html of .txt, één recept per keer.');
        return;
      }
      read(await f.text());
    });
    show('paste', 'Recept plakken', [
      el('p', { class: 'hint' }, 'Plak het hele recept, knippen hoeft niet. Padvinker haalt de ingrediënten eruit en slaat de bereiding over. Daarna kijk je het na.'),
      message ? el('p', { class: 'form-msg error', role: 'alert' }, message) : null,
      text,
      el('p', { class: 'recipe-file' }, btn('Bestand kiezen…', () => file.click()), file,
        el('span', { class: 'hint' }, 'Bijvoorbeeld een recept uit Paprika (HTML).')),
    ], [
      btn('Annuleren', close),
      btn('Nakijken', () => read(text.value), 'primary'),
    ]);
    if (!message) text.focus();
  }
  // Tekst lezen en door naar nakijken.
  function read(text) {
    pasted = text.length > 20000 ? '' : text; // een heel bestand niet terug in het tekstvak
    const r = parseRecipe(text);
    if (!r.items.length) {
      showPaste(text.trim() ? 'Padvinker vindt hier geen ingrediënten in. Staat de lijst met ingrediënten erbij?' : 'Plak eerst een recept, of kies een bestand.');
      return;
    }
    draft = { id: null, ...toRecipe(r, getState()) };
    skipped = r.skipped;
    ticks = new Map(); have = new Set(); gone = new Map(); answers = new Map(); panel = null;
    start = '';
    showCheck();
  }

  // ---------- Regels met vinkjes ----------
  // De ingrediënten van r, met alles wat het scherm nodig heeft. picked = de lijstregel als
  // dit ingrediënt al van dit recept op de lijst staat; basket = het ligt in je mandje.
  // stock = kortgeleden gekocht (stockInfo): dan vragen we "nog in huis?". Alleen als je het
  // recept nu op je lijst kunt zetten (dus niet bij Wijzigen), en niet als het product er al op
  // staat of als je het vinkje bij dit recept altijd uit hebt.
  function rowsOf(r) {
    const s = getState();
    const list = m.listItems(s);
    const asks = !draft?.id && !(r.id && m.recipeOnList(s, r.id));
    return recipeRows(s, r).map((row) => {
      const key = draft ? row.item : row.index;
      const mine = list.filter((i) => i.productId === row.product?.id);
      const isPart = (p) => p.recipeId === r.id && p.text === row.item.text;
      const picked = r.id ? mine.find((i) => i.parts?.some(isPart)) : null;
      const basket = mine.some((i) => i.checked) && !mine.some((i) => !i.checked);
      const stock = asks && row.on && !row.item.doubt && !mine.length ? stockInfo(row.product) || gone.get(row.product?.id) || null : null;
      const question = asks && row.on && !row.product && !answers.has(key) ? akaQuestion(s, row.item) : null;
      return { ...row, picked, basket, stock, question, answer: answers.get(key) || null, isPart, on: ticks.get(key) ?? (row.on && !basket) };
    });
  }
  // "Nog in huis" aan of uit: het vinkje gaat eraf of weer erop, bij alle regels van dit product.
  // Alleen voor deze keer: het recept onthoudt het niet.
  function setHave(all, id, on) {
    if (on) have.add(id); else have.delete(id);
    for (const x of all) if (x.product?.id === id) ticks.set(draft ? x.item : x.index, !on);
  }
  // De vraag onder een ingrediënt. all = alle regels van het recept, redraw = scherm opnieuw tekenen.
  function stockEl({ product, stock }, all, redraw) {
    const { id, name } = product, mine = have.has(id);
    const choose = (text, pressed, label, onclick) => {
      const b = btn(text, onclick);
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(pressed));
      return b;
    };
    // Op hoort bij het product, niet bij het recept: Padvinker vraagt het niet meer tot je het
    // weer koopt. Zolang dit venster open is, blijft de keuze staan: nog eens tikken draait hem
    // terug. (Geen melding met Terugzetten: die is niet aan te tikken zolang een venster open is.)
    const setOut = (on) => {
      if (on) gone.set(id, stock); else gone.delete(id);
      m.updateProduct(getState(), id, { out: on ? true : undefined });
      changed();
    };
    const out = gone.has(id);
    return el('div', { class: 'stock-row' }, el('span', {}, out ? 'Op, dus het komt op je lijst.' : stockText(stock.days)),
      choose('Nog in huis', mine, `${name}: nog in huis`, () => { if (out) setOut(false); setHave(all, id, !mine); redraw(); }),
      choose('Op', out, `${name}: op`, () => { setHave(all, id, false); setOut(!out); redraw(); }));
  }
  // "Is dit jouw IJsbergsla krop?" onder een ingrediënt dat je misschien al onder een eigen naam
  // hebt (v1.24.0). Het antwoord hoort bij het product, niet bij het recept: het wordt meteen
  // onthouden en geldt ook voor volgende recepten. Zolang dit venster open is, kan het terug.
  function sameEl(row, redraw) {
    const { question, answer } = row, key = draft ? row.item : row.index;
    const reply = (kind, name, id, rec) => { answers.set(key, { kind, name, id, rec }); changed(); redraw(); };
    const yes = (name, p) => reply('yes', name, p.id, m.addAka(getState(), p.id, name));
    if (answer) {
      const p = getState().products[answer.id];
      if (!p || p.deleted) return null;
      if (answer.kind === 'pick') {
        return el('div', { class: 'stock-row' }, el('span', {}, `Is ${answer.name} voortaan altijd ${p.name}?`),
          btn('Voortaan altijd', () => yes(answer.name, p)));
      }
      return el('div', { class: 'stock-row same-done' },
        el('span', {}, answer.kind === 'yes' ? `${answer.name} hoort nu bij ${p.name}.` : `Goed, ${answer.name} is iets anders.`),
        btn('Ongedaan maken', () => { m.undoAka(getState(), answer.rec); answers.delete(key); changed(); redraw(); }, 'link-btn'));
    }
    if (!question) return null;
    const { name, options } = question, one = options.length === 1;
    return el('div', { class: 'stock-row' },
      el('span', {}, one ? ['Is dit jouw ', el('b', {}, options[0].name), '?'] : 'Is dit een van jouw producten?'),
      options.map((p) => {
        const b = btn(one ? 'Ja' : p.name, () => yes(name, p));
        b.setAttribute('aria-label', `${name} is mijn ${p.name}`);
        return b;
      }),
      btn('Nee', () => reply('no', name, options[0].id, m.refuseAka(getState(), options.map((p) => p.id), name))));
  }
  // Alles onder een regel: eerst welk product het is, dan of je het nog in huis hebt.
  const belowEl = (g, all, redraw) => {
    const parts = [sameEl(g.rows.find((x) => x.answer) || g.rows[0], redraw), g.rows[0].stock && stockEl(g.rows[0], all, redraw)].filter(Boolean);
    return parts.length ? parts : null;
  };
  // Eén regel op het scherm: een groep van groupRows (meestal één ingrediënt).
  function rowEl({ rows, qty }, { checked, disabled = false, onTick, onMore, stock = null }) {
    const row = rows[0], { item, home, basket, picked } = row;
    const name = (!item.doubt && row.product?.name) || item.name; // zoals het op je lijst komt
    const label = basket ? 'ligt in je mandje' : home ? 'In huis' : item.doubt ? 'zoals in het recept' : '';
    const box = el('input', { type: 'checkbox', checked, disabled, 'aria-label': name });
    box.addEventListener('change', () => onTick(box.checked));
    return el('li', { class: stock ? 'recipe-row has-stock' : 'recipe-row' },
      el('label', { class: 'recipe-tick' }, box,
        el('span', { class: 'recipe-text' },
          el('span', { class: 'recipe-name' }, name, qty ? el('b', {}, ` ${qty}`) : null),
          item.doubt ? null : rows.map((x) => el('span', { class: 'recipe-line' }, x.item.text)),
          label ? el('span', { class: home && !basket ? 'recipe-tag home' : 'recipe-tag' }, label) : null,
          home && !basket && checked && !picked ? el('span', { class: 'recipe-line' }, 'Op? Dan komt het deze keer op je lijst.') : null)),
      onMore ? el('button', { type: 'button', class: 'recipe-more', 'aria-label': `${item.name}: kiezen of weghalen`, 'aria-expanded': String(rows.some((x) => x.item === panel)), onclick: onMore }, '⋯') : null,
      stock);
  }

  // ---------- Nakijken en wijzigen ----------
  function showCheck() {
    const rows = rowsOf(draft);
    const name = el('input', { value: draft.name, placeholder: 'Bijv. Boerenkoolstamppot', autocomplete: 'off', autocapitalize: 'sentences', maxlength: '100' });
    name.addEventListener('input', () => { draft.name = name.value; name.setCustomValidity(''); });
    const persons = el('input', { type: 'number', min: '1', max: '99', inputmode: 'numeric', value: draft.persons ?? '' });
    persons.addEventListener('input', () => { draft.persons = Number(persons.value) || null; });
    const add = el('input', { placeholder: 'Bijv. 2 uien', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Ingrediënt toevoegen' });
    const addLine = () => {
      if (!add.value.trim()) return;
      if (addItems(add.value)) { showCheck(); dlg.querySelector('.recipe-add input').focus(); }
    };
    add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addLine(); } });
    show('check', draft.id ? 'Recept wijzigen' : 'Recept nakijken', [
      el('div', { class: 'recipe-head' },
        el('label', { class: 'recipe-name-field' }, 'Naam', name),
        el('label', { class: 'recipe-persons' }, 'Personen', persons)),
      el('p', { class: 'hint' }, 'Wat aangevinkt is, komt op je lijst. Tik op ⋯ om een product te kiezen of een regel weg te halen.'),
      el('ul', { class: 'recipe-rows' }, groupRows(rows).map((g) => {
        const open = g.rows.some((x) => x.item === panel);
        return [rowEl(g, {
          checked: g.rows[0].on,
          onTick: (on) => { for (const x of g.rows) { ticks.set(x.item, on); if (on) have.delete(x.product?.id); } showCheck(); },
          stock: belowEl(g, rows, showCheck),
          onMore: () => { panel = open ? null : g.rows[0].item; showCheck(); },
        }), open ? panelEl(g.rows, rows) : null];
      })),
      el('div', { class: 'recipe-add' }, add, btn('Toevoegen', addLine)),
      skipped.length ? el('details', { class: 'recipe-skipped', open: skipOpen },
        el('summary', { onclick: (e) => { skipOpen = !e.currentTarget.parentNode.open; } }, `Niet meegenomen (${skipped.length})`),
        el('p', { class: 'hint' }, 'Deze regels leken geen ingrediënt. Tik op een regel om hem er toch bij te zetten.'),
        el('ul', {}, skipped.map((line, i) => el('li', {}, btn(line, () => { skipped.splice(i, 1); addItems(line, true); showCheck(); }, 'link-btn'))))) : null,
    ], draft.id ? [
      btn('Annuleren', () => { const id = draft.id; draft = null; showRecipe(id); }),
      btn('Bewaren', () => keep(false), 'primary'),
    ] : [
      btn('Terug', () => showPaste()),
      btn('Bewaren', () => keep(false)),
      btn('Bewaren en op mijn lijst', () => keep(true), 'primary'),
    ]);
  }
  let skipOpen = false;
  // Regel erbij. force: ook als er geen ingrediënt in te lezen is (regel uit "Niet meegenomen").
  function addItems(line, force = false) {
    let items = parseIngredient(line);
    if (!items.length && force) items = [{ text: line, name: m.capFirst(line), qty: '', on: true }];
    if (!items.length) return false;
    draft.items.push(...toRecipe({ items: items.map((i) => ({ ...i, on: true })) }, getState()).items);
    return true;
  }

  // Keuzes bij één regel op het scherm: een product kiezen, er een eigen product van maken,
  // weghalen, en los maken of weer samenvoegen als er meer regels van hetzelfde product zijn.
  // mine = de regels van deze groep, all = alle regels van het recept.
  function panelEl(mine, all) {
    const items = mine.map((x) => x.item), item = items[0];
    // Losse regels van hetzelfde product: dan kan het ook weer één regel worden.
    const same = all.filter((x) => x.key && x.key === mine[0].key);
    const setApart = (rows, apart) => {
      for (const x of rows) {
        if (apart) x.item.apart = true; else delete x.item.apart;
        ticks.set(x.item, mine[0].on); // samen = één vinkje
      }
      panel = null; showCheck();
    };
    const pick = (x) => { // x = eigen product ({ id }) of artikel uit de Productgids
      // Koos je een eigen product voor een naam die nog van niemand is, dan geldt dat alleen voor
      // dit recept. Onder de regel kun je het voor alle recepten laten onthouden.
      const free = freeName(getState(), item);
      answers.delete(item);
      if (x.id && free && m.compact(free) !== m.compact(x.name)) answers.set(item, { kind: 'pick', name: free, id: x.id });
      // Was het een twijfelgeval, dan telt nu weer de hoeveelheid die er staat (als die klopt).
      for (const i of items) {
        const read = i.doubt ? parseIngredient(i.text)[0] : null;
        if (read) i.qty = read.doubt ? '' : read.qty;
        delete i.doubt;
        i.name = x.name;
        i.productId = x.id || null;
      }
      panel = null;
      showCheck();
    };
    const chips = el('div', { class: 'chips' });
    const fill = (text) => {
      const own = text ? m.searchProducts(getState(), text).slice(0, 4) : [];
      const known = text ? searchKnown(text, 6, item.name) : candidates(item.name, 4).map((c) => c.item);
      const seen = new Set(own.map((p) => m.compact(p.name)));
      chips.replaceChildren(...[...own, ...known.filter((k) => !seen.has(m.compact(k.name)))].slice(0, 8)
        .map((x) => btn(x.name, () => pick(x), 'chip')));
      if (!chips.children.length && text) chips.append(el('span', { class: 'hint' }, 'Niets gevonden.'));
    };
    const input = el('input', { type: 'search', placeholder: 'Zoek een product', autocomplete: 'off', 'aria-label': 'Kies een product' });
    input.addEventListener('input', () => fill(input.value.trim()));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    fill('');
    return el('li', { class: 'recipe-panel' },
      el('p', {}, el('b', {}, 'Kies een product')), input, chips,
      el('div', { class: 'recipe-panel-more' },
        item.doubt ? btn('Maak er een eigen product van…', async () => {
          const read = parseIngredient(item.text)[0];
          const name = await ask({ title: 'Hoe heet het product?', yes: 'Maken', input: { label: 'Naam', value: read?.name || item.name } });
          if (!name || !name.trim()) return;
          pick({ name: m.capFirst(name) });
        }, 'link-btn') : null,
        mine.length > 1 ? btn('Regels los maken', () => setApart(mine, true), 'link-btn')
          : same.length > 1 ? btn('Weer samenvoegen', () => setApart(same, false), 'link-btn') : null,
        btn('Haal uit het recept', () => { draft.items = draft.items.filter((i) => !items.includes(i)); panel = null; showCheck(); }, 'link-btn danger-link')));
  }

  // Bewaren, en eventueel meteen op de lijst.
  async function keep(toList) {
    const name = draft.name.trim();
    if (!name) {
      const field = dlg.querySelector('.recipe-name-field input');
      field.setCustomValidity('Geef het recept een naam.');
      field.reportValidity();
      return;
    }
    if (!draft.items.length) { tell('Er staan geen ingrediënten in', 'Voeg er minstens één toe.'); return; }
    const s0 = getState();
    let id = draft.id;
    const same = !id && m.allRecipes(s0).find((r) => m.norm(r.name) === m.norm(name));
    if (same) {
      const yes = await ask({ title: `Je hebt al een recept ${same.name}`, text: 'Wil je dat vervangen, of allebei bewaren?', yes: 'Vervangen', no: 'Allebei bewaren', back: 'Terug' });
      if (yes === null) return;
      if (yes) id = same.id;
    }
    const s = getState(); // tijdens de vraag kan er gesynchroniseerd zijn
    // Vinkjes onthouden, behalve bij wat (misschien) in huis is: dat geldt alleen deze keer.
    const rows = rowsOf(draft);
    const items = rows.map((row) => ({ ...row.item, on: row.home || row.basket || row.stock ? row.item.on : row.on }));
    const r = m.saveRecipe(s, { ...draft, id, name, items });
    if (toList) { putOn(r, rows.filter((x) => x.on).map((x) => x.index)); close(); return; }
    close();
    changed();
    showToast(`${r.name} bewaard.`, 'Openen', () => showRecipe(r.id));
  }

  // Ingrediënten (op index) op de lijst, met Terugzetten.
  function putOn(r, indexes) {
    const s = getState();
    if (!indexes.length) { changed(); showToast(`${r.name}: er staat niets aangevinkt.`); return; }
    const entries = indexes.map((i) => ({ productId: productFor(s, r.id, i).id, qty: r.items[i].qty, text: r.items[i].text }));
    const { added, undo } = m.putRecipeOnList(s, r, entries);
    changed();
    if (!added) { showToast(`${r.name} staat al op je lijst.`); return; }
    showToast(`✓ ${r.name}: ${countItems(new Set(entries.map((e) => e.productId)).size)} op je lijst`, 'Terugzetten', () => { m.undoRecipeList(getState(), undo); changed(); });
  }

  // ---------- Een bewaard recept ----------
  // haveIds: deze producten staan meteen op "Nog in huis" (geopend via een suggestie).
  function showRecipe(id, haveIds = []) {
    const s = getState();
    const r = s.recipes[id];
    if (!r || r.deleted) { close(); return; }
    if (openId !== id || view !== 'recipe') { ticks = new Map(); have = new Set(); gone = new Map(); answers = new Map(); }
    openId = id;
    const onList = m.recipeOnList(s, id);
    let rows = rowsOf(r);
    const known = new Set(rows.filter((x) => x.stock && haveIds.includes(x.product.id)).map((x) => x.product.id));
    if (known.size) { for (const p of known) setHave(rows, p, true); rows = rowsOf(r); }
    const redraw = () => { changed(); showRecipe(id); };
    // Staat het recept op je lijst, dan zet een vinkje dat ene ingrediënt er meteen op of af.
    // Alles hieronder pakt getState() opnieuw: tijdens het kijken kan er gesynchroniseerd zijn.
    const tickOnList = (rows, on) => {
      const now = getState();
      if (on) {
        m.putRecipeOnList(now, r, rows.map((row) => ({ productId: productFor(now, id, row.index).id, qty: row.item.qty, text: row.item.text })));
      } else {
        for (const row of rows) {
          const i = now.list[row.picked.id];
          const k = i && !i.deleted && i.parts ? i.parts.findIndex(row.isPart) : -1;
          if (k >= 0) m.removePart(now, i.id, k);
        }
      }
      redraw();
    };
    const tickLater = (rows, on) => {
      for (const row of rows) {
        ticks.set(row.index, on);
        if (on) have.delete(row.product?.id);
        if (!row.basket && !row.stock && rememberTick(getState(), id, row.index, on)) save();
      }
      showRecipe(id);
    };
    const groups = groupRows(rows, onList ? (x) => x.picked : (x) => x.on);
    const n = new Set(rows.filter((x) => x.on).map((x) => x.key || x.index)).size;
    show('recipe', r.name, [
      el('p', { class: 'recipe-info' }, [r.persons ? `${r.persons} personen` : '', countItems(new Set(rows.map((x) => x.key || x.index)).size)].filter(Boolean).join(' · '),
        r.url ? [' · ', el('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, 'Naar het recept')] : null),
      el('p', { class: 'hint' }, onList ? 'Dit recept staat op je lijst. Met een vinkje zet je een ingrediënt erop of eraf.' : 'Wat aangevinkt is, komt op je lijst.'),
      el('ul', { class: 'recipe-rows' }, groups.map((g) => (onList
        ? rowEl(g, { checked: !!g.rows[0].picked, disabled: !!g.rows[0].picked?.checked, onTick: (on) => tickOnList(g.rows, on) })
        : rowEl(g, { checked: g.rows[0].on, onTick: (on) => tickLater(g.rows, on), stock: belowEl(g, rows, () => showRecipe(id)) })))),
    ], [], [onList ? btn('Van mijn lijst halen', () => {
      const undo = m.takeRecipeOff(getState(), id);
      close(); changed();
      if (!undo.before.length) { showToast('Alles van dit recept ligt al in je mandje.'); return; }
      showToast(`${r.name} van je lijst gehaald.`, 'Terugzetten', () => { m.undoRecipeList(getState(), undo); changed(); });
    }) : btn(`Op mijn lijst (${n})`, () => { close(); putOn(r, rows.filter((x) => x.on).map((x) => x.index)); }, 'primary'),
      el('div', { class: 'recipe-manage' },
        iconBtn('Wijzigen', '✎\uFE0E', () => {
          draft = structuredClone(r); skipped = []; ticks = new Map(); have = new Set(); gone = new Map(); answers = new Map(); panel = null;
          start = snapshot();
          showCheck();
        }),
        iconBtn('Verwijderen', trashIcon(), async () => {
          // Eerst vragen, zoals overal bij weghalen: rode knop, en de focus op Annuleren.
          if (!(await ask({ title: `${r.name} verwijderen?`, text: 'Het recept gaat weg. Wat al op je lijst staat, blijft staan.', yes: 'Recept verwijderen', danger: true }))) return;
          m.deleteRecipe(getState(), id);
          close(); changed();
          showToast(`${r.name} verwijderd. Je lijst verandert niet.`, 'Terugzetten', () => { m.restoreRecipe(getState(), id); changed(); });
        }, 'danger-btn'))]);
  }

  // ---------- Tegels ----------
  const hits = (text = '') => {
    const all = m.allRecipes(getState());
    return text ? m.rankMatches(all, text) : all;
  };
  function tile(r) {
    const on = m.recipeOnList(getState(), r.id);
    return el('button', { type: 'button', class: on ? 'tile recipe-tile on' : 'tile recipe-tile', onclick: () => showRecipe(r.id), 'aria-label': `Recept ${r.name}, ${countItems(countIngredients(getState(), r))}${on ? ', staat op je lijst' : ''}` },
      el('span', { class: 'tile-text' }, r.name),
      on ? el('span', { class: 'tile-check', 'aria-hidden': 'true' }, '✓') : null,
      el('span', { class: 'recipe-count' }, countItems(countIngredients(getState(), r))));
  }
  // Tegel van een suggestie (suggestions in stock.js): welke producten je misschien nog hebt, en
  // hoeveel je nog nodig hebt. Een tik opent het recept met die producten op "Nog in huis".
  function tipTile({ recipe, products, need }) {
    const names = products.map((p) => p.name).join(', '), rest = need ? `nog ${need} nodig` : 'niets nodig';
    return el('button', { type: 'button', class: 'tile recipe-tile tip-tile', onclick: () => showRecipe(recipe.id, products.map((p) => p.id)), 'aria-label': `Recept ${recipe.name}, met ${names}, ${rest}` },
      el('span', { class: 'tile-text' }, recipe.name),
      el('span', { class: 'recipe-count' }, el('b', {}, names), rest));
  }
  function tiles(text = '') {
    const found = hits(text);
    // Alleen zonder zoektekst, en alleen als er iets te melden is; anders ook geen kopjes.
    const tips = text ? [] : suggestions(getState());
    return [
      text ? null : btn('+ Recept plakken', () => openPaste(), 'primary recipe-new'),
      !text && !found.length ? el('p', { class: 'hint recipe-empty' }, 'Bewaar hier je recepten. Plak een recept, kijk het na, en zet de ingrediënten met één tik op je lijst.') : null,
      tips.length ? [el('h3', { class: 'recipe-sub' }, 'Met wat je kortgeleden kocht'), el('div', { class: 'tiles', id: 'recipe-tips' }, tips.map(tipTile)),
        el('h3', { class: 'recipe-sub' }, 'Alle recepten')] : null,
      found.length ? el('div', { class: 'tiles' }, found.map(tile)) : null,
    ].flat().filter(Boolean);
  }

  function openPaste(text = '') {
    draft = null; skipOpen = false; pasted = text;
    if (text) read(text); else showPaste();
  }
  return { openPaste, open: (id, { have: haveIds = [] } = {}) => showRecipe(id, haveIds), hits, tiles };
}
