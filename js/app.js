// Padvinker - schermen. Stap 2: Samenstellen (lokaal opgeslagen).
import { KEY, IS_TEST } from './env.js';
import { VERSION, NEWS, newsSince, olderNews } from './version.js';
import { showFullPage } from './fullpage.js';
import { createWakeLock } from './wakelock.js';
import { maybeShowReward } from './reward.js';
import { ask, askSave, tell } from './ask.js';
import * as m from './model.js';
import { CATALOG, catalogItem, catalogMatch, matchedAlias, catalogCat, searchCatalog, defaultQty, autoCat } from './catalog.js';
import { category, categoryByText, OTHER, CATEGORIES, GROUPS } from './categories.js';
import { searchAll, filterByCat, groupOf, countGroups, countCats, filterByGroup, inGroup, filterOwn } from './search.js';
import { GROUP_ICONS } from './group-icons.js';
import { gidsPlaatje } from './gids-plaatjes.js';
import { GIDS } from './gids.js';
import { pickCategory } from './ui-category.js';
import { pickLike } from './ui-like.js';
import { catChip, spotText, labelLine } from './ui-labels.js';
import { initStores } from './ui-stores.js';
import { initSettings } from './ui-settings.js';
import { initAdmin } from './ui-admin.js';
import { initRecipes } from './ui-recipes.js';
import { pickProduct } from './ui-merge.js';
import { sumQty } from './qty.js';
import { isHome, looksLikeRecipe } from './recipe.js';
import { suggestion, tipLimit } from './stock.js';
import { createSync, supabaseAdapter } from './sync.js';
import { getBackend } from './settings.js';
import { initOnboarding, onInstallAvailable, promptInstall } from './onboarding.js';
import { createPhotos, supabasePhotos } from './photos.js';
import { fotoTelling, fotoMapVol } from './account.js';
import { parsePages, parseLine } from './import.js';
import { matchRow, searchKnown, candidates, vegaExtra, doubtOf } from './match.js';
import { loadState, saveState, getImage, putImage, deleteImage, resizeImage } from './store-local.js';
import { withoutBlackEdge } from './photo-bg.js';

const $ = (sel) => document.querySelector(sel);

// Testsite: oranje strook in de kopbalk, zodat je nooit twijfelt of je in de
// echte app zit. Op de echte site is IS_TEST false (zie env.js).
if (IS_TEST) {
  document.body.classList.add('is-test');
  document.querySelector('.topbar').append(Object.assign(document.createElement('div'), { className: 'test-strip', textContent: 'TEST – UI volledig anders' }));
}
// Opgeslagen data kan van een oudere versie zijn (schema 1): bij het laden omzetten,
// en koppelen aan de Productgids (GIDS, zie migrateGids in model.js).
// Lukt het niet om de gegevens op dit toestel te openen (iPhone: IndexedDB reageert
// soms niet, zie store-local.js), dan een duidelijke melding en NIET verder
// starten: met een lege lijst verder zou bij het eerste bewaren de echte lijst
// overschrijven. "Opnieuw proberen" laadt de pagina opnieuw.
function showStartError() {
  const box = document.createElement('div');
  box.className = 'start-error';
  box.setAttribute('role', 'alert');
  const p = document.createElement('p');
  p.textContent = 'Padvinker kan je gegevens op dit toestel niet openen. Sluit de app helemaal af en open hem opnieuw. Je gegevens blijven bewaard.';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'primary'; btn.textContent = 'Opnieuw proberen';
  btn.addEventListener('click', () => location.reload());
  box.append(p, btn);
  document.body.append(box);
}
let loaded;
try {
  loaded = await loadState();
} catch (err) {
  showStartError();
  throw err;
}
let state = m.normalizeState(loaded, catalogCat, GIDS);
m.cleanLoose(state); // losse items uit een recept die nergens meer bij horen

// ---------- Opslaan (kort vertraagd) ----------
// scheduleSave: alleen bewaren (de focus blijft waar hij is);
// changed: bewaren en het scherm opnieuw opbouwen.
let saveTimer = null;
let sync = null; // gedeelde lijst (zie "Delen met het gezin")
function saveLocal() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveState(state), 300);
}
function scheduleSave() {
  saveLocal();
  if (sync) sync.localChanged();
}
function changed() {
  scheduleSave();
  render();
}
// Recepten: tegels en venster (ui-recipes.js). getState, want state wordt bij sync vervangen.
const recipes = initRecipes({ getState: () => state, changed, save: scheduleSave, showToast: (...args) => showToast(...args) });
window.addEventListener('pagehide', () => { clearTimeout(saveTimer); saveState(state); });

// ---------- DOM-hulpje (tekst altijd via textContent) ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) el.append(c);
  return el;
}

// ---------- Foto's ----------
// Lokaal bewaard; gekoppeld en ingelogd ook gedeeld via Supabase (photos.js).
const photos = createPhotos({ local: { getImage, putImage, deleteImage }, remote: supabasePhotos() });
const urlCache = new Map();
async function imageUrl(id) {
  if (!id) return null;
  if (!urlCache.has(id)) {
    const blob = await photos.get(id);
    if (!blob) return null;            // (nog) niet beschikbaar: later opnieuw proberen
    const shown = await withoutBlackEdge(blob); // oude foto's: zwarte rand wit (alleen bij het tonen)
    if (!urlCache.has(id)) urlCache.set(id, URL.createObjectURL(shown));
  }
  return urlCache.get(id);
}
function thumb(imageId) {
  const img = h('img', { class: 'thumb', alt: '', hidden: true });
  imageUrl(imageId).then((url) => {
    if (!url) return;
    img.src = url;
    img.hidden = false;
    img.addEventListener('click', () => openBigPhoto(url, true));
  });
  return img;
}
// Potlood: het product wijzigen (naam, plek, soort, foto). Overal dezelfde knop;
// tikken op de rij zelf blijft kiezen of afvinken.
function editBtn(productId, name) {
  return h('button', {
    type: 'button', class: 'icon-btn edit-btn', title: 'Wijzigen', 'aria-label': `${name} wijzigen`,
    onclick: (e) => { e.stopPropagation(); editProduct(productId); },
  }, '✎\uFE0E');
}
// Klik of toets binnen een rij die niet voor de rij zelf bedoeld is (foto, potlood).
const notForRow = (e) => !!e.target.closest('.thumb, .edit-btn, .cat-chip');


// Foto of plaatje groot tonen: één functie voor tegels, lijstje, Wijzigen en Eigen producten.
// src = adres van het plaatje; own = true bij een eigen foto (zo groot als het scherm),
// false bij een gidsplaatje (doorzichtig, 256 px: op een wit kaartje, zie .photo-dialog.gids).
function openBigPhoto(src, own) {
  $('#photo-dialog').classList.toggle('gids', !own);
  $('#photo-big').src = src;
  $('#photo-dialog').showModal();
}
// Foto sluiten: tikken waar dan ook (de foto vult het scherm).
$('#photo-dialog').addEventListener('click', (e) => e.currentTarget.close());

// Tegels (Lijst maken en Winkelen) en regels van het lijstje: een tik op de foto of het
// gidsplaatje toont het groot, in plaats van de gewone actie (kiezen of afvinken). Ernaast
// tikken doet de gewone actie wel. Sinds 1.17.0 ook voor gidsplaatjes en in het lijstje.
// Het ✓ op de foto telt niet als foto; een plaatje dat (nog) niet geladen is ook niet.
// Eigen foto = <img data-own="1"> (gezet bij het laden in de tegel of regel).
// Geeft true als de foto geopend is (dan doet de tegel of regel verder niets).
function openTilePhoto(e) {
  if (e.target.closest('.tile-check')) return false;
  const im = e.target.closest('.tile-photo-wrap, .line-photo')?.querySelector('img');
  if (!im?.naturalWidth) return false; // leeg, of niet op te halen (geen internet)
  openBigPhoto(im.src, im.dataset.own === '1');
  return true;
}

// Venster: een tik naast het venster (op de achtergrond) roept onOutside aan.
// Alleen klikken op de dialoog zelf tellen: keuzelijsten en knoppen erin niet.
// De tik moet ook buiten het venster BEGONNEN zijn (pointerdown). Anders kan dit
// gebeuren: je tikt op Bewaren, het naamveld verliest de focus, het venster
// wordt korter, en de click valt daarna net buiten het venster. Dat telde eerst
// als "naast getikt" (met de vraag "Wijzigingen bewaren?").
function closeOnBackdrop(dialog, onOutside = () => dialog.close()) {
  const outside = (e) => {
    const r = dialog.getBoundingClientRect();
    return !(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
  };
  let downOutside = false;
  dialog.addEventListener('pointerdown', (e) => { downOutside = e.target === dialog && outside(e); });
  dialog.addEventListener('click', (e) => {
    const started = downOutside; downOutside = false;
    if (e.target !== dialog || !started) return;
    if (outside(e)) onOutside();
  });
}

// ---------- Schermen ----------
let currentView = 'compose';
const THEME_COLOR = { compose: '#6B2D6F', shop: '#3A6B1E', settings: '#2F5D7C' };
function showView(name) {
  currentView = name;
  document.body.dataset.view = name; // kleur en tint per scherm (styles.css)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[name] || THEME_COLOR.compose);
  // Kopbalk: één ronde wisselknop (#nav-pill) naast ⚙. Op Zoeken "Winkelen (n)" (groen),
  // in Winkelen "Lijst maken" (paars). In Instellingen is ⚙ weg en staat er "‹ Terug"
  // (naar waar je vandaan kwam); de wisselknop is daar ook weg.
  const inSettings = name === 'settings';
  $('#nav-pill').hidden = inSettings;
  $('#nav-pill').classList.toggle('to-search', name === 'shop');
  $('#nav-pill-text').textContent = name === 'shop' ? 'Lijst maken' : 'Winkelen';
  $('#settings-open').hidden = inSettings;
  $('#settings-back').hidden = !inSettings;
  if (name !== 'settings') $('#settings-home').hidden = true; // alleen op een onderdeel van Instellingen
  updateSwitchRow();
  document.body.classList.remove('has-bottom-bar'); // renderShop zet hem weer aan in Winkelen
  setMini(false); // ingeschoven minilijst dicht bij elk ander scherm
  storeMenuOpen = false; // winkellijstje dicht
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== `view-${name}`;
  // Terug in Winkelen met nog iets in je mandje: hetzelfde bezoek gaat door (ook de plek waar je stond).
  if (name === 'shop') {
    if (visit && visit.storeId === shopStoreId() && basketItems().length) Object.assign(visit, { moving: null, routeForm: null });
    else startShopVisit();
  }
  render();
  if (name === 'settings') {
    showSettingsPage(null); // altijd eerst het overzicht met tegels
    settings.render(); // account en gezin: alleen bij openen (vraagt het netwerk)
    checkVersion(); // nieuwe versie? dan wordt de pil onderaan groen
  }
}
// De rij onder de kopbalk (winkelkeuze, "‹ Instellingen") is er alleen in Winkelen en op
// een onderdeel van Instellingen; in het overzicht van Instellingen zou hij leeg zijn.
function updateSwitchRow() {
  $('#view-switch').hidden = currentView === 'compose' || (currentView === 'settings' && $('#settings-home').hidden);
}
$('#nav-pill').addEventListener('click', () => (currentView === 'shop' ? leaveShop() : showView('shop')));
$('#settings-back').addEventListener('click', () => showView(viewBeforeSettings));

const stores = initStores({ getState: () => state, h, changed, getStoreId: () => shopStoreId(), setStoreId: (id) => setStoreId(id) });

// ---------- Instellingen (⚙) ----------
let viewBeforeSettings = 'compose';
const settings = initSettings({ expand: (sel) => openBox(sel) });
const admin = initAdmin();   // tegel 🏘 Gezinnen (beheerder van de Padvinker-opslag)

// Instellingen: een overzicht met tegels (#settings-tiles); tik = dat onderdeel
// (.settings-group met data-page) als eigen scherm, met "‹ Instellingen" erboven.
// page: null = overzicht, of 'stores' | 'products' | 'copy' | 'family'.
// In het overzicht staan ook Installeren, de handleiding en de versie.
function showSettingsPage(page) {
  const view = $('#view-settings');
  view.classList.toggle('on-page', !!page);
  for (const g of view.querySelectorAll('.settings-group')) g.classList.toggle('current', g.dataset.page === page);
  $('#settings-home').hidden = !page;
  updateSwitchRow();
  window.scrollTo(0, 0);
}
for (const t of document.querySelectorAll('.settings-tile')) t.addEventListener('click', () => showSettingsPage(t.dataset.page));
$('#settings-home').addEventListener('click', () => showSettingsPage(null));
$('#settings-open').addEventListener('click', () => {
  if (currentView !== 'settings') viewBeforeSettings = currentView;
  showView('settings');
});

// ---------- Delen met het gezin (Supabase) ----------
const adapter = supabaseAdapter();
// Komt er een nieuwe versie binnen terwijl je iets typt, dan wacht het
// scherm met bijwerken tot je klaar bent (anders verspringt je invoer).
let renderWhenIdle = false;
function busyTyping() {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')
    && a.id !== 'q' && !a.closest('dialog') && !a.closest('#group-family');
}
document.addEventListener('focusout', () => setTimeout(() => {
  if (renderWhenIdle && !busyTyping()) { renderWhenIdle = false; render(); }
}, 0));
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const few = (names) => names.slice(0, 4).join(', ') + (names.length > 4 ? ', …' : '');
function askChoice(only = { products: [], stores: [], recipes: [] }) {
  const parts = [];
  if (only.products.length) parts.push(`${count(only.products.length, 'artikel', 'artikelen')} (${few(only.products)})`);
  if (only.stores.length) parts.push(`${count(only.stores.length, 'winkel', 'winkels')} (${few(only.stores)})`);
  if (only.recipes?.length) parts.push(`${count(only.recipes.length, 'recept', 'recepten')} (${few(only.recipes)})`);
  $('#sync-only').textContent = parts.length
    ? `Alleen op dit apparaat: ${parts.join(' en ')}.`
    : 'Alles op dit apparaat staat ook al in de gedeelde lijst.';
  return new Promise((resolve) => {
    const dlg = $('#sync-choice');
    const done = (choice) => { dlg.close(); resolve(choice); };
    $('#choice-merge').onclick = () => done('merge');
    $('#choice-remote').onclick = () => done('remote');
    dlg.oncancel = (e) => e.preventDefault();
    dlg.showModal();
  });
}
// Bolletje bij ⚙: pulseert tijdens verbinden/bijwerken (met de kleur van de vorige
// keer), daarna limoen = bijgewerkt, grijs = offline/niet ingelogd, rood = probleem.
// Zonder gedeelde lijst (niet gekoppeld) geen bolletje.
function showSyncStatus(st) {
  if (st.kind === 'ok') photos.uploadExisting(state);   // foto-wachtrij afwerken
  // De gedeelde lijst is van een nieuwere versie (sync.js stuurt dan niets):
  // meteen kijken naar de update en die aanbieden (rood bolletje, groene pil).
  if (st.kind === 'update') checkVersion().then(() => { offerUpdate(); updateMsg(st.message, 'error'); });
  const dot = $('#sync-dot');
  if (st.kind === 'bezig') {
    dot.hidden = !getBackend();
    dot.classList.add('bezig');
  } else {
    dot.hidden = st.kind === 'uit';
    dot.className = `sync-dot ${st.kind}`;
  }
  settings.syncStatus(st);
  admin.update();   // tegel 🏘 Gezinnen alleen voor de beheerder
}
// Bij het opstarten meteen tonen dat we verbinden (de app zelf wacht er niet op).
if (getBackend()) { $('#sync-dot').hidden = false; $('#sync-dot').classList.add('bezig'); }
sync = createSync({
  adapter,
  getState: () => state,
  setState: (s) => {
    state = s;
    saveLocal();
    if (busyTyping()) renderWhenIdle = true;
    else render();
  },
  onStatus: showSyncStatus,
  askChoice,
});
settings.onAccountChange(() => { adapter.reset(); sync.restart(); });
settings.onSyncNow(() => sync.syncNow());
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync.syncNow(); });
window.addEventListener('online', () => sync.syncNow());

// ---------- Winkel: lijst op routevolgorde ----------
const STORE_KEY = `${KEY}storeId`;
let visit = null;

function shopStoreId() {
  const list = m.listStores(state);
  const saved = localStorage.getItem(STORE_KEY);
  return list.some((s) => s.id === saved) ? saved : list[0]?.id || null;
}

// Een bezoek = waar je nu mee bezig bent in Winkelen; het begint bij het openen van
// Winkelen of bij een andere winkel. Wat je pakte (volgorde en plek) staat niet hier maar
// op de lijstregels zelf (m.setChecked); dat wordt pas verwerkt bij Klaar.
// Velden: storeId, spotIndex (plek waar je nu staat, bij Route vastleggen), routeForm
// (invulveld bij de plekken: null, 'new' of 'rename'), moving (geselecteerde items bij
// Verplaatsen, anders null) en asked (bij verlaten al gevraagd of je klaar bent).
const basketItems = () => m.listItems(state).filter((i) => i.checked);

// Wat er op dit toestel is afgevinkt (id's van lijstregels, laatste achteraan), voor de
// huidige plek in Winkelen. Alleen dit toestel: een gezinslid dat meewinkelt, verschuift
// jouw plek dus niet. Na het opnieuw openen van de app beginnen we met het nieuwste in het
// mandje (startShopVisit). Uitgevinkt = telt niet meer, dan geldt het product daarvóór.
let myPicks = [];
function lastPicked() {
  const inBasketNow = new Map(basketItems().map((i) => [i.id, i]));
  return inBasketNow.get(myPicks.findLast((id) => inBasketNow.has(id))) || null;
}
function startShopVisit() {
  const id = shopStoreId();
  if (!lastPicked()) {
    const newest = basketItems().sort((a, b) => (b.checkedAt || 0) - (a.checkedAt || 0))[0];
    myPicks = newest ? [newest.id] : [];
  }
  const open = m.listItems(state).filter((i) => !i.checked).length;
  visit = id ? { storeId: id, spotIndex: 0, routeForm: null, moving: null, asked: false } : null;
  // Eerste bezoek aan een winkel zonder plekken: vragen of je de route wilt vastleggen.
  const store = id && state.stores[id];
  if (store && !store.spots.length && open && !localStorage.getItem(ASKED_KEY + id)) {
    localStorage.setItem(ASKED_KEY + id, '1');
    askRoute(store);
  }
}

// De vraag bij het eerste bezoek. Esc of ernaast tikken telt als nee.
async function askRoute(store) {
  const yes = await ask({
    title: `Route vastleggen in ${store.name}?`,
    text: 'Tik in de winkel aan bij welke plek je staat, zoals een gangpad, de kassa of de slagerij. Vink dan af wat je daar pakt: zo onthoudt Padvinker waar het ligt.',
    yes: 'Ja, route vastleggen', no: 'Nee, alleen de volgorde leren',
  });
  if (yes && visit?.storeId === store.id) { setSpotMode(true); render(); } // het scherm stond er al: opnieuw tekenen
}

// ---------- Route vastleggen (manier B) ----------
// Aan of uit per winkel (per apparaat onthouden). Bovenaan staan alle plekken
// als knopjes in routevolgorde; de aangetikte is waar je staat (visit.spotIndex).
// toggleInShop zet die plek bij wat je afvinkt; bij Klaar wordt hij bewaard. "+ Nieuwe plek"
// voegt een plek toe direct na de plek waar je stond (m.addSpotAfter); nog eens
// tikken op de gekozen plek = naam aanpassen. Bij "Klaar met boodschappen" volgt
// een samenvatting per plek, waarin je kunt uitvinken wat niet klopt.
const SPOTMODE_KEY = `${KEY}spotMode.`;
const ASKED_KEY = `${KEY}askedSpots.`;
const spotMode = () => !!visit && localStorage.getItem(SPOTMODE_KEY + visit.storeId) === '1';
const curSpot = () => (spotMode() ? state.stores[visit.storeId]?.spots[visit.spotIndex] || null : null);

function setSpotMode(on) {
  if (!visit) return;
  localStorage.setItem(SPOTMODE_KEY + visit.storeId, on ? '1' : '0');
  // visit.spotIndex blijft staan: klap je in en weer open, dan sta je nog op dezelfde plek.
  // Nog geen plekken: meteen het invulveld voor de eerste plek.
  visit.routeForm = on && !state.stores[visit.storeId].spots.length ? 'new' : null;
}

// Uitleg (ⓘ): één sheet in index.html (#help-sheet), te openen in Wijzigen en
// In de winkel. Ook bovenop een open dialog: showModal stapelt.
const helpSheet = $('#help-sheet');
for (const b of document.querySelectorAll('[data-help]')) b.addEventListener('click', () => helpSheet.showModal());
helpSheet.querySelector('.help-close').addEventListener('click', () => helpSheet.close());
helpSheet.addEventListener('click', (e) => { if (e.target === helpSheet) helpSheet.close(); });
// "Klopt de volgorde niet?" in de uitleg: eerst de uitleg sluiten, en staat Wijzigen
// eronder open, ook dat (guideFromEdit, met de bewaren-vraag); dan de handleiding.
$('#help-order').addEventListener('click', () => {
  helpSheet.close();
  if (dlg.open) guideFromEdit();
  else openGuide('#klopt-niet');
});

// Balk "Route vastleggen" tekenen: plekken als knopjes, het invulveld (nieuw of
// hernoemen), stap 2 met de naam van de plek, en de uitleg zolang je in dit
// bezoek nog niets hebt afgevinkt.
function renderSpotBar(storeId) {
  const on = !!storeId && spotMode();
  // De regel "📍 Route vastleggen" blijft altijd staan: een tik klapt het kader open
  // (vastleggen aan) of weer dicht (uit). Het pijltje ▸/▾ volgt aria-expanded (styles.css).
  $('#shop-tools').hidden = !storeId;
  $('#spot-mode').setAttribute('aria-expanded', String(on));
  $('#spot-bar').hidden = !on;
  $('#spot-mini').hidden = !on;
  if (!on) return;
  const spots = state.stores[storeId].spots;
  visit.spotIndex = Math.max(0, Math.min(visit.spotIndex, spots.length - 1));
  const cur = curSpot();
  $('#route-empty').hidden = spots.length > 0;
  // De plekken staan in het losse paneel #spot-mini (één regel, blijft bovenaan
  // bij scrollen). Een tik die het invulveld opent, scrolt zo nodig eerst terug
  // naar Route vastleggen (openRouteForm).
  const chips = [
    ...spots.map((sp, i) => h('button', {
      type: 'button', class: i === visit.spotIndex ? 'chip on' : 'chip', 'aria-pressed': String(i === visit.spotIndex),
      title: i === visit.spotIndex ? 'Tik nog eens om de naam aan te passen' : null,
      onclick: () => {
        // Nog eens op de gekozen plek: naam aanpassen; anders: daar sta je nu.
        if (i === visit.spotIndex) visit.routeForm = visit.routeForm === 'rename' ? null : 'rename';
        else { visit.spotIndex = i; visit.routeForm = null; }
        render();
        if (visit.routeForm) openRouteForm();
      },
    }, sp.name)),
    h('button', { type: 'button', class: 'chip ghost route-add', 'aria-label': 'Nieuwe plek', onclick: () => {
      visit.routeForm = visit.routeForm === 'new' ? null : 'new';
      render();
      if (visit.routeForm) openRouteForm();
    } }, '+'),
  ];
  // "+" niet in de rij die opzij schuift, maar vast rechts (#mini-add).
  $('#mini-add').replaceChildren(chips.pop());
  $('#route-mini').replaceChildren(...chips);
  // Invulveld: nieuwe plek (leeg, Toevoegen) of naam aanpassen (ingevuld, Bewaren).
  const form = visit.routeForm;
  $('#route-form').hidden = !form;
  if (form && document.activeElement !== $('#route-name')) {
    $('#route-name').value = form === 'rename' ? cur?.name || '' : '';
  }
  $('#route-name').placeholder = 'Naam, bijv. Gangpad 4 of Kassa';
  $('#route-save').textContent = form === 'rename' ? 'Bewaren' : 'Toevoegen';
  $('#route-here').replaceChildren(...(cur
    ? ['2. Vink af wat je hier in je mandje doet. Padvinker onthoudt dat het op de plek ', h('b', {}, cur.name), ' ligt.']
    : []));
  $('#route-here').hidden = !cur;
  for (const el of document.querySelectorAll('#spot-bar .route-more')) el.hidden = basketItems().some((i) => i.spotId);
  showActiveSpot(); // gekozen plek in beeld in de rij, pijltjes bijwerken
}

// Invulveld openen (nieuwe plek of naam aanpassen). Staat Route vastleggen (met
// het invulveld) boven uit beeld, dan eerst rustig terugscrollen; daarna de cursor erin.
function openRouteForm() {
  const away = $('#spot-bar').getBoundingClientRect().top < $('.topbar').offsetHeight; // onder de vaste kopbalk = uit beeld
  if (away) $('#spot-bar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#route-name').focus({ preventScroll: away });
}

// In het plekkenpaneel staan de plekken op één regel: schuif de plek waar je nu
// staat in beeld, zo nodig midden in de rij (alleen zijwaarts, de pagina zelf
// scrolt niet mee). Daarna de pijltjes bijwerken.
function showActiveSpot() {
  const row = $('#route-mini');
  const on = row.querySelector('.chip.on');
  if (on) {
    const left = on.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + on.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = Math.max(0, left - (row.clientWidth - on.offsetWidth) / 2);
    }
  }
  updateMiniArrows();
}

// Pijltjes en vervaging in de mini-balk: ‹ alleen als er links nog plekken zijn,
// › alleen als er rechts nog zijn. De rand van de rij vervaagt aan die kant
// (fade-l / fade-r, zie styles.css), zodat je ziet dat er meer is.
function updateMiniArrows() {
  const row = $('#route-mini');
  const left = row.scrollLeft > 2;
  const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 2;
  $('#mini-prev').classList.toggle('off', !left);
  $('#mini-next').classList.toggle('off', !right);
  row.classList.toggle('fade-l', left);
  row.classList.toggle('fade-r', right);
}
// Tik op ‹ of ›: een flink stuk (70% van de rij) opschuiven.
for (const [id, dir] of [['#mini-prev', -1], ['#mini-next', 1]]) {
  $(id).addEventListener('click', () => {
    const row = $('#route-mini');
    row.scrollBy({ left: dir * row.clientWidth * 0.7, behavior: 'smooth' });
  });
}
$('#route-mini').addEventListener('scroll', updateMiniArrows, { passive: true });
// Muiswiel (pc): op en neer draaien schuift de rij opzij.
$('#route-mini').addEventListener('wheel', (e) => {
  const row = e.currentTarget;
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || row.scrollWidth <= row.clientWidth) return;
  row.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });
window.addEventListener('resize', updateMiniArrows);
$('#spot-mode').addEventListener('click', () => { setSpotMode(!spotMode()); changed(); });
// Toevoegen: nieuwe plek direct na de huidige (leeg = "Plek N"), en daar sta je
// dan. Bewaren: de gekozen plek krijgt de nieuwe naam.
$('#route-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!visit) return;
  const store = state.stores[visit.storeId];
  const name = $('#route-name').value.trim();
  if (visit.routeForm === 'rename') {
    const sp = curSpot();
    if (sp && name) m.renameSpot(state, store.id, sp.id, name);
  } else {
    const at = store.spots.length ? visit.spotIndex : -1;
    m.addSpotAfter(state, store.id, name || `Plek ${store.spots.length + 1}`, at);
    visit.spotIndex = at + 1;
  }
  visit.routeForm = null;
  $('#route-name').blur();
  changed();
});
$('#route-cancel').addEventListener('click', () => { if (visit) { visit.routeForm = null; render(); } });

// Verplaatsen: geselecteerde items uit het mandje naar een andere plek
// (bij Klaar wordt dat de eigen plek van het product).
function moveSelected(targetId) {
  m.movePicked(state, visit.moving, visit.storeId, targetId);
  visit.moving = null;
  changed();
}
// Verplaatsen opent het mandje als het dichtgeklapt is: je moet er producten in aantikken.
$('#move-start').addEventListener('click', () => { if (visit) { visit.moving = new Set(); openBox('#basket-wrap'); render(); } });
$('#move-cancel').addEventListener('click', () => { if (visit) { visit.moving = null; render(); } });
$('#move-go').addEventListener('click', () => {
  if (visit?.moving?.size && $('#move-to').value) moveSelected($('#move-to').value);
});
function renderMoveBar(storeId, basketCount) {
  const store = storeId && state.stores[storeId];
  const moving = !!visit?.moving;
  $('#move-start').hidden = moving || !store || !store.spots.length || !basketCount;
  $('#move-bar').hidden = !moving;
  if (!moving) return;
  const keep = $('#move-to').value;
  $('#move-to').replaceChildren(...store.spots.map((sp) => h('option', { value: sp.id }, sp.name)));
  if (store.spots.some((sp) => sp.id === keep)) $('#move-to').value = keep;
  $('#move-go').textContent = `Verplaatsen (${visit.moving.size})`;
  $('#move-go').disabled = !visit.moving.size;
}

// Eén gekozen winkel voor de hele app (per apparaat onthouden): de winkellijst,
// de gangpadvolgorde en wat je in Instellingen bewerkt.
function setStoreId(id) {
  if (!id || id === shopStoreId()) { render(); return; }
  localStorage.setItem(STORE_KEY, id);
  if (currentView === 'shop') startShopVisit();
  render();
}

// ---------- Eerst een winkel ----------
// Zonder winkel kan Padvinker de lijst niet op routevolgorde zetten. Zolang er
// geen winkel is, tonen Boodschappenlijst en In de winkel alleen de kaart
// "Eerst je winkel" (storeFirstCard); de rest is verborgen via body.no-store
// (styles.css, gezet in render). De wizard heeft dezelfde vraag als eigen stap
// (onboarding.js, stap "store"). Met een koppeling staat er een zin bij dat de
// winkel ook bij de rest van het gezin komt.
const hasStore = () => m.listStores(state).length > 0;
function addFirstStore(name) {
  const s = m.addStore(state, name);
  localStorage.setItem(STORE_KEY, s.id);
  if (currentView === 'shop') startShopVisit();
  changed();
}
function storeFirstCard() {
  const input = h('input', {
    autocapitalize: 'sentences', autocomplete: 'off', enterkeyhint: 'done',
    placeholder: 'Bijv. Jumbo', 'aria-label': 'Naam van je winkel',
  });
  const form = h('form', {
    class: 'inline-form', onsubmit: (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      input.value = '';
      addFirstStore(name);
    },
  }, input, h('button', { class: 'primary' }, 'Toevoegen'));
  return h('section', { class: 'panel fixed store-first' },
    h('h2', { class: 'panel-title' }, 'Eerst je winkel'),
    h('p', {}, 'Padvinker zet je boodschappenlijst op volgorde van je route door de winkel. Daarvoor moet hij eerst weten in welke winkel je je boodschappen doet.'),
    form,
    h('p', { class: 'hint' }, 'Doe je boodschappen in meer winkels? Die voeg je later toe bij ⚙ → Winkels en plekken. Plekken, zoals gangpaden, hoeven nu nog niet: die leg je vast als je in de winkel bent.'),
    h('p', { class: 'hint store-first-family' }, 'De winkel komt ook bij de rest van je gezin.'));
}
$('#view-compose').prepend(storeFirstCard());
$('#view-shop').prepend(storeFirstCard());
// Klasse no-store en de gezinszin bijwerken (bij elke render).
function renderStoreFirst() {
  document.body.classList.toggle('no-store', !hasStore());
  for (const p of document.querySelectorAll('.store-first-family')) p.hidden = !getBackend();
}

// Rij winkelknopjes ("Winkel: [AH] [Jumbo]"), zelfde als in Instellingen.
// Winkelkeuze in Winkelen: één groene knop "Jumbo ▾" in de rij onder de kopbalk.
// Een tik opent een lijstje met je winkels (de huidige met ✓); kiezen = setStoreId.
// Tik ernaast, Escape of een ander scherm sluit het lijstje (storeMenuOpen).
let storeMenuOpen = false;
function renderStoreBar(el) {
  const list = m.listStores(state);
  const cur = shopStoreId();
  el.hidden = !list.length;
  if (!list.length) { storeMenuOpen = false; el.replaceChildren(); return; }
  const opt = (s) => h('li', {}, h('button', {
    type: 'button', class: s.id === cur ? 'store-opt on' : 'store-opt', role: 'option', 'aria-selected': String(s.id === cur),
    onclick: () => { storeMenuOpen = false; setStoreId(s.id); },
  }, h('span', { class: 'store-opt-check', 'aria-hidden': 'true' }, s.id === cur ? '✓' : ''), s.name));
  // .filter(Boolean): replaceChildren zou een dicht lijstje (null) als tekst "null" tonen.
  el.replaceChildren(...[
    h('button', {
      type: 'button', class: 'store-btn', 'aria-haspopup': 'listbox', 'aria-expanded': String(storeMenuOpen),
      'aria-label': 'Winkel kiezen',
      onclick: () => { storeMenuOpen = !storeMenuOpen; renderStoreBar(el); },
    }, h('span', { class: 'store-btn-name' }, list.find((s) => s.id === cur)?.name || 'Winkel'),
    h('span', { class: 'store-btn-caret', 'aria-hidden': 'true' }, '▾')),
    storeMenuOpen ? h('ul', { class: 'store-menu', role: 'listbox', 'aria-label': 'Winkel kiezen' }, ...list.map(opt)) : null,
  ].filter(Boolean));
}
function closeStoreMenu() {
  if (!storeMenuOpen) return;
  storeMenuOpen = false;
  renderStoreBar($('#shop-stores'));
}
// composedPath: de knop is na de tik al opnieuw getekend (losgekoppeld), het pad niet.
document.addEventListener('click', (e) => { if (!e.composedPath().some((n) => n.id === 'shop-stores')) closeStoreMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeStoreMenu(); });

// Klaar met boodschappen (#finish in index.html, 1.18.0): één rustig scherm met één vraag,
// of je ongeveer in de looproute afvinkte. Pas hierna worden volgorde, plekken en
// "× gekocht" verwerkt (m.finishShopping). Vastgelegde plekken staan ingeklapt eronder.
// inShop = geopend vanuit Winkelen: dan ook tonen wat je niet haalde.
// leaving = geopend door een tik op Lijst maken: de knop om niet af te ronden zegt dan waar je
// heen gaat. Anders blijf je waar je bent en heet hij Nog bezig (1.19.2).
// Geeft { learn, skipSpots }, 'busy' (Nog bezig / Later afronden) of null (Esc of ernaast getikt).
function askFinish(inShop, leaving) {
  const dlg = $('#finish');
  const items = m.listItems(state);
  const got = items.filter((i) => i.checked);
  const left = items.filter((i) => !i.checked);
  const names = left.slice(0, 5).map((i) => i.product.name).join(', ') + (left.length > 5 ? ', …' : '');
  $('#finish-got').textContent = `${count(got.length, 'product', 'producten')} in je mandje.`;
  $('#finish-left').hidden = !inShop || !left.length;
  $('#finish-left').textContent = `${left.length} niet gehaald: ${names}. ${left.length === 1 ? 'Dat blijft' : 'Die blijven'} op je lijst.`;
  // Eén product zegt niets over de volgorde: dan geen vraag, alleen "Klaar".
  const ask = got.filter((i) => i.learn).length > 1;
  $('#finish-ask').hidden = !ask;
  $('#finish-no').hidden = !ask;
  $('#finish-busy').textContent = leaving ? 'Later afronden, naar Lijst maken' : 'Nog bezig';
  $('#finish-yes').textContent = ask ? 'Ja, onthoud de volgorde' : 'Klaar';
  // Vastgelegde plekken, per winkel en plek, met een vinkje per product.
  const groups = m.listStores(state).flatMap((s) => s.spots.map((sp) => [sp, got.filter((i) => i.storeId === s.id && i.spotId === sp.id)])).filter(([, is]) => is.length);
  $('#finish-places').hidden = !groups.length;
  $('#finish-places').open = false;
  $('#finish-places-n').textContent = `(${groups.reduce((n, [, is]) => n + is.length, 0)})`;
  $('#visit-list').replaceChildren(...groups.map(([sp, is]) => h('section', { class: 'visit-group' },
    h('h3', { class: 'visit-spot' }, h('span', { class: 'spot-text' }, sp.name), ` (${is.length})`),
    h('ul', {}, ...is.map((i) => h('li', {}, h('label', { class: 'visit-item' },
      h('input', { type: 'checkbox', checked: true, 'data-id': i.productId }),
      h('span', {}, i.product.name))))))));
  return new Promise((resolve) => {
    const ctl = new AbortController(); // haalt alle luisteraars hieronder in één keer weg
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal: ctl.signal });
    const finish = (value) => { ctl.abort(); if (dlg.open) dlg.close(); resolve(value); };
    const skipSpots = () => new Set([...$('#visit-list').querySelectorAll('input:not(:checked)')].map((b) => b.dataset.id));
    on($('#finish-yes'), 'click', () => finish({ learn: true, skipSpots: skipSpots() }));
    on($('#finish-no'), 'click', () => finish({ learn: false }));
    on($('#finish-busy'), 'click', () => finish('busy'));
    on(dlg, 'cancel', (e) => { e.preventDefault(); finish(null); });
    on(dlg, 'click', (e) => { if (e.target === dlg) finish(null); });
    dlg.showModal();
    $('#finish-yes').focus();
  });
}

// Vragen en verwerken. Geeft 'done', 'busy' of null (zie askFinish).
async function finishFlow(inShop, leaving = false) {
  const answer = await askFinish(inShop, leaving);
  if (!answer || answer === 'busy') return answer;
  const got = basketItems();
  const storeId = got.at(-1)?.storeId || shopStoreId();
  const rec = m.finishShopping(state, answer);
  visit = null;
  if (currentView === 'shop') startShopVisit();
  changed();
  // Beloning (1.13.0, reward.js): 1e en 3e keer "Klaar" in deze winkel een schermvullende
  // pagina. Alleen als er een volgorde geleerd is, en ná het verwerken (learnedNow).
  if (answer.learn && got.filter((i) => i.learn).length > 1) await maybeShowReward({
    KEY, state, storeId, storeName: state.stores[storeId]?.name || 'je winkel',
    checked: got.length,
    learnedNow: storeId ? m.learnedCount(state, storeId) : 0,
    openGuide: (hash) => openGuide(hash),
  });
  showToast('Boodschappen afgerond.', 'Terugzetten', () => { m.undoFinish(state, rec); changed(); });
  return 'done';
}
$('#shop-done').addEventListener('click', () => finishFlow(true));

// Van Winkelen naar Lijst maken met iets in je mandje: vragen of je klaar bent, één keer per
// bezoek. Later afronden = gewoon door naar Lijst maken; Esc of ernaast tikken = blijven.
// Naar Instellingen (⚙) vraagt hij niets: Terug brengt je daar altijd weer in Winkelen.
async function leaveShop() {
  if (visit && !visit.asked && basketItems().length) {
    const answer = await finishFlow(true, true);
    if (!answer) return;
    if (visit) visit.asked = true;
  }
  showView('compose');
}

function toggleInShop(item) {
  // Verplaatsen: een tik selecteert (alleen in het mandje).
  if (visit?.moving) {
    if (item.checked) { visit.moving.has(item.id) ? visit.moving.delete(item.id) : visit.moving.add(item.id); render(); }
    return;
  }
  const nowChecked = !item.checked;
  if (nowChecked && visit && visit.storeId !== shopStoreId()) startShopVisit();
  m.setChecked(state, item.id, nowChecked, Date.now(), { storeId: visit?.storeId || shopStoreId(), spotId: curSpot()?.id || null });
  if (nowChecked) myPicks = [...myPicks.filter((id) => id !== item.id), item.id];
  changed();
}

// Plaatje uit de productgids als terugval voor een tegel zonder eigen foto.
// p = product of artikel ({ name, like? }). Een eigen foto (imageId) gaat altijd voor.
// Het plaatje is doorzichtig en staat in .gids (object-fit: contain), niet bijgesneden.
// Laadt het niet (offline, nog niet in de cache), dan blijft de tegel gewoon zonder foto.
function gidsFoto(p, img, photo, tile) {
  // Gidsproduct: plaatje van zijn gidsartikel (ook met een eigen omschrijving); eigen
  // product: op naam, anders van waar het op lijkt.
  const src = (p.gid && gidsPlaatje(p.gid)) || gidsPlaatje(p.name) || (p.like ? gidsPlaatje(p.like) : null);
  if (!src) return;
  img.onload = () => {
    photo.hidden = false; photo.classList.add('gids'); tile.classList.add('has-photo');
  };
  img.src = src;
}

// Karretje (1.20.0): handvat, mand en twee losse wielen, zelf getekend zodat het op elk
// toestel gelijk is en een kleur kan krijgen (--cart en --cart-line, styles.css).
// star = schittering op de hoek: '' (geen), klein (zilver) of groot (goud).
const cartSvg = (star) => '<svg viewBox="0 0 16 14"><path class="cart-body" d="M4 3.4h11.1l-1.5 5.1H5.3z"/><path class="cart-bar" d="M.9 1h2.2l2.2 7.5"/>'
  + '<circle cx="6.6" cy="12" r="1.35"/><circle cx="12.3" cy="12" r="1.35"/>'
  + (star ? `<path class="cart-star" d="${star}"/>` : '') + '</svg>';
// Tekening per trap van m.buyCarts: 1 gewoon, 2 brons, 3 zilver, 4 goud.
const CARTS = ['', cartSvg(''), cartSvg(''), cartSvg('M15-.6q.35 2.35 2.7 2.7-2.35.35-2.7 2.7-.35-2.35-2.7-2.7 2.35-.35 2.7-2.7z'),
  cartSvg('M15-3.4q.6 4.2 4.8 4.8-4.2.6-4.8 4.8-.6-4.2-4.8-4.8 4.2-.6 4.8-4.8z')];

// Eén karretje op een tegel, alleen op Lijst maken (niet in Winkelen): hoe vaak je dit koopt,
// vergeleken met de rest (m.buyCarts). Nooit gekocht = null. Eén in plaats van 1 tot 4 (v1.20.1,
// Erwin: rustiger). Geen sterren: die lezen als "een beter product".
// ranks = m.buyRanks(state), één keer berekend voor alle tegels.
function cartsEl(p, ranks) {
  const n = m.buyCarts(p.useCount, ranks);
  if (!n) return null;
  const el = h('span', { class: `tile-cart cart-${n}`, 'aria-hidden': 'true', title: `${p.useCount}× gekocht` });
  el.innerHTML = CARTS[n];
  return el;
}

// Weergave van Winkelen: 'list' (klassiek lijstje, standaard sinds 1.10.0) of 'tiles'
// (tegels). Onthouden op dit toestel (localStorage padvinker.shopView), dus ieder
// gezinslid kiest zelf; wie ooit bewust tegels koos, houdt tegels. De sortering
// (listSort) staat hier los van en geldt voor beide weergaven.
const SHOPVIEW_KEY = `${KEY}shopView`;
const shopView = () => (localStorage.getItem(SHOPVIEW_KEY) === 'tiles' ? 'tiles' : 'list');
for (const b of document.querySelectorAll('#shop-view button')) {
  b.addEventListener('click', () => { localStorage.setItem(SHOPVIEW_KEY, b.dataset.view); render(); });
}

// Scherm aan houden in Winkelen (wakelock.js, v1.20.1). De schakelaar staat bij ⚙ → Winkels en
// plekken; standaard aan, onthouden op dit toestel ('0' = uit). Kan het toestel dit niet, dan
// staat de schakelaar er niet. render() roept wake.update() aan.
const STAYON_KEY = `${KEY}stayOn`;
const wake = createWakeLock({ getState: () => ({
  enabled: localStorage.getItem(STAYON_KEY) !== '0',
  shopping: currentView === 'shop',
  left: m.listItems(state).filter((i) => !i.checked).length,
}) });
$('#stay-on-panel').hidden = !wake.supported;
$('#stay-on').checked = localStorage.getItem(STAYON_KEY) !== '0';
$('#stay-on').addEventListener('change', (e) => localStorage.setItem(STAYON_KEY, e.target.checked ? '1' : '0'));

// Gedeeld door tegel (shopRow) en regel (shopLine): de status en de attributen met wat
// een tik doet. Tik = in/uit je mandje; lang indrukken = Wijzigen (longPress, zelf koppelen).
// Verplaatsen (visit.moving): tik selecteert; gekozen = ✓ en een rand.
// cls = eigen klassen van de vorm. Een gok wordt niet meer getoond (1.12.0, Erwin).
function shopItemAttrs(item, cls) {
  const selecting = !!visit?.moving && item.checked;
  const picked = selecting && visit.moving.has(item.id);
  const showCheck = selecting ? picked : item.checked;
  return { showCheck, attrs: {
    class: `${cls} shop-row` + (item.checked ? ' checked' : '') + (showCheck ? ' on' : '') + (selecting ? ' selecting' : '') + (picked ? ' picked' : ''),
    role: 'button', tabindex: '0',
    'aria-pressed': String(selecting ? picked : item.checked),
    'aria-label': item.checked ? `${item.product.name} terug uit je mandje` : `${item.product.name} in je mandje`,
    onclick: (e) => {
      const el = e.currentTarget;
      if (el.dataset.long === '1') { el.dataset.long = ''; return; } // was lang indrukken
      if (!selecting && openTilePhoto(e)) return; // plaatje groot (niet tijdens Verplaatsen)
      toggleInShop(item);
    },
    onkeydown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleInShop(item); } },
  } };
}

// "net vastgelegd": in je mandje, met een plek die je in dit bezoek hebt aangegeven.
const justSetEl = (item) => (item.checked && item.spotId ? h('span', { class: 'tile-note' }, 'net vastgelegd') : null);

// Hoeveelheid in het lijstje: alleen een getal krijgt een × ("2" → "2×"), tekst zoals
// "500 gram" blijft gelijk. Alleen voor het tonen; het bewaarde gegeven wijzigt niet.
const lineQty = (qty) => (/^\d+$/.test(String(qty).trim()) ? `${String(qty).trim()}×` : qty);

// Boekje: deze hoeveelheid komt (deels) uit een recept.
function bookIcon() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="qty-book" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2-1.6-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .4-9 2zM12 6v14"/></svg>';
  return t.content.firstChild;
}
// De hoeveelheid in Winkelen, voor tegel en regel. cls = klassen van de pil, text = wat erin staat.
// Gewoon product: alleen tekst, een tik erop vinkt af (of niets als er geen hoeveelheid is).
// Doet er een recept mee (item.parts): boekje ervoor, en een tik opent Hoeveel, met daarin waar
// de hoeveelheid vandaan komt. De knop is groter dan de pil die je ziet, zodat je niet snel misgrijpt.
function shopQty(item, cls, text) {
  if (!item.parts) return item.qty ? h('span', { class: cls }, text) : null;
  const all = item.parts.every((p) => p.recipeId);
  return h('button', {
    type: 'button', class: 'qty-src',
    'aria-label': `Hoeveel ${item.product.name}${item.qty ? `: ${item.qty}` : ''}, ${all ? '' : 'deels '}uit een recept`,
    onclick: (e) => {
      e.stopPropagation(); // niet ook afvinken
      const row = e.currentTarget.closest('.shop-row');
      if (row.dataset.long === '1') { row.dataset.long = ''; return; } // was lang indrukken
      if (visit?.moving) { toggleInShop(item); return; } // Verplaatsen: kiezen, zoals de rest van de tegel
      openQtyDialog(item, true);
    },
    onkeydown: (e) => e.stopPropagation(),
  }, h('span', { class: `${cls} from-recipe` }, bookIcon(), item.qty ? h('span', { class: 'src-text' }, text) : null));
}

// Eén regel van het klassieke lijstje in Winkelen: rondje (✓ = in je mandje), miniatuur
// (eigen foto, anders het gidsplaatje, anders lege ruimte), naam en direct daarachter de
// hoeveelheid. Een tik op de miniatuur toont hem groot (openTilePhoto); de rest van de
// regel, ook de lege plaatsruimte, vinkt af.
function shopLine(item) {
  const { showCheck, attrs } = shopItemAttrs(item, 'shop-line');
  const img = h('img', { alt: '' });
  const photo = h('span', { class: 'line-photo' }, img); // nooit hidden: de lege ruimte houdt de namen recht
  const line = h('li', attrs,
    h('span', { class: 'check', 'aria-hidden': 'true' }, showCheck ? '✓' : ''),
    photo,
    h('span', { class: 'line-name' }, h('span', { class: 'name-text' }, item.product.name), justSetEl(item)),
    shopQty(item, 'line-qty', lineQty(item.qty)));
  if (item.product.imageId) {
    imageUrl(item.product.imageId).then((url) => {
      if (url) { img.src = url; img.dataset.own = '1'; }
    });
  } else gidsFoto(item.product, img, photo, line);
  longPress(line, () => editProduct(item.productId));
  return line;
}

// Eén tegel in Winkelen, even groot als de tegels op Zoeken (raster .tiles):
// kleurband van de categorie, naam, foto (als die er is) en de hoeveelheid als pil.
// In het mandje: lichter, naam doorgestreept, ✓ in limoen en eventueel "net vastgelegd".
// Het ✓ blijft altijd rechtsboven op de tegel, ook als er een foto of plaatje is (v1.20.1).
// De plek staat in het strookje boven de tegel (shopFlowEl), niet op de tegel zelf.
// Geen karretjes (Erwin, v1.8.0): die helpen bij het kiezen op Lijst maken, niet in de winkel.
function shopRow(item) {
  const { showCheck, attrs } = shopItemAttrs(item, 'tile shop-tile');
  const img = h('img', { class: 'tile-photo', alt: '' });
  const photo = h('span', { class: 'tile-photo-wrap', hidden: true }, img);
  const check = showCheck ? h('span', { class: 'tile-check', 'aria-hidden': 'true' }, '✓') : null;
  if (item.product.imageId) {
    imageUrl(item.product.imageId).then((url) => {
      if (!url) return;
      img.src = url; img.dataset.own = '1'; photo.hidden = false; tile.classList.add('has-photo');
    });
  } else queueMicrotask(() => gidsFoto(item.product, img, photo, tile));
  const tile = h('li', { ...attrs }, // kleur: die van het scherm (styles.css, --cat)
  h('span', { class: 'tile-text' }, item.product.name),
  photo,
  check,
  justSetEl(item),
  shopQty(item, 'pill-sm qty-pill set', item.qty));
  longPress(tile, () => editProduct(item.productId));
  return tile;
}

// Winkelen: een blok per plek. Op routevolgorde; m.placeGroups geeft per product
// de plek en of het een gok is, m.shopBlocks maakt er blokken van:
// - echte plek: rustig kopje "📍 Kaas" (geen tegel) met de tegels eronder;
// - plek nog onbekend: kopje met de categorie ("📍 Pasta en rijst"), op zijn plek
//   in de route (1.6.5.4, Erwin: er moet een lijn komen);
// - gok via een plek: bij die plek; staat die plek er niet direct voor, dan nog
//   eens een kopje "📍 Kaas";
// - niet in te delen: kopje "Overig" (model: 'Zonder plek').
// Sinds 1.12.0 (Erwin: een gok zichtbaar maken is onrustig) ziet een gok er precies
// zo uit als een zekere plek: geen "?", geen grijs kopje, geen lichtere kleurband.
// Of iets een gok is, zie je alleen nog in Wijzigen ("Ligt volgens mij bij").
// Opeenvolgend gegroepeerd: de geleerde volgorde kan plekken mengen, dan komt een
// plek nog eens terug.
// Lijstje (shopView 'list'): per blok een kopje met de regels eronder (shopLine).
// Tegels: geen blokken onder elkaar, maar één doorlopend raster (shopFlowEl).
function shopBlocksEl(items, storeId) {
  const mode = listSort();
  // now: de plek waar je nu bent (alleen op Route), zie m.currentBlocks.
  const now = mode === 'route' ? m.currentBlocks(state, storeId, items, { routeSpotId: curSpot()?.id, last: lastPicked() }) : [];
  const blocks = m.listBlocks(state, storeId, items, mode).map((b, i) => ({
    ...b, label: b.label === 'Zonder plek' ? 'Overig' : b.label, pin: mode !== 'soort' && b.kind !== 'none', now: now.includes(i) }));
  if (shopView() !== 'list') return blocks.length ? [shopFlowEl(blocks)] : [];
  return blocks.map(({ label, pin, now: here, items: its }) =>
    h('section', { class: 'shop-block' },
      label ? h('h3', { class: here ? 'shop-place now' : 'shop-place', 'aria-current': here ? 'location' : null },
        pin ? placePin() : null, h('span', { class: 'place-name' }, label)) : null,
      h('ul', { class: 'list shop-lines' }, its.map(({ item }) => shopLine(item)))));
}
const placePin = () => h('span', { class: 'place-pin', 'aria-hidden': 'true' }, '📍');

// Winkelen als tegels (v1.20.0, Erwin): alle tegels lopen door van links naar rechts, een
// nieuwe plek begint dus niet op een nieuwe rij. Boven elke tegel ligt een strookje
// (.flow-head): bij de eerste tegel van een plek de naam, daarna een lijn die doorloopt tot
// en met de laatste tegel van die plek (.last). Geen naam (A–Z) = geen strookjes.
// De huidige plek (.now) valt op: naam wit op groen en een dikke lijn.
// blocks: [{ label, pin, now, items }] uit shopBlocksEl. Het strookje is er alleen voor het oog;
// een schermlezer hoort de plek bij de eerste tegel (aria-label).
function shopFlowEl(blocks) {
  const named = blocks.some((b) => b.label);
  const ul = h('ul', { class: `list tiles shop-tiles${named ? ' shop-flow' : ''}` },
    blocks.flatMap(({ label, pin, now, items: its }) => its.map(({ item }, i) => {
      const tile = shopRow(item);
      if (!label) return tile;
      tile.prepend(h('span', { class: `flow-head${i === its.length - 1 ? ' last' : ''}${now ? ' now' : ''}`, 'aria-hidden': 'true' },
        i === 0 && pin ? placePin() : null,
        i === 0 ? h('span', { class: 'flow-name place-name', title: label }, label) : null));
      if (i === 0) tile.setAttribute('aria-label', `${label}: ${tile.getAttribute('aria-label')}`);
      if (i === 0 && now) tile.setAttribute('aria-current', 'location');
      return tile;
    })));
  flowSize.disconnect(); // de vorige lijst is weg
  if (named) flowSize.observe(ul);
  return ul;
}
// De naam van een plek loopt door over alle tegels van die plek op dezelfde rij, en krijgt pas
// daarna "…" (v1.20.1, Erwin). Het strookje van de eerste tegel wordt daarvoor verlengd (--span)
// en de strookjes die eronder zouden liggen, gaan uit (.covered). Hoeveel tegels er op een rij
// staan, weten we pas als de lijst in beeld is; ResizeObserver meldt dat vóór het tekenen, en
// opnieuw als het scherm breder of smaller wordt.
const flowSize = new ResizeObserver(([{ target }]) => {
  const cols = getComputedStyle(target).gridTemplateColumns.split(' ').length;
  const heads = [...target.children].map((tile) => tile.querySelector('.flow-head'));
  for (const head of heads) head?.classList.remove('covered');
  heads.forEach((head, i) => {
    if (!head?.querySelector('.flow-name')) return;
    let n = 1;
    while (heads[i + n] && !heads[i + n].querySelector('.flow-name')) n += 1;
    const span = m.flowSpan(i, n, cols);
    head.style.setProperty('--span', span);
    head.classList.toggle('last', span === n);
    for (let k = 1; k < span; k++) heads[i + k].classList.add('covered');
  });
});

// Winkelen: "Klopt de volgorde niet?" onder de lijst → handleiding bij dat stuk.
$('#order-help-btn').addEventListener('click', () => openGuide('#klopt-niet'));

// Sortering van "Nog te halen" (Winkelen) en de minilijst (Zoeken): Route, A–Z of Soort.
// Eén gedeelde instelling, onthouden op dit toestel (localStorage padvinker.listSort).
const SORT_KEY = 'padvinker.listSort';
function listSort() {
  const v = localStorage.getItem(SORT_KEY);
  return m.LIST_SORTS.includes(v) ? v : 'route';
}
// Zet de gekozen knop in alle sorteerbalken (.list-sort) op .on.
function renderSortBars() {
  const cur = listSort();
  for (const b of document.querySelectorAll('.list-sort button')) b.classList.toggle('on', b.dataset.sort === cur);
}
for (const b of document.querySelectorAll('.list-sort button')) {
  b.addEventListener('click', () => { localStorage.setItem(SORT_KEY, b.dataset.sort); render(); });
}

// Winkelen → Wissen: alles wat je nog moet halen van de lijst, na een vraag, met Terugzetten
// (zelfde items en hoeveelheden; m.clearList/restoreItems). Het mandje blijft staan (1.17.1):
// de knop staat direct achter "Nog te halen (2)" en slaat dus alleen op die producten.
$('#list-clear').addEventListener('click', async () => {
  const items = m.listItems(state);
  const n = items.filter((i) => !i.checked).length;
  if (!n) return;
  const what = n === 1 ? 'Het product dat je nog moet halen, gaat' : `De ${n} producten die je nog moet halen, gaan`;
  const basket = items.length > n ? '\n\nWat in je mandje zit, blijft staan.' : '';
  if (!(await ask({ title: 'Nog te halen wissen?', text: `${what} van je lijst.${basket}`, yes: 'Wissen', danger: true }))) return;
  const gone = m.clearList(state);
  changed();
  showToast('Nog te halen is gewist.', 'Terugzetten', () => { m.restoreItems(state, gone); changed(); });
});

function renderShop() {
  const list = m.listStores(state);
  const storeId = shopStoreId();
  renderStoreBar($('#shop-stores'));
  $('#shop-stores').hidden = !list.length;
  $('#shop-panel').hidden = !storeId;
  const items = storeId ? m.listItems(state) : [];
  const open = items.filter((i) => !i.checked);
  const done = m.sortByName(items.filter((i) => i.checked));
  $('#shop-empty').hidden = !storeId || open.length > 0;
  $('#shop-count').textContent = open.length ? `(${open.length})` : '';
  $('#list-clear').hidden = open.length === 0; // Wissen: alleen als er nog iets te halen is
  // Weergave: knoppen ▦/☰ bijwerken, en lijst én mandje in de gekozen vorm tekenen.
  const asList = shopView() === 'list';
  for (const b of document.querySelectorAll('#shop-view button')) {
    const on = b.dataset.view === shopView();
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  $('#shop-list').classList.toggle('as-list', asList);
  $('#shop-list').replaceChildren(...shopBlocksEl(open, storeId));
  $('#order-help').hidden = !open.length || listSort() !== 'route';
  $('#basket').className = asList ? 'list shop-lines' : 'list tiles shop-tiles';
  $('#basket').replaceChildren(...done.map((i) => (asList ? shopLine(i) : shopRow(i))));
  renderSortBars();
  renderSpotBar(storeId);
  renderMoveBar(storeId, done.length);
  $('#basket-wrap').hidden = done.length === 0;
  $('#shop-done-bar').hidden = done.length === 0; // vaste balk: alleen met iets in je mandje
  document.body.classList.toggle('has-bottom-bar', done.length > 0);
}

// ---------- Zoeken (eigen pagina) ----------
// Eén pagina om producten te vinden en op de lijst te zetten. De lijst zelf staat
// niet in beeld: die zie je in Winkelen (knop rechtsboven, met het aantal).
// Wat past bij de tekst komt uit search.js (searchAll); hier alleen tekenen en tikken.
// Twee niveaus filteren, in de kleuren van de tegels:
// - strook links: de 9 kleurgroepen met plaatjes (filterGroup), met aantallen tijdens zoeken;
// - balk boven de tegels: de categorieën binnen de groep of de treffers (filterCat).
// - Leeg veld zonder groep: "Vaak gekocht" (producttegels).
// - Leeg veld met groep: alles uit die groep (eigen eerst, dan Productgids).
// - Na typen alleen wat helpt het product te vinden: producttegels, eigen producten
//   (meest gekocht eerst), dan "nog niet gekocht". Daarna "Bedoelde je …?" en
//   "+ nieuw product".
// Producttegel: dun streepje in de schermkleur (styles.css), fotootje als het
// er is, de naam. Tik = op de lijst (✓, pil "hoeveel?"); nog eens = eraf (Terugzetten).
// Lang indrukken op een eigen product = Wijzigen.
// Toetsenbord: het veld staat vast bovenaan; vegen door de tegels of Enter sluit het.
const q = $('#q');
const query = () => q.value.trim();

// Na het kiezen (tegel, nieuw product, hoeveelheid) de hele zoektekst selecteren,
// zodat wat je daarna typt de oude tekst vervangt (Erwin). Is het toetsenbord nog
// open (focus in het veld) of refocus = true (na het hoeveelheid-venster), dan
// meteen; anders bij de volgende tik in het veld (selectNext, zie de focus-listener),
// zodat het toetsenbord niet vanzelf opengaat. setTimeout: iOS zet de cursor na
// het focussen soms nog zelf, daarna nog eens selecteren.
let selectNext = false;
function selectAllQuery() { if (document.activeElement === q) q.setSelectionRange(0, q.value.length); }
function selectQuery(refocus = false) {
  if (!q.value) return;
  if (document.activeElement !== q && !refocus) { selectNext = true; return; }
  if (refocus) q.focus({ preventScroll: true });
  selectAllQuery();
  setTimeout(selectAllQuery, 0);
}
const MAX_HITS = 80; // meer tegels tekenen maakt typen traag; verfijnen helpt dan
// Eerst hooguit MAX_HITS tegels (Erwin, v1.7.8: op de telefoon mag het veel meer zijn
// dan één scherm; scrollen mag), bij zoeken, bladeren en Vaak gekocht. Eerst eigen
// producten (Vaak), dan een exacte treffer uit de Productgids (Sla bij "sla"), dan
// aangevuld uit die lijst (onder 4 letters korte, gewone namen eerst). De rest achter
// "Meer tonen (n)", dat alles toont. showAllFor = tekst + groep + categorie waarvoor
// je op Meer tonen tikte; typ je verder, dan geldt de grens weer.
let showAllFor = null;
// Producten die je tijdens deze zoekopdracht aantikte (productId's). Die houden altijd
// een plek binnen de grens: anders verdwijnt een tegel uit de Productgids zodra je
// hem kiest (hij wordt een eigen product met 0× gekocht, achteraan). Leeg bij typen.
const pickedNow = new Set();
// Hoeveel eigen (o) en gidstegels (c) er samen getoond worden, hooguit MAX_HITS.
// Eerst krijgen de exacte treffers uit de gids (nExact) een plek, dan de eigen
// producten, dan wordt aangevuld uit de gids.
// minOwn: zoveel eigen tegels moeten er minstens bij (net aangetikt, of precies de naam),
// ook als dat boven MAX_HITS uitkomt.
function fitMax(nOwn, nCat, nExact, minOwn = 0) {
  const c0 = Math.min(nExact, nCat);
  const o = Math.min(nOwn, Math.max(minOwn, MAX_HITS - c0));
  const c = Math.min(nCat, Math.max(c0, MAX_HITS - o));
  return { o, c };
}
let filterGroup = null; // gekozen groep in de strook links (GROUPS-id) of null = alles
// Zoektekst op het moment dat de groep gekozen werd. '' = gekozen bij een leeg veld
// (bewust bladeren en dan daarin zoeken: de groep blijft). Anders hoorde de groep bij
// een eerdere zoekopdracht en begint een nieuwe zoekopdracht weer bij Alles.
let groupSetFor = '';
let filterCat = null;   // gekozen categorie in de balk (categorie-id) of null = alles

// Open lijst-items per product (niet afgevinkt): voor ✓ en de hoeveelheid.
const openItems = () => new Map(m.listItems(state).filter((i) => !i.checked).map((i) => [i.productId, i]));
const onListIds = () => new Set(openItems().keys());

// Wat nog in je mandje ligt, per product (gevuld in renderSearch): op de tegel staat dan
// "in je mandje", en een tik zet diezelfde regel terug bij Nog te halen (m.addToList).
let inBasket = new Map();
// Melding daarna, met Ongedaan maken: was = de regel zoals hij in het mandje lag.
function toastFromBasket(name, was) {
  showToast(`✓ ${name} weer op je lijst (lag in je mandje)`, 'Ongedaan maken', () => { m.restoreItems(state, [was]); changed(); });
}
// De regel van dit product in het mandje (kopie zonder product), of null als hij er niet ligt
// of al bij Nog te halen staat.
function basketCopy(productId) {
  const mine = m.listItems(state).filter((i) => i.productId === productId);
  if (!mine.length || mine.some((i) => !i.checked)) return null;
  const { product, ...was } = mine[0];
  return was;
}

// Boven de tegels: herinnering als je de vorige boodschappen vergat af te ronden. Pas als er
// 4 uur (m.TRIP_GAP) niets is afgevinkt; Later verbergt hem tot je de app opnieuw opent.
let noteLater = false;
function renderBasketNote() {
  const got = [...inBasket.values()];
  const last = Math.max(0, ...got.map((i) => i.checkedAt || 0));
  $('#basket-note').hidden = noteLater || !got.length || Date.now() - last < m.TRIP_GAP;
  $('#basket-note-text').textContent = got.length === 1 ? 'Er zit nog 1 product in je mandje.' : `Er zitten nog ${got.length} producten in je mandje.`;
}
$('#basket-note-done').addEventListener('click', () => finishFlow(false));
$('#basket-note-later').addEventListener('click', () => { noteLater = true; renderBasketNote(); });

// ---------- Strook met een voorstel (v1.23.0, suggestion in stock.js) ----------
// "Spinazie nog in huis? Stamppot, nog 3 nodig". Een tik opent het recept, met dat product al
// op "Nog in huis". Het uitrekenen kan op een telefoon even duren, dus eerst komen de tegels en
// daarna pas de strook; tot die tijd blijft het vorige voorstel staan.
let tip = null, tipOn = false, tipTimer = null;
function renderSuggest(on) {
  tipOn = on;
  clearTimeout(tipTimer);
  $('#suggest').hidden = !on || !tip;
  if (on) tipTimer = setTimeout(() => { tip = suggestion(state); drawSuggest(); }, 0);
}
function drawSuggest() {
  $('#suggest').hidden = !tipOn || !tip;
  if (!tip) return;
  const { product, recipe, need } = tip;
  $('#suggest-title').textContent = `${product.name} nog in huis?`;
  $('#suggest-text').textContent = `${recipe.name}, ${need ? `nog ${need} nodig` : 'verder niets nodig'}`;
  $('#suggest-close').setAttribute('aria-label', `Geen voorstel meer met ${product.name}`);
}
$('#suggest-open').addEventListener('click', () => { if (tip) recipes.open(tip.recipe.id, { have: [tip.product.id] }); });
// ✕: geen voorstel meer met dit product, tot het weer op de lijst komt (addToList in model.js).
$('#suggest-close').addEventListener('click', () => {
  if (!tip) return;
  const { id, name } = tip.product;
  const set = (noTip) => { m.updateProduct(state, id, { noTip }); tip = null; changed(); };
  set(true);
  showToast(`Geen voorstel meer met ${name}, tot je het weer op je lijst zet.`, 'Terugzetten', () => set(undefined));
});

// Eén artikel op de lijst: eigen product, anders het gangbare artikel met
// dezelfde naam (met zijn soort), anders nieuw met de beste gok (autoCat;
// geen gok = 'anders'). De plek volgt uit producten die erop lijken (routeInfo).
// unknown = nieuw product dat niet op de Productgids staat: daarna vragen we
// waar het op lijkt (askLike), zodat de categorie goed is.
function addOne(text) {
  const r = parseLine(text);
  if (!r) return null;
  // Staat de naam (of een alias) in de Productgids, dan wordt het het gidsproduct
  // (één per gidsartikel); anders een eigen product, en daarna "Waar lijkt het op?".
  const c = catalogMatch(r.name);
  const had = m.findProductByName(state, r.name) || (c && m.findGidsProduct(state, c.name));
  const p = had || (c ? m.addGidsProduct(state, c) : m.addProduct(state, { name: r.name, cat: autoCat(r.name) }));
  const unknown = !had && !c;
  const wasOn = onListIds().has(p.id);
  const was = basketCopy(p.id);
  const item = m.addToList(state, p.id, { qty: r.qty });
  if (r.qty && item.qty !== r.qty) m.setQty(state, item.id, r.qty);
  else if (r.qty) m.recordQty(state, p.id, r.qty);
  return { product: p, wasOn, unknown, was };
}

// Na toevoegen: voor elk nieuw product dat niet op de Productgids staat het
// venster "Waar lijkt het op?" (ui-like.js). Een gekozen product geeft like + cat;
// een zelf gekozen categorie alleen cat; overslaan laat de gok (autoCat) staan.
async function askLike(added) {
  for (const a of added) {
    if (!a.unknown) continue;
    const r = await pickLike({ name: a.product.name, currentCat: a.product.cat });
    if (r?.item) m.updateProduct(state, a.product.id, { like: r.item.name, cat: r.item.cat });
    else if (r?.cat) m.updateProduct(state, a.product.id, { cat: r.cat });
    if (r) changed();
  }
}

// Melding na toevoegen: "✓ Rucola op je lijst", met een knop naar Winkelen.
const openCount = () => m.listItems(state).filter((i) => !i.checked).length;
function toastAdded(name) {
  showToast(`✓ ${name} op je lijst`, `Winkelen (${openCount()}) ›`, () => showView('shop'));
}

// Een treffer op de lijst zetten. Het zoekveld blijft staan, zodat je door kunt tikken.
// x = eigen product ({ id }), artikel uit de Productgids ({ name, cat }) of
// getypte tekst (string, nieuw product). Alleen getypte tekst gaat door parseLine:
// een bestaande naam als "Rucola, 40 gram" mag niet als naam + hoeveelheid gelezen worden.
function addPicked(x) {
  if (typeof x === 'string') {
    const r = addOne(x);
    if (!r) return;
    pickedNow.add(r.product.id);
    changed();
    if (r.was) toastFromBasket(r.product.name, r.was); else toastAdded(r.product.name);
    selectQuery();
    askLike([r]);
    return;
  }
  // Artikel uit de gids → het gidsproduct (gekoppeld via gid); anders op naam.
  const g = !x.id && catalogItem(x.name);
  const p = x.id ? x : g ? m.addGidsProduct(state, g) : m.findProductByName(state, x.name) || m.addProduct(state, { name: x.name, cat: x.cat || autoCat(x.name) });
  const was = basketCopy(p.id);
  m.addToList(state, p.id);
  pickedNow.add(p.id);
  changed();
  if (was) toastFromBasket(p.name, was); else toastAdded(p.name);
  selectQuery();
}

// Van de lijst halen, met Terugzetten (zelfde hoeveelheid).
function removeFromList(item) {
  const was = { ...state.list[item.id] }; // met de delen uit een recept
  m.removeItem(state, item.id);
  changed();
  showToast(`${item.product.name} van de lijst gehaald.`, 'Terugzetten', () => {
    m.undoRecipeList(state, { before: [was], made: [] });
    changed();
  });
}

// Lang indrukken (500 ms, zonder te bewegen) → onLong; daarna telt de klik niet.
// Bewegen (vegen door de tegels) breekt het af.
function longPress(el, onLong) {
  let timer = null, sx = 0, sy = 0;
  const stop = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('pointerdown', (e) => {
    sx = e.clientX; sy = e.clientY; el.dataset.long = '';
    timer = setTimeout(() => { timer = null; el.dataset.long = '1'; onLong(); }, 500);
  });
  el.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) stop(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, stop);
  // Na lang indrukken staat er al een venster onder je vinger. Zonder dit telt het loslaten
  // als een tik op wat daar toevallig staat (bijv. een link of ✕), en gaat het venster weer dicht.
  el.addEventListener('touchend', (e) => {
    if (el.dataset.long !== '1') return;
    el.dataset.long = '';
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault()); // geen menu bij lang indrukken
}

// Producttegel. x = eigen product ({ id, name, cat, imageId }) of artikel uit de
// Productgids ({ name, cat }). Geen plek of aantallen: alleen kleurband, foto
// en naam. Op de lijst: ✓ en een pil met de hoeveelheid ("hoeveel?" zolang leeg).
// ranks: de drempels voor de karretjes (m.buyRanks, cartsEl).
function productTile(x, on, ranks) {
  const item = x.id ? on.get(x.id) : null;
  const basket = !item && x.id && inBasket.has(x.id); // ligt nog in je mandje
  const toggle = () => (item ? removeFromList(item) : addPicked(x));
  const bought = x.useCount ? `, ${x.useCount}× gekocht` : ''; // het karretje zelf is alleen voor het oog
  // Volgorde: naam, dan de foto (als die er is), dan het pilletje. Het ✓ staat altijd
  // rechtsboven in de tegel (v1.7.9, ook met foto; groen, zie styles.css).
  const img = h('img', { class: 'tile-photo', alt: '' });
  const photo = h('span', { class: 'tile-photo-wrap', hidden: true }, img);
  const check = item ? h('span', { class: 'tile-check', 'aria-hidden': 'true' }, '✓') : null;
  if (x.imageId) {
    imageUrl(x.imageId).then((url) => {
      if (!url) return;
      img.src = url; img.dataset.own = '1'; photo.hidden = false; tile.classList.add('has-photo');
    });
  } else queueMicrotask(() => gidsFoto(x, img, photo, tile));
  const tile = h('div', {
    class: item ? 'tile on' : 'tile', role: 'button', tabindex: '0',
    'aria-pressed': String(!!item), 'aria-label': (item ? `${x.name} van de lijst halen` : basket ? `${x.name} ligt in je mandje, weer op de lijst zetten` : `${x.name} op de lijst zetten`) + bought,
    onpointerdown: (e) => e.preventDefault(), // toetsenbord blijft open: door blijven typen kan
    onclick: (e) => {
      if (tile.dataset.long === '1') { tile.dataset.long = ''; return; } // was lang indrukken
      if (openTilePhoto(e)) return; // foto of plaatje: groot tonen
      if (!e.target.closest('button.qty-pill')) toggle(); // "in je mandje" is geen knop: telt als de tegel
    },
    onkeydown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } },
  }, h('span', { class: 'tile-text' }, x.name),
  photo,
  check,
  cartsEl(x, ranks),
  item ? h('button', {
    type: 'button', class: item.qty ? 'pill-sm qty-pill set' : 'pill-sm qty-pill',
    'aria-label': `Hoeveel ${x.name}`,
    onclick: (e) => { e.stopPropagation(); openQtyDialog(item); },
  }, item.qty || 'hoeveel?') : basket ? h('span', { class: 'pill-sm qty-pill basket-pill' }, 'in je mandje') : null);
  if (x.id) longPress(tile, () => editProduct(x.id));
  return tile;
}

// Venster "Hoeveel Rucola?": vrije tekst en suggesties (eigen geschiedenis, dan
// standaardwaarden). Een suggestie of Klaar/Enter bewaart en sluit.
const qtyDlg = $('#qty-dialog');
let qtyInShop = false; // geopend vanuit Winkelen
let qtyRefocus = false; // stond het toetsenbord open vóór het venster? Dan na afloop terug in het zoekveld.
// Hoeveelheid bewaren, venster dicht, zoektekst geselecteerd (selectQuery).
function qtyDone(id, v) {
  m.setQty(state, id, v);
  qtyDlg.close();
  changed();
  if (!qtyInShop) selectQuery(qtyRefocus);
}
// inShop: vanuit Winkelen. Daar kijk je vooral, dus de titel krijgt de focus in plaats van het
// veld; zo blijft het toetsenbord dicht tot je zelf in het veld tikt.
function openQtyDialog(item, inShop = false) {
  qtyInShop = inShop;
  $('#qty-input').autofocus = !inShop;
  $('#qty-title').autofocus = inShop;
  qtyRefocus = document.activeElement === q;
  $('#qty-title').textContent = `Hoeveel ${item.product.name}?`;
  const input = $('#qty-input');
  input.value = item.qty || '';
  $('#qty-clear').hidden = !input.value;
  const save = (v) => qtyDone(item.id, v);
  $('#qty-chips').replaceChildren(...m.qtySuggestions(item.product, defaultQty(item.product)).map((v) =>
    h('button', { type: 'button', class: v === item.qty ? 'chip on' : 'chip', onclick: () => save(v) }, v)));
  $('#qty-form').onsubmit = (e) => { e.preventDefault(); save(input.value); };
  renderQtyParts(item);
  $('#qty-parts').scrollTop = 0;
  placeBar(); // staat het zichtbare deel al verschoven (toetsenbord open), dan meteen goed
  if (!qtyDlg.open) qtyDlg.showModal();
  holdPage();
}
// Vegen terwijl Hoeveel open is: de pagina erachter blijft staan, zodat de kaart op een iPhone
// niet uit beeld schuift. Wel vegen: opzij door de voorstellen (en in het invoerveld), en op en
// neer door de receptregels zolang die nog kunnen scrollen. Niet passief, anders mag
// preventDefault niet (net als bij het lijstje, #mini-list). Op de hele pagina, want het donkere
// deel naast de kaart telt voor de browser niet bij de kaart; en alleen zolang die open is,
// zodat gewoon scrollen nooit op deze functie hoeft te wachten.
let holdPage = () => {};
{
  let x0 = 0, y0 = 0;
  const start = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; };
  const stop = () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', move); };
  function move(e) {
    if (!qtyDlg.open) { stop(); return; }
    const { clientX: x, clientY: y } = e.touches[0];
    const dx = x - x0, dy = y - y0; // dy > 0: vinger omlaag = naar boven scrollen
    x0 = x; y0 = y;
    const sideways = Math.abs(dx) > Math.abs(dy);
    if (sideways && e.target.closest('#qty-chips, #qty-input')) return;
    const box = e.target.closest('#qty-parts');
    if (box && !sideways) {
      const atTop = box.scrollTop <= 0, atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
      if (!(dy > 0 && atTop) && !(dy < 0 && atBottom)) return;
    }
    if (e.cancelable) e.preventDefault();
  }
  holdPage = () => {
    document.addEventListener('touchstart', start, { passive: false });
    document.addEventListener('touchmove', move, { passive: false });
  };
  qtyDlg.addEventListener('close', stop);
}
// Onder de suggesties: waar de hoeveelheid vandaan komt (item.parts), alleen als er een recept
// meedoet. "2 · zelf" en "3 · Kipcurry ✕" met de receptregel eronder. Met ✕ gaat dat deel
// eraf; was het het laatste, dan gaat het product van de lijst. Typte je zelf iets anders dan
// de som, dan zet "Terug naar 5" de som terug. Ligt het al in je mandje, dan geen ✕.
function renderQtyParts(item) {
  const box = $('#qty-parts');
  box.hidden = !item.parts;
  if (!item.parts) { box.replaceChildren(); return; }
  const sum = m.partsQty(item);
  const drop = (index) => {
    const part = item.parts[index];
    const undo = m.removePart(state, item.id, index);
    qtyDlg.close();
    changed();
    const left = m.listItems(state).find((i) => i.id === item.id);
    showToast(left ? `${item.product.name}: zonder ${part.name}${left.qty ? `, nu ${left.qty}` : ''}.` : `${item.product.name} van de lijst gehaald.`,
      'Terugzetten', () => { m.undoRecipeList(state, undo); changed(); });
  };
  box.replaceChildren(
    h('ul', { class: 'part-list' }, item.parts.map((p, i) => h('li', { class: 'part' },
      p.qty ? h('span', { class: 'part-qty' }, p.qty) : null,
      h('span', { class: 'part-text' },
        p.recipeId && state.recipes[p.recipeId] && !state.recipes[p.recipeId].deleted
          ? h('button', { type: 'button', class: 'link-btn part-name', onclick: () => { qtyDlg.close(); recipes.open(p.recipeId); } }, p.name)
          : h('span', { class: 'part-name' }, p.recipeId ? p.name : 'zelf'),
        p.text ? h('span', { class: 'part-line' }, p.text) : null),
      p.recipeId && !item.checked ? h('button', { type: 'button', class: 'part-x', 'aria-label': `${p.name} eraf halen`, onclick: () => drop(i) }, '✕\uFE0E') : null))),
    m.isTyped(item) && sum ? h('button', { type: 'button', class: 'link-btn part-back', onclick: () => qtyDone(item.id, sum) }, `Terug naar ${sum}`) : '');
}
// ✕ in het veld: leegmaken, en het toetsenbord blijft open. Pas Klaar bewaart. Leeg veld: geen ✕.
$('#qty-input').addEventListener('input', () => { $('#qty-clear').hidden = !$('#qty-input').value; });
$('#qty-clear').addEventListener('pointerdown', (e) => e.preventDefault());
$('#qty-clear').addEventListener('click', () => { $('#qty-input').value = ''; $('#qty-clear').hidden = true; $('#qty-input').focus(); });
// Ernaast tikken of Escape: sluiten zonder iets te veranderen.
closeOnBackdrop(qtyDlg);

// Tussenkop tussen tegels ("nog niet gekocht").
const tilesSep = (text) => h('p', { class: 'tiles-sep' }, h('span', {}, text));
// Tegels voor Vaak gekocht, zoeken en bladeren; de drempels voor de karretjes één keer berekend.
const rankedTiles = (list, on) => {
  const ranks = m.buyRanks(state);
  return list.map((x) => productTile(x, on, ranks));
};
const tiles = (list, on) => h('div', { class: 'tiles' }, ...rankedTiles(list, on));




// Categoriebalk: alleen bij een gekozen groep zonder zoektekst, met 2+ categorieën: "Alles 54 |
// Brood en bakkerij 42 | …". Anders staat op dezelfde regel een titel (#often-title), zodat de
// tegels eronder nooit verspringen. Tijdens zoeken filter je met de groepen links (v1.21.5). Past het niet, dan veeg je opzij; de rand vervaagt aan de kant
// waar nog chips staan (updateBandFade). Een gekozen chip schuift in beeld.
function renderFilterChips(cats, total) {
  const box = $('#filter-chips');
  if (filterCat && !cats.some((c) => c.id === filterCat)) filterCat = null;
  const chip = (id, label, n) => h('button', {
    type: 'button', class: filterCat === id ? 'chip on' : 'chip', 'aria-pressed': String(filterCat === id),
    // geen eigen kleur per categorie meer (1.11.1): styles.css geeft --cat de schermkleur
    onpointerdown: (e) => e.preventDefault(),
    onclick: () => { filterCat = id; renderSearch(); showBandChip(); },
  }, label, h('span', { class: 'chip-n' }, String(n)));
  box.replaceChildren(...(cats.length < 2 ? [] : [chip(null, 'Alles', total), ...cats.map((c) => chip(c.id, category(c.id).name, c.n))]));
  updateBandFade();
}
// Gekozen chip helemaal in beeld schuiven (alleen opzij; de pagina scrolt niet mee).
function showBandChip() {
  const box = $('#filter-chips');
  const on = box.querySelector('.chip.on');
  if (on) {
    const left = on.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft) box.scrollLeft = Math.max(0, left - 28);
    else if (left + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = left + on.offsetWidth - box.clientWidth + 28;
  }
  updateBandFade();
}
// Vervaagde rand links/rechts als daar nog chips staan (zoals de plekkenbalk).
function updateBandFade() {
  const box = $('#filter-chips');
  box.classList.toggle('fade-l', box.scrollLeft > 2);
  box.classList.toggle('fade-r', box.scrollLeft + box.clientWidth < box.scrollWidth - 2);
}
$('#filter-chips').addEventListener('scroll', updateBandFade, { passive: true });
window.addEventListener('resize', updateBandFade);
// Muiswiel (pc): op en neer draaien schuift de balk opzij.
$('#filter-chips').addEventListener('wheel', (e) => {
  const box = e.currentTarget;
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || box.scrollWidth <= box.clientWidth) return;
  box.scrollLeft += e.deltaY;
  e.preventDefault();
  updateBandFade();
}, { passive: false });

// Strook links: "Alles" + de groepen. counts = [{ id, n }] tijdens zoeken (dan een
// badge; groepen zonder treffers staan er dan niet), anders null. Tik = filteren op die groep; nog eens = alles.
// Plaatje van een groep (eigen vaste SVG uit group-icons.js, geen invoer van buiten).
const RECIPES = 'recepten'; // filterGroup als de groep Recepten gekozen is
function railIcon(id) {
  const span = h('span', { class: 'rail-icon' });
  span.innerHTML = GROUP_ICONS[id] || '';
  return span;
}
function renderRail(counts) {
  const n = counts && new Map(counts.map((c) => [c.id, c.n]));
  const btn = (id, label, color) => {
    const k = n ? (id ? n.get(id) || 0 : counts.reduce((a, c) => a + c.n, 0)) : null;
    const on = filterGroup === id;
    return h('button', {
      type: 'button', class: on ? 'rail-btn on' : 'rail-btn',
      'aria-pressed': String(on),
      onpointerdown: (e) => e.preventDefault(), // toetsenbord blijft open tijdens zoeken
      onclick: () => { filterGroup = on && id ? null : id; groupSetFor = query(); filterCat = null; renderSearch(); },
    }, railIcon(id || 'all'),
    h('span', { class: 'rail-label' }, label),
    k ? h('span', { class: 'rail-n' }, String(k)) : null);
  };
  // Recepten: geen groep producten, dus een eigen knop, los boven Alles (v1.21.3), met het aantal
  // passende recepten. Past er geen, dan blijft hij staan zodat de strook niet verspringt tijdens
  // het typen. aria-disabled en niet disabled: dan houdt onpointerdown het toetsenbord open.
  const found = n ? recipes.hits(query()).length : 0;
  const rec = btn(RECIPES, 'Recepten', null);
  rec.classList.add('rail-recipes');
  if (found) rec.append(h('span', { class: 'rail-n' }, String(found)));
  if (n && !found) { rec.setAttribute('aria-disabled', 'true'); rec.addEventListener('click', (e) => e.stopImmediatePropagation(), true); }
  // Tijdens zoeken alleen groepen met treffers (lege groepen verwarren).
  $('#group-rail').replaceChildren(rec, btn(null, 'Alles', null),
    ...Object.entries(GROUPS).filter(([id]) => !n || n.get(id) > 0).map(([id, g]) => btn(id, g.short, g.color)));
}

// Begin (leeg veld): vaak gekocht (tegels). Nieuwe gebruiker
// (weinig gekocht): aangevuld met veelgekochte basisproducten uit de Productgids.
const START_PRODUCTS = ['Melk', 'Brood', 'Eieren', 'Kaas', 'Boter', 'Bananen', 'Appels', 'Tomaten',
  'Komkommer', 'Uien', 'Aardappelen', 'Pasta', 'Rijst', 'Koffie', 'Thee', 'Yoghurt', 'Pindakaas',
  'Wc-papier', 'Afwasmiddel', 'Water'];
const liveProductCount = () => Object.values(state.products).filter((p) => !p.deleted && !p.loose).length;
// Alle gekochte producten (m.boughtProducts, vaakst eerst). Eerst de eerste MAX_HITS (80;
// Erwin: op de telefoon mag het veel meer zijn dan één scherm), scrollen voor de rest
// daarvan; wat erna komt achter "Meer tonen (n)" boven de tegels (setMore). Na een tik daarop (showAllFor = HOME_KEY) staan ze er
// allemaal, ook terwijl je tegels aantikt; typen zet showAllFor terug (q input).
// Minder dan 6 gekocht: aangevuld met basisproducten tot 12, zonder Meer tonen.
const HOME_KEY = '|home|';
// Knop "Meer tonen (n)" (#more-btn, naast de categorieën). n = aantal dat nog verborgen is,
// 0 = knop weg. key = wat showAllFor wordt na een tik (dan staat alles er).
// Op een smal scherm verbergt styles.css het woord "tonen" (.more-long); zo ook "treffers" in de titel.
let moreKey = null;
function setMore(n, key) {
  moreKey = key;
  const btn = $('#more-btn');
  btn.hidden = !(n > 0);
  btn.replaceChildren('Meer', h('span', { class: 'more-long' }, ' tonen'), ` (${n})`);
  btn.setAttribute('aria-label', `Meer tonen (${n})`);
  updateBandFade(); // de categorieën krijgen meer of minder ruimte
}
$('#more-btn').addEventListener('pointerdown', (e) => e.preventDefault()); // toetsenbord blijft open
$('#more-btn').addEventListener('click', () => { showAllFor = moreKey; renderSearch(); });
$('#all-btn').addEventListener('pointerdown', (e) => e.preventDefault()); // toetsenbord blijft open
$('#all-btn').addEventListener('click', () => { filterGroup = null; filterCat = null; renderSearch(); });
function renderHome(on) {
  const bought = m.boughtProducts(state);
  const names = new Set(bought.map((p) => m.norm(p.name)));
  const extra = bought.length >= 6 ? [] : START_PRODUCTS.filter((n) => !names.has(m.norm(n))).slice(0, 12 - bought.length)
    .map((n) => m.findProductByName(state, n) || catalogItem(n) || { name: n, cat: autoCat(n) })
    .filter((x) => !bought.includes(x)); // staat er al, onder een eigen naam (aka)
  $('#often-title').textContent = bought.length ? 'Vaak gekocht' : 'Veel gekocht';
  const all = [...bought, ...extra];
  const shown = showAllFor === HOME_KEY ? all : all.slice(0, MAX_HITS);
  $('#often').replaceChildren(...rankedTiles(shown, on));
  setMore(all.length - shown.length, HOME_KEY);
}

// Bladeren: kop "‹ Terug  Ontbijt (42)" en de producttegels.

function renderSearch() {
  const text = query();
  $('#search-actions').hidden = true; // wordt hieronder gevuld als er iets te doen is
  const on = openItems();
  inBasket = new Map(basketItems().map((i) => [i.productId, i]));
  renderBasketNote();
  $('#q-clear').hidden = !q.value;
  const r = searchAll(state, text, shopStoreId());
  renderSuggest(!r && !filterGroup); // alleen op het begin: leeg zoekveld, geen groep
  // Groep Recepten (ui-recipes.js). Past er bij deze tekst geen recept, dan terug naar Alles.
  if (filterGroup === RECIPES && r && !recipes.hits(text).length) filterGroup = null;
  if (filterGroup === RECIPES) {
    renderRail(r ? countGroups([...r.own, ...r.catalog]) : null);
    $('#search-home').hidden = true; $('#search-hits').hidden = false;
    renderFilterChips([], 0);
    $('#band-row').hidden = true;
    setMore(0, '');
    $('#hits').replaceChildren(...recipes.tiles(text));
    return;
  }
  // Leeg veld zonder groep: het begin (vaak gekocht).
  if (!r && !filterGroup) {
    renderRail(null);
    $('#search-home').hidden = false; $('#search-hits').hidden = true;
    renderFilterChips([], 0);
    // Rustigere UI (1.11.0, Erwins keuze): bij een leeg zoekveld geen categoriebalk.
    // Hij komt terug zodra je typt of een groep kiest (zie hieronder).
    $('#band-row').hidden = false; $('#often-title').hidden = false;
    $('#filter-chips').hidden = true; $('#all-btn').hidden = true;
    renderHome(on);
    return;
  }
  $('#search-home').hidden = true; $('#search-hits').hidden = false;
  $('#band-row').hidden = false;
  // Treffers: getypt (searchAll) of alles uit de gekozen groep (inGroup).
  const all = r || inGroup(state, filterGroup);
  const groupCounts = r ? countGroups([...r.own, ...r.catalog]) : null;
  // De gekozen groep heeft geen treffers (meer) bij deze tekst: terug naar Alles.
  if (groupCounts && filterGroup && !groupCounts.find((c) => c.id === filterGroup)?.n) filterGroup = null;
  renderRail(groupCounts);
  const ownG = filterByGroup(all.own, filterGroup);
  const catG = filterByGroup(all.catalog, filterGroup);
  // Zoeken: "23 treffers" (met een groep: "13 treffers in Koeling"). Alleen een groep: de
  // categorieën, of de naam van de groep als er maar één categorie is (Vers, Diepvries).
  const total = ownG.length + catG.length;
  const cats = r ? [] : countCats([...ownG, ...catG]);
  renderFilterChips(cats, total);
  const group = filterGroup ? GROUPS[filterGroup].short : '';
  // Met een groep erbij valt het woord "treffers" weg op een smal scherm (.more-long): "13 in Koeling".
  const word = total === 1 ? ' treffer' : ' treffers';
  $('#often-title').replaceChildren(...(!r ? [group]
    : [String(total || 'Geen'), group && total ? h('span', { class: 'more-long' }, word) : word, group ? ` in ${group}` : '']));
  $('#often-title').hidden = cats.length > 1;
  $('#filter-chips').hidden = cats.length < 2;
  const ownF = filterByCat(ownG, filterCat);
  let catF = filterByCat(catG, filterCat);
  const f = m.fold(text);
  const short = !!r && f.replace(/\s/g, '').length < 4;
  // Korte tekst: Productgids met de exacte treffer eerst (naam of ander woord gelijk
  // aan wat je typte: Sla, Eieren bij "ei"), dan korte (gewone) namen: Kaas vóór Kaasfondue.
  const exact = (c) => m.fold(c.name) === f || (c.aliases || []).some((a) => m.fold(a) === f);
  if (short) {
    catF = [...catF].sort((a, b) => exact(b) - exact(a) || a.name.length - b.name.length || a.name.localeCompare(b.name, 'nl'));
  }
  // Eerst hooguit MAX_HITS tegels (fitMax), bij zoeken én bij bladeren in een groep of
  // categorie. Meer tonen (voor deze tekst + groep + categorie) toont daarna alles.
  const showKey = `${text}|${filterGroup}|${filterCat}`;
  const limited = showAllFor !== showKey;
  let own, cat;
  if (limited) {
    // Moeten erbij: net aangetikt (pickedNow) of eigen product met precies de getypte naam.
    const must = (p) => pickedNow.has(p.id) || (r && m.fold(p.name) === f);
    const nMust = ownF.filter(must).length;
    const fit = fitMax(ownF.length, catF.length, r ? catF.filter(exact).length : 0, nMust); // exacte treffer houdt altijd een plek
    // De eerste fit.o eigen producten, waarbij de verplichte er altijd in zitten (volgorde blijft Vaak).
    let room = fit.o - nMust;
    own = ownF.filter((p) => must(p) || room-- > 0);
    cat = catF.slice(0, fit.c);
  } else {
    own = ownF;
    cat = catF;
  }
  const more = limited ? ownF.length - own.length + catF.length - cat.length : 0;
  const parts = [];
  // Vangnet: verbergt de gekozen groep treffers, dan staat "Toon alles" naast de titel
  // (Erwin vond Kwark niet: Houdbaar stond nog aan van een eerdere zoekopdracht).
  const hidden = groupCounts && filterGroup
    ? groupCounts.reduce((a, c) => a + c.n, 0) - (groupCounts.find((c) => c.id === filterGroup)?.n || 0) : 0;
  $('#all-btn').hidden = !(hidden > 0);
  $('#all-btn').setAttribute('aria-label', `Toon alles: nog ${hidden} ${hidden === 1 ? 'treffer' : 'treffers'} in andere groepen`);
  if (own.length) parts.push(tiles(own, on));
  if (cat.length) parts.push(tilesSep(own.length ? 'nog niet gekocht' : 'uit de Productgids'), tiles(cat, on));
  // Acties staan in de vaste regel boven de tegels (#search-actions), niet eronder.
  const actions = [];
  setMore(more, showKey);
  const showActions = () => { $('#search-actions').replaceChildren(...actions); $('#search-actions').hidden = !actions.length; };
  if (!r) { $('#hits').replaceChildren(...parts); showActions(); return; }
  // Tikfout? "Bedoelde je …" zet dat woord in het zoekveld.
  for (const x of r.spelling) {
    parts.push(h('button', {
      type: 'button', class: 'link-btn spelling-row',
      onpointerdown: (e) => e.preventDefault(),
      onclick: () => { q.value = x.name; filterCat = null; renderSearch(); },
    }, `Bedoelde je ${x.name}?`));
  }
  // Nieuw product: als de getypte naam nog niet bestaat (eigen of Productgids).
  const name = m.capFirst(text);
  if (!m.findProductByName(state, name) && !catalogItem(name)) {
    actions.push(h('button', {
      type: 'button', class: 'new-row',
      onpointerdown: (e) => e.preventDefault(),
      onclick: () => addPicked(name),
    }, `+ "${name}" als nieuw product`));
  }
  $('#hits').replaceChildren(...parts);
  showActions();
}

// Minilijst rechts: wat nog op de lijst staat (niet afgevinkt), op routevolgorde
// van de gekozen winkel (m.sortForStore, zoals Winkelen), zonder tussenregels
// (Erwin: rustiger); zonder winkel op naam. Teller in de kop en op het lipje (telefoon).
function renderMiniList() {
  const storeId = shopStoreId();
  const open = m.listItems(state).filter((i) => !i.checked);
  // Muis: toetsenbord/focus blijft in het zoekveld. Vinger: níet tegenhouden, anders
  // kan iOS het lijstje niet scrollen als je op een regel begint te vegen (1.7.2).
  // Op de telefoon staat het lijstje over de pagina heen, het toetsenbord is dan toch dicht.
  const keepFocus = (e) => { if (e.pointerType !== 'touch') e.preventDefault(); };
  // Regel: tik = Hoeveel-kaart; ingedrukt houden = Wijzigen (zoals bij de tegels en in
  // Winkelen); ✕ rechts = van de lijst.
  const row = (i) => {
    const line = h('button', {
      type: 'button', class: 'mini-row', title: 'Tik: hoeveelheid. Ingedrukt houden: wijzigen',
      onpointerdown: keepFocus,
      onclick: () => {
        if (line.dataset.long === '1') { line.dataset.long = ''; return; } // was lang indrukken
        openQtyDialog(i);
      },
    }, h('span', { class: 'mini-name' }, i.product.name),
    i.qty ? h('span', { class: 'mini-qty' }, i.qty) : null);
    longPress(line, () => editProduct(i.productId));
    return h('li', { class: 'mini-li' }, line, h('button', {
      type: 'button', class: 'mini-x', title: 'Van de lijst', 'aria-label': `${i.product.name} van de lijst halen`,
      onpointerdown: keepFocus,
      onclick: () => removeFromList(i),
    }, '✕\uFE0E'));
  };
  const rows = m.sortList(state, storeId, open, listSort()).map(row);
  $('#mini-items').replaceChildren(...rows);
  $('#mini-empty').hidden = open.length > 0;
  $('#mini-n').textContent = open.length ? `(${open.length})` : '';
  $('#mini-tab-n').textContent = open.length ? String(open.length) : '';
  const stores = m.listStores(state);
  const store = stores.find((s) => s.id === storeId);
  const mode = listSort();
  const routeEl = $('#mini-route');
  // Route en meer dan één winkel: kleine groene winkelknop "Jumbo ▾" (zelfde stijl als
  // in Winkelen, 1.12.0, Erwins wens). Eronder ligt een onzichtbare <select>: de keuze-
  // lijst van het toestel (iPhone: keuzewiel) wordt nooit afgeknipt door het scrollende
  // lijstje, wat een eigen uitklapmenu hier wel zou worden. Kiezen = setStoreId.
  routeEl.classList.toggle('has-store', mode === 'route' && stores.length > 1);
  if (mode === 'route' && stores.length > 1) {
    routeEl.replaceChildren('route: ', h('label', { class: 'store-btn store-btn-sm' },
      h('span', { class: 'store-btn-name' }, store?.name || 'Winkel'),
      h('span', { class: 'store-btn-caret', 'aria-hidden': 'true' }, '▾'),
      h('select', {
        class: 'store-select', 'aria-label': 'Winkel voor de route',
        onchange: (e) => setStoreId(e.target.value),
      }, ...stores.map((s) => h('option', { value: s.id, selected: s.id === storeId }, s.name)))));
  } else {
    routeEl.textContent = mode === 'az' ? 'A–Z' : mode === 'soort' ? 'per soort' : store ? `route: ${store.name}` : 'op naam';
  }
  renderSortBars();
}
// Telefoon: minilijst open of dicht. body.mini-open schuift paneel en lipje samen (styles.css);
// label en aria-expanded vertellen een schermlezer wat het lipje doet.
function setMini(open) {
  document.body.classList.toggle('mini-open', open);
  $('#mini-tab').setAttribute('aria-expanded', String(open));
  $('#mini-tab').setAttribute('aria-label', open ? 'Lijst sluiten' : 'Lijst tonen');
}
// Het lipje opent en sluit; een tik naast het paneel sluit ook.
$('#mini-tab').addEventListener('click', () => setMini(!document.body.classList.contains('mini-open')));
$('#mini-scrim').addEventListener('click', () => setMini(false));
// Telefoon, lijstje open: op en neer vegen in het lijstje scrollt alleen het lijstje.
// overscroll-behavior: contain (styles.css) helpt alleen zolang het lijstje zelf kan
// scrollen; past het helemaal, of sta je al bovenaan/onderaan, dan schuift de browser
// het vegen door naar het scherm erachter. Daarom houdt deze touchmove (niet passief,
// anders mag preventDefault niet) het vegen tegen als het lijstje die kant niet op kan.
// Horizontaal vegen laten we met rust. Op een breed scherm (vaste kolom) niet nodig.
{
  const mini = $('#mini-list');
  let lastX = 0, lastY = 0;
  mini.addEventListener('touchstart', (e) => { lastX = e.touches[0].clientX; lastY = e.touches[0].clientY; }, { passive: true });
  mini.addEventListener('touchmove', (e) => {
    if (!document.body.classList.contains('mini-open')) return;
    const { clientX: x, clientY: y } = e.touches[0];
    const dx = x - lastX, dy = y - lastY; // dy > 0: vinger omlaag = naar boven scrollen
    lastX = x; lastY = y;
    if (Math.abs(dx) > Math.abs(dy)) return;
    const atTop = mini.scrollTop <= 0;
    const atBottom = mini.scrollTop + mini.clientHeight >= mini.scrollHeight - 1;
    if ((dy > 0 && atTop) || (dy < 0 && atBottom)) e.preventDefault();
  }, { passive: false });
}

// Typen: de gekozen groep blijft staan (strook links); de categorie begint opnieuw.
// Nieuwe zoekopdracht = de hele (geselecteerde) tekst overschrijven (na kiezen,
// selectQuery), of typen in een leeg veld. Dan begint het weer bij Alles. Eén
// uitzondering: typen in een leeg veld met een groep die je bij een leeg veld koos
// (groupSetFor ''): bewust bladeren en dan daarin zoeken, de groep blijft.
// Letters erbij typen = verfijnen: de groep blijft. Bepaald in beforeinput, vóór de tekst verandert.
let newSearch = false;
q.addEventListener('beforeinput', () => {
  const replaceAll = !!q.value && q.selectionStart === 0 && q.selectionEnd === q.value.length;
  newSearch = replaceAll || (!q.value && !!groupSetFor);
});
q.addEventListener('input', () => {
  selectNext = false; keepSelection = false; filterCat = null;
  showAllFor = null; // verder getypt: weer beperkt tot één scherm (Meer tonen)
  pickedNow.clear();
  if (newSearch && filterGroup) filterGroup = null;
  newSearch = false;
  renderSearch();
  $('#filter-chips').scrollLeft = 0; // nieuwe treffers: balk weer vanaf links
  updateBandFade();
});
// ✕ houdt de focus in het zoekveld (pointerdown), zodat één tik genoeg is.
$('#q-clear').addEventListener('pointerdown', (e) => e.preventDefault());
$('#q-clear').addEventListener('click', () => { q.value = ''; filterCat = null; showAllFor = null; renderSearch(); q.focus(); }); // groep blijft; Vaak gekocht weer één scherm
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); q.blur(); } // Enter = toetsenbord dicht
  if (e.key === 'Escape') { q.value = ''; filterCat = null; showAllFor = null; renderSearch(); }
});
// Een geplakte lijst (2+ regels): meteen naar Lijst plakken (met nakijken).
q.addEventListener('paste', (e) => {
  const text = e.clipboardData?.getData('text') || '';
  if (text.split(/\r?\n/).map(parseLine).filter(Boolean).length < 2) return;
  e.preventDefault();
  if (looksLikeRecipe(text)) { recipes.openPaste(text); return; } // met een kop "Ingrediënten"
  openImport(text);
});
// Hoogte van het vaste bovenstuk (veld + balk) → --st-h: daar plakt de strook links onder.
new ResizeObserver(() => document.documentElement.style.setProperty('--st-h', `${$('#search-top').offsetHeight}px`)).observe($('#search-top'));
// Hoogte van de regel met het zoekveld → --sr-h: het lipje "Lijst" is zo hoog als de strook
// daaromheen (dus zonder de categorieën, die er bij typen onder komen).
new ResizeObserver(() => document.documentElement.style.setProperty('--sr-h', `${$('.search-row').offsetHeight}px`)).observe($('.search-row'));
// Hoogte van de kopbalk (blijft altijd bovenaan) → --tb-h: daaronder plakt de rest (styles.css).
new ResizeObserver(() => document.documentElement.style.setProperty('--tb-h', `${$('.topbar').offsetHeight}px`)).observe($('.topbar'));
// Door de tegels vegen: toetsenbord weg, zodat je meer ziet.
for (const sel of ['#search-hits', '#search-home']) {
  $(sel).addEventListener('touchmove', () => { if (document.activeElement === q) q.blur(); }, { passive: true });
}

// ---------- Toetsenbord meten ----------
// Tijdens typen (focus in het zoekveld) staat body.typing. --kb =
// hoeveel het toetsenbord onderaan bedekt (iOS schuift de pagina niet zelf; Android
// wel, door interactive-widget=resizes-content in de viewport-meta). Onderaan de
// pagina komt zoveel extra ruimte, zodat ook de laatste treffer erboven past.
// --vvh = hoogte van het zichtbare deel, --vvt = hoe ver dat deel over de pagina is geschoven
// (iPhone met toetsenbord); daarmee blijft Hoeveel bovenaan in beeld (styles.css, #qty-dialog).
function placeBar() {
  const vv = window.visualViewport;
  const kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
  document.documentElement.style.setProperty('--kb', `${Math.round(kb)}px`);
  document.documentElement.style.setProperty('--vvh', `${Math.round(vv ? vv.height : window.innerHeight)}px`);
  document.documentElement.style.setProperty('--vvt', `${Math.max(0, Math.round(vv ? vv.offsetTop : 0))}px`);
}
window.visualViewport?.addEventListener('resize', placeBar);
window.visualViewport?.addEventListener('scroll', placeBar);
window.addEventListener('resize', placeBar);
// Pagina stil houden bij het openen en sluiten van het toetsenbord (Erwin: het
// op- en neerschuiven is storend). iOS schuift de pagina omhoog om het getikte veld
// "in beeld" te brengen, en bij verlaten weer terug. Daarom:
// - tik op het zoekveld: zelf focussen met preventScroll (geen eigen schuifbeweging);
// - vangnet: de scrollpositie van vóór focus/blur na 0, 100 en 300 ms terugzetten
//   als de browser hem toch verzet heeft. Zodra je de pagina aanraakt (zelf scrollen,
//   of vegen door de tegels, wat het toetsenbord sluit) stopt het vangnet.
let movedAt = 0; // laatste vegen/scrollen met de vinger
document.addEventListener('touchmove', () => { movedAt = Date.now(); }, { passive: true, capture: true });
function keepScroll() {
  const t0 = Date.now();
  if (t0 - movedAt < 150) return; // je veegt: dan schuift de pagina omdat jij dat doet
  const y = window.scrollY;
  for (const ms of [0, 100, 300]) {
    setTimeout(() => {
      if (movedAt > t0) return; // inmiddels zelf aan het scrollen
      if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    }, ms);
  }
}
q.addEventListener('touchend', (e) => {
  if (document.activeElement === q) return; // al aan het typen: cursor gewoon laten zetten
  if (Date.now() - movedAt < 300) return; // dit was vegen, geen tik
  e.preventDefault();
  keepScroll();
  q.focus({ preventScroll: true });
});
q.addEventListener('focus', () => {
  keepScroll();
  document.body.classList.add('typing');
  placeBar();
  if (selectNext) { selectNext = false; keepSelection = true; selectAllQuery(); setTimeout(selectAllQuery, 0); } // na kiezen: alles geselecteerd
});
// Muis (pc): bij het loslaten van de klik zou de browser de cursor zetten en de
// selectie opheffen. De eerste mouseup na zo'n focus houdt de selectie vast.
let keepSelection = false;
q.addEventListener('mouseup', (e) => { if (keepSelection) { keepSelection = false; e.preventDefault(); selectAllQuery(); } });
q.addEventListener('blur', () => { keepScroll(); document.body.classList.remove('typing'); placeBar(); });
placeBar();

// ---------- Inklapbare panelen (per apparaat onthouden; open tijdens zoeken) ----------
// Elk paneel en elke groep in Instellingen met een kop is inklapbaar, behalve
// met class "fixed" (Nog te halen). Kop zonder knop? Dan maakt dit hem: de
// tekst van de kop wordt een knop met pijltje, de rest gaat in .panel-body.
// Een uitleg (.panel-hint) en knoppen (Verplaatsen…) blijven los in de kop, naast de
// inklapknop: een knop ín die knop zou bij elke tik ook het paneel in- of uitklappen.
// .keep-open blijft altijd zichtbaar.
const COLLAPSE_KEY = `${KEY}collapsed.`;
function makeCollapsible(box) {
  const title = box.querySelector(':scope > .panel-title, :scope > .group-title');
  if (!title || !box.dataset.key) return;
  box.classList.add('collapsible');
  if (!title.querySelector('.panel-toggle')) {
    const btn = h('button', { type: 'button', class: 'panel-toggle', 'aria-expanded': 'true' },
      h('span', { class: 'chev', 'aria-hidden': 'true' }));
    btn.append(...[...title.childNodes].filter((n) => !n.matches?.('.panel-hint, button')));
    title.prepend(btn);
  }
  if (!box.querySelector(':scope > .panel-body')) {
    const body = h('div', { class: 'panel-body' });
    body.append(...[...box.children].filter((c) => c !== title && !c.classList.contains('keep-open')));
    title.after(body);
  }
  const toggleBtn = title.querySelector('.panel-toggle');
  toggleBtn.addEventListener('click', () => setCollapsed(box, !isCollapsed(box)));
  // De hele kopbalk is klikbaar; knoppen en links erin doen hun eigen ding.
  title.addEventListener('click', (e) => {
    if (!e.target.closest('button, a, input, select, label, .seg')) toggleBtn.click();
  });
}

// Instellingen: bij het openen alles dicht; wat je opent, blijft open zolang de
// app open is (sessionStorage). Elders: per apparaat onthouden (localStorage).
const inSettings = (box) => !!box.closest('#view-settings');
const collapseStore = (box) => (inSettings(box) ? sessionStorage : localStorage);
function isCollapsed(box) {
  const v = collapseStore(box).getItem(COLLAPSE_KEY + box.dataset.key);
  return inSettings(box) ? v !== '0' : v === '1';
}
function setCollapsed(box, collapsed) {
  collapseStore(box).setItem(COLLAPSE_KEY + box.dataset.key, collapsed ? '1' : '0');
  applyCollapsed();
}
function openBox(sel) { const box = document.querySelector(sel); if (box) setCollapsed(box, false); }
// Alleen panelen; de groepen in Instellingen zijn sinds 1.6.5.1 eigen schermen (showSettingsPage).
for (const box of document.querySelectorAll('.panel:not(.fixed)')) makeCollapsible(box);

function applyCollapsed() {
  for (const box of document.querySelectorAll('.collapsible')) {
    const collapsed = isCollapsed(box);
    box.classList.toggle('collapsed', collapsed);
    box.querySelector('.panel-toggle').setAttribute('aria-expanded', String(!collapsed));
  }
}


// ---------- Plak je boodschappenlijst (importeren) ----------
// Drie stappen, bovenaan zichtbaar: 1 Plakken, 2 Nakijken, 3 Klaar.
// Alles komt bij je producten (gidsproduct of eigen), niets op de lijst. Plekken en
// winkels horen hier niet bij: die leer je in de winkel of bij Wijzigen.
// Elke regel wordt opgezocht in de Productgids (match.js):
// - Gevonden: staat er precies in (of was al van jou). Niets te doen.
// - Klopt dit?: lijkt op 1–3 producten. De gebruiker kiest er een (een duidelijke
//   staat al gekozen), en kiest welke naam: die uit de lijst of zijn eigen naam.
//   Eigen naam = product.like (de categorie komt van het gekozen product).
// - Niet gevonden: zoeken in de Productgids ("Waar lijkt het op?"). Geen
//   keuze = toevoegen met een gok (autoCat); Padvinker leert het in de winkel.
// impRows: [{ name, qty, match, pick (catalogusartikel of null), cat (zelf gekozen
// categorie-id of null, alleen zonder pick), own (eigen naam houden), product
// (het opgeslagen product), start (beginstand, zie rowState), pasted (true = rij
// uit het plakken: de andere naam heet dan "Geplakt"), removed (weggehaald: de
// ids van de lijstregels voor Terugzetten) }]. Na elke keuze opnieuw getekend.
//
// Verwerken (stap 1 → 2) slaat meteen alles op met de beste keuze. Wat nog
// nagekeken kan worden (Klopt dit? en Niet gevonden, nieuw gemaakt) staat alleen
// in impPending, zolang het venster open is: er is geen "Nakijken" voor later meer
// (Productgids-model, 1.7). Wat je niet nakijkt, blijft zoals Padvinker het koos.
// impMode:
//   'import' stap 1 (plakken);
//   'todo'   nakijken: alleen producten in impPending. Per kaart ✓ Klopt (opslaan,
//            de kaart verdwijnt) of Weghalen. Later verder = sluiten;
//            verder via ⚙ → Producten → Nakijken.
//   'review' Categorieën nalopen (Instellingen): al je producten met hun huidige
//            stand aan. Opslaan bewaart alleen wat de gebruiker veranderde.
const impDlg = $('#import-dialog');
let impRows = [];
let impPending = new Set(); // ids van producten die je in dit venster nog kunt nakijken (✓ Klopt)
let impMode = 'import';
let impFocus = null; // rij waarvan het zoekveld na het tekenen de focus krijgt (Zoeken…)
let impInfo = null;  // na plakken: { read, found, had, added } voor de teksten
let impChecked = 0;  // aantal nagekeken kaarten (✓ Klopt) in deze sessie
let impOpen = {};    // per groep (titel) open of dicht, zoals de gebruiker het zette; per keer openen
let impCur = 1; // huidige stap (1 Plakken, 2 Nakijken/Nalopen, 3 Klaar)
const impStep = (n) => {
  impCur = n;
  for (const s of [1, 2, 3]) $(`#import-step${s}`).hidden = n !== s;
  for (const li of impDlg.querySelectorAll('.imp-steps li')) li.classList.toggle('on', Number(li.dataset.s) === n);
  impButtons();
};

// Knoppen onderaan, per stap en modus:
//   stap 1 (plakken)        Annuleren · Verwerken
//   stap 2, Nakijken        Later verder (alles is al bewaard)
//   stap 2, Categorieën nalopen, zonder wijzigingen   Sluiten
//   stap 2, Categorieën nalopen, met wijzigingen      "3 wijzigingen" · Niet opslaan · Opslaan
//   stap 3                  Klaar
function impButtons() {
  const n = impCur;
  const review = n === 2 && impMode === 'review';
  const changes = review ? reviewChanges() : 0;
  $('#import-next').hidden = n !== 1;
  $('#import-back').hidden = true; // na Verwerken is alles al bewaard: niet terug
  $('#import-cancel').hidden = n !== 1;
  $('#import-later').hidden = !(n === 2 && impMode === 'todo');
  $('#import-close').hidden = !(review && !changes);
  $('#import-discard').hidden = !(review && changes);
  $('#import-go').hidden = !(review && changes);
  $('#import-changes').hidden = !(review && changes);
  $('#import-changes').textContent = count(changes, 'wijziging', 'wijzigingen');
  $('#import-finish').hidden = n !== 3;
}
// Aantal kaarten bij Categorieën nalopen dat anders is dan de beginstand.
const reviewChanges = () => impRows.filter((r) => !r.removed && rowState(r) !== r.start).length;

// Ernaast tikken: sluiten. Bij Categorieën nalopen met wijzigingen eerst vragen
// (zoals bij Wijzigen); Verder bewerken of Esc = het venster blijft open.
closeOnBackdrop(impDlg, async () => {
  if (impCur === 2 && impMode === 'review' && reviewChanges()) {
    const save = await askSave();
    if (save === null) return;
    if (save) { saveReview(); return; }
  }
  impDlg.close();
});
impDlg.addEventListener('close', () => render()); // aantal bij Nakijken (N) bijwerken

// Titel, stappen en knoptekst voor de modus (zie impMode hierboven).
function setImpMode(mode) {
  impMode = mode;
  const review = mode === 'review';
  $('#import-title').textContent = review ? 'Categorieën nalopen' : mode === 'todo' && !impInfo ? 'Nakijken' : 'Plak je boodschappenlijst';
  impDlg.querySelector('.imp-steps li[data-s="1"]').hidden = mode !== 'import' && !impInfo;
  impDlg.querySelector('.imp-steps li[data-s="2"]').textContent = review ? 'Nalopen' : 'Nakijken';
  // Categorieën nalopen heeft geen stappen (Opslaan sluit meteen): balk weg.
  impDlg.querySelector('.imp-steps').style.display = review ? 'none' : '';
  $('#import-go').textContent = 'Opslaan';
}

// Importvenster openen, eventueel met al geplakte tekst (plakken in het zoekveld).
function openImport(text = '') {
  impInfo = null;
  setImpMode('import');
  $('#import-text').value = text;
  impStep(1);
  impDlg.showModal();
}

// Eén bestaand product als rij. Beginstand:
// - naam staat precies op de Productgids, zonder like: Gevonden, dat artikel aan
//   (of alleen zijn categorie, r.cat, als de gebruiker die eerder zelf veranderde);
// - met like: Klopt dit?, het like-artikel aan, eigen naam;
// - anders: de huidige categorie (r.cat, te zien in de regel "Categorie: …"),
//   met voorstellen ernaast (Klopt dit?) of zonder (Niet gevonden).
function reviewRow(p) {
  const r = { name: p.name, product: p, pick: null, cat: null, own: true, removed: null, searching: false };
  const item = !p.like && catalogMatch(p.name);
  const likeItem = p.like ? catalogItem(p.like) : null;
  if (item) {
    r.match = { kind: 'found', had: true, product: p, options: [item] };
    if (item.cat === p.cat) Object.assign(r, { pick: item, own: !sameName(p.name, item) }); else r.cat = p.cat;
  } else {
    const c = candidates(p.name);
    const options = vegaExtra(p.name, c.map((x) => x.item));
    if (likeItem) r.pick = likeItem; else r.cat = p.cat;
    r.match = options.length || likeItem ? { kind: 'choose', options, doubt: doubtOf(c, options) } : { kind: 'none', options: [] };
  }
  r.start = rowState(r);
  return r;
}
const rowState = (r) => `${r.pick?.name || ''}|${r.cat || ''}|${r.own}`;
$('#import-open').addEventListener('click', () => openImport());
$('#import-back').addEventListener('click', () => impStep(1));

// Stap 1 → 2: regels lezen (koppen en OneNote-titels vallen weg), dubbele
// namen samenvoegen, en elke naam opzoeken.
$('#import-next').addEventListener('click', () => {
  const seen = new Map();
  for (const r of parsePages($('#import-text').value).flatMap((p) => p.rows)) {
    const k = m.compact(r.name);
    if (!seen.has(k)) seen.set(k, r);
    else if (!seen.get(k).qty && r.qty) seen.get(k).qty = r.qty;
  }
  if (!seen.size) { $('#import-text').focus(); return; }
  const rows = [...seen.values()].map((r) => {
    const match = matchRow(state, r.name);
    // Voorkeuze: een duidelijke kandidaat staat al aan. Dekt hij de hele naam
    // (meervoud, tikfout), dan de naam uit de lijst; anders de eigen naam.
    const pick = match.kind === 'choose' && match.strong ? match.options[0] : null;
    return { name: r.name, qty: r.qty, match, pick, cat: null, own: !(match.full), pasted: true, removed: null, searching: false };
  });
  // Meteen opslaan; de rijen met een nieuw product (impPending) blijven over om na te kijken.
  impInfo = saveImport(rows);
  impChecked = 0; impOpen = {};
  impRows = rows.filter((r) => impPending.has(r.product?.id));
  for (const r of impRows) r.start = rowState(r);
  setImpMode('todo');
  if (impRows.length) { renderImport(); impStep(2); } else { importDone(); impStep(3); }
});

// Alle geplakte regels opslaan met de beste keuze (zoals ze aan staan).
// - Gevonden (staat in de Productgids, naam of alias): het gidsproduct; al van jou: dat.
// - Klopt dit? / Niet gevonden: nieuw product komt in impPending (nakijken), tenzij
//   het al bestond (dan had de gebruiker het al).
// Hoeveelheid uit de tekst gaat mee (recordQty). Zet r.product.
// Geeft { read, found, had, added } voor de teksten.
function saveImport(rows) {
  const before = liveProductCount();
  let had = 0, found = 0;
  impPending = new Set();
  // Nieuw eigen product (of nieuw gidsproduct via een voorstel): nakijken in dit venster.
  const fresh = (make, name) => { const had = m.findProductByName(state, name); const p = make(); if (!had) impPending.add(p.id); return p; };
  const add = (opts) => fresh(() => m.addProduct(state, opts), opts.name);
  for (const r of rows) {
    let p = null;
    if (r.match.kind === 'found' && r.match.had) { p = r.match.product; had += 1; }
    else if (r.match.kind === 'found') { p = m.findGidsProduct(state, r.match.item.name) || m.addGidsProduct(state, r.match.item); found += 1; }
    else if (r.pick && !r.own) p = m.findGidsProduct(state, r.pick.name) || fresh(() => m.addGidsProduct(state, r.pick), r.pick.name);
    else if (r.pick) p = add({ name: r.name, cat: r.pick.cat, like: r.pick.name });
    else p = add({ name: r.name, cat: autoCat(r.name) });
    m.recordQty(state, p.id, r.qty, { first: true });
    r.product = p;
  }
  changed();
  return { read: rows.length, found, had, added: liveProductCount() - before };
}

// Tekst bij stap 3 (Klaar), na plakken of na Nakijken.
function importDone(saved = 0) {
  const left = impPending.size;
  const parts = [];
  if (impInfo) parts.push(`${count(impInfo.added, 'product staat', 'producten staan')} nu bij je producten` + (impInfo.had ? ` (en ${impInfo.had} had je al)` : '') + '.');
  const done = impChecked + saved;
  if (done) parts.push(`${count(done, 'product', 'producten')} nagekeken.`);
  parts.push(left ? `${count(left, 'product heb', 'producten heb')} je niet nagekeken: die blijven zoals Padvinker ze koos. Aanpassen kan later bij Wijzigen.` : impInfo ? 'Tik er een aan om hem op je lijst te zetten.' : 'Alles is nagekeken.');
  $('#import-done').textContent = parts.join(' ');
}

function renderImport() {
  if (impMode === 'todo') autoSaveTodo(); // Nakijken: wijzigingen meteen bewaren
  const found = impRows.filter((r) => r.match.kind === 'found');
  const choose = impRows.filter((r) => r.match.kind === 'choose');
  const none = impRows.filter((r) => r.match.kind === 'none');
  const left = impRows.filter((r) => !r.removed).length;
  if (impMode === 'review') {
    $('#import-summary').textContent = `${impRows.length} producten. ${found.length} staan in de Productgids. ` +
      'Kijk de rest na: tik aan waar het op lijkt, of laat het zo. Wat aan staat, is hoe het nu is. Wat je verandert, wordt pas bewaard bij Opslaan.';
  } else if (impInfo) {
    $('#import-summary').textContent = `${count(impInfo.read, 'product', 'producten')} gelezen en meteen bewaard met de beste keuze van Padvinker. ` +
      `Kijk nog ${count(left, 'product', 'producten')} na: tik ✓ Klopt als het goed is. Wat je aanpast, wordt meteen bewaard. ` +
      'Stoppen mag: wat je niet nakijkt, blijft zoals Padvinker het koos (aanpassen kan later bij Wijzigen).';
  } else {
    $('#import-summary').textContent = left
      ? `${count(left, 'product', 'producten')} om na te kijken. Tik ✓ Klopt als het goed is. Wat je aanpast, wordt meteen bewaard. Stoppen mag: wat je niet nakijkt, blijft hier staan.`
      : 'Alles is nagekeken.';
  }
  impButtons();
  // Open of dicht: zoals de gebruiker het zette (impOpen), anders de beginstand.
  const group = (title, hint, rows, open, rowFn) => rows.length ? h('details', {
    class: 'imp-group', open: impOpen[title] ?? open,
    ontoggle: (e) => { impOpen[title] = e.currentTarget.open; },
  },
    h('summary', {}, `${title} `, h('span', { class: 'count' }, `(${rows.length})`)),
    hint ? h('p', { class: 'hint' }, hint) : null,
    h('ul', { class: 'imp-list' }, rows.map(rowFn))) : null;
  // Scrollplek bewaren: na ✓ Klopt schuift de volgende kaart op de plek van de vorige.
  const box = $('#import-review');
  const scroll = box.scrollTop;
  box.replaceChildren(...[
    group('Klopt dit?', 'Tik op het product uit de Productgids waar het op lijkt.', choose, true, impRow),
    group('Niet gevonden', 'Zoek in de Productgids waar het op lijkt. Vind je niets, laat het dan leeg: dan leert Padvinker het in de winkel.', none, true, impRow),
    group('Gevonden', null, found, impMode === 'todo', impRow),
  ].filter(Boolean));
  box.scrollTop = scroll;
}

// Weghalen = het product meteen verwijderen (rechtsboven op de kaart), ook van
// het lijstje. De kaart blijft staan met "Weggehaald · Terugzetten" (removedLine),
// zodat de lijst niet verspringt.
function removeBtn(r) {
  if (r.removed || !r.product) return null;
  return h('button', {
    type: 'button', class: 'pill-sm danger imp-off', 'aria-label': `${r.product.name} weghalen`,
    onclick: () => { r.removed = m.removeProduct(state, r.product.id); changed(); renderImport(); },
  }, 'Weghalen');
}
function removedLine(r) {
  if (!r.removed) return null;
  return h('div', { class: 'imp-line' }, h('span', { class: 'imp-label' }, 'Weggehaald'), h('span', { class: 'imp-val' }, h('button', {
    type: 'button', class: 'pill-sm', 'aria-label': `${r.product.name} terugzetten`,
    onclick: () => { m.restoreProduct(state, r.product.id, r.removed); r.removed = null; changed(); renderImport(); },
  }, 'Terugzetten')));
}

// ✓ Klopt (rechtsonder op een kaart in impPending): deze ene kaart opslaan zoals hij
// aan staat; hij is daarmee nagekeken. Bij Nakijken verdwijnt de kaart; bij Categorieën
// nalopen blijft hij, met de nieuwe stand als beginstand.
function okBtn(r) {
  if (r.removed || !impPending.has(r.product?.id)) return null;
  return h('div', { class: 'imp-ok-row' }, h('button', {
    type: 'button', class: 'pill-btn imp-ok', 'aria-label': `${finalName(r)} klopt`,
    onclick: () => {
      saveRow(r, true);
      impChecked += 1;
      changed();
      impRows = impRows.filter((x) => x !== r);
      if (impMode === 'todo' && !impRows.length) { importDone(); impStep(3); return; }
      renderImport();
    },
  }, '✓ Klopt'));
}

// Eén kaart bij Klopt dit? / Niet gevonden. Titel = de naam die het product
// krijgt (finalName), met Weghalen. Daaronder rijen met een label ervoor
// (.imp-line, labels lijnen uit) en kleine pillen voor wat klikbaar is:
//   Categorie  de categorie die het krijgt (wijzig)
//   Lijkt op   voorstellen uit de Productgids als knopjes, en Zoeken…
//   Naam       alleen als het gekozen voorstel anders heet: beide namen als pil (nameLine)
function impRow(r) {
  const choose = (item) => { r.pick = r.pick === item ? null : item; r.cat = null; r.own = !sameName(r.name, item); renderImport(); };
  // Zelf een categorie (r.cat). Dan geen product uit de lijst (dat brengt zijn
  // eigen categorie mee), wel de eigen naam.
  // catChosen = zelf gekozen (wijzig of zoeken): dan geen melding "Niets gekozen" meer.
  const setCat = (cat) => { Object.assign(r, { cat, catChosen: true, pick: null, searching: false }); renderImport(); };
  const chooseCat = async () => {
    const cat = await pickCategory({ name: r.name, current: rowCat(r).id });
    if (cat) setCat(cat);
  };
  const chips = (r.match.options || []).map((o) => h('button', {
    type: 'button', class: r.pick === o ? 'chip on' : 'chip', 'aria-pressed': String(r.pick === o), onclick: () => choose(o),
  }, o.name));
  // Gekozen via zoeken (niet een van de voorstellen): ook als knopje tonen.
  if (r.pick && !(r.match.options || []).includes(r.pick)) {
    chips.unshift(h('button', { type: 'button', class: 'chip on', 'aria-pressed': 'true', onclick: () => choose(r.pick) }, r.pick.name));
  }
  // Niet gevonden: zoekveld meteen open, tot er iets gekozen is.
  const searchOpen = r.searching || (r.match.kind === 'none' && !r.pick && !r.cat);
  // Zoeken…: veld openen en de cursor er meteen in zetten.
  if (!searchOpen) chips.push(h('button', { type: 'button', class: 'chip ghost', onclick: () => {
    r.searching = true;
    impFocus = r;
    renderImport();
  } }, 'Zoeken…'));
  const search = r.removed || !searchOpen ? null : knownSearch((item) => { r.searching = false; choose(item); }, undefined, setCat, r.name);
  // Net op Zoeken… getikt: cursor in het veld, zodra de rij in de pagina staat.
  if (search && impFocus === r) {
    impFocus = null;
    queueMicrotask(() => search.querySelector('.imp-search').focus());
  }
  const c = rowCat(r);
  return h('li', { class: r.removed ? 'imp-row off' : 'imp-row' },
    // Titel = de naam in je lijst (finalName); weggehaald: de naam van het product.
    h('div', { class: 'imp-top' }, h('span', { class: 'imp-name' }, r.removed ? r.product.name : finalName(r)), removeBtn(r)),
    removedLine(r),
    // Belangrijkste eerst: welke categorie het product krijgt, en wijzig.
    r.removed ? null : impLine('Categorie', h('b', {}, c.name), c.guess ? ' (gok)' : '', ' ',
      h('button', { type: 'button', class: 'pill-sm', onclick: chooseCat, 'aria-label': `Categorie van ${r.name} wijzigen` }, 'wijzig')),
    // Lijkt op: de voorstellen, en het zoekveld als dat open is (bij Niet gevonden meteen).
    r.removed ? null : impLine('Lijkt op', chips.length ? h('div', { class: 'chips imp-chips' }, chips) : null, search),
    nameLine(r),
    r.removed || r.pick || r.catChosen || searchOpen ? null : doubtNote(r, c),
    okBtn(r));
}

// Eén rij op een kaart: label links (vaste breedte), inhoud rechts.
function impLine(label, ...content) {
  return h('div', { class: 'imp-line' }, h('span', { class: 'imp-label' }, label), h('span', { class: 'imp-val' }, ...content));
}

// Grijze regel "Niets gekozen" als er voorstellen zijn maar niets aan staat:
// waarom Padvinker twijfelt (r.match.doubt, zie doubtOf in match.js), wat je
// kunt doen, en wat er gebeurt als je niets doet. c = rowCat(r).
function doubtNote(r, c) {
  const d = r.match.doubt;
  if (!d) return null;
  const why = {
    part: `${d.a} is maar een deel van de naam, dus Padvinker weet het niet zeker.`,
    tie: `${d.a} en ${d.b} passen allebei even goed.`,
    typo: 'er is alleen iets gevonden door een tikfout aan te nemen.',
    vega: 'er is niets precies gevonden; Vleesvervanger is een algemene keus voor vega.',
    likely: `${d.a} past waarschijnlijk, maar staat nu niet aan.`,
  }[d.kind];
  const act = d.kind === 'tie' || d.kind === 'typo' ? 'Tik aan wat klopt' : 'Tik het aan als het klopt';
  // Alles is al bewaard (ook na plakken): doe je niets, dan blijft het zo.
  const rest = `blijft het ${c.name}${c.guess ? ' (gok)' : ''}`;
  return h('p', { class: 'hint imp-doubt' }, h('b', {}, 'Niets gekozen: '), why,
    ` ${act}, zoek iets anders, of kies bij wijzig zelf een categorie. Doe je niets, dan ${rest}.`);
}

// Categorie die een rij krijgt: van het gekozen product, anders de zelf gekozen,
// anders die van het product uit de lijst (Gevonden) of de huidige categorie van
// het product (Categorieën nalopen: daar verandert dan niets), anders de gok
// (autoCat, net als bij Toevoegen). Geeft { id, name, guess }.
function rowCat(r) {
  // Geplakte rij: de categorie van het product is zelf al een gok (autoCat);
  // die tellen we niet als "bekend", zodat "(gok)" blijft staan.
  const id = r.pick?.cat || r.cat || r.match.item?.cat || (r.pasted ? null : r.product?.cat) || r.match.product?.cat;
  const cat = id || autoCat(r.name);
  return { id: cat, name: category(cat).name, guess: !id && cat !== OTHER };
}

// Naam die het product krijgt (de titel van de kaart): die uit de Productgids
// als die gekozen is en r.own uit staat, anders de geplakte (of huidige) naam.
const finalName = (r) => (r.pick && !r.own ? r.pick.name : r.name);

// Rij "Naam", alleen als er een voorstel gekozen is met een andere naam: beide
// namen als pil, de naam die het product krijgt staat aan (= de titel).
//   eigen (geplakte of huidige) naam → r.own = true;
//   naam uit de Productgids → r.own = false.
// Zo blijft de geplakte naam altijd zichtbaar en met één tik terug te kiezen.
function nameLine(r) {
  if (r.removed || !r.pick || sameName(r.name, r.pick)) return null;
  const pill = (name, own) => h('button', {
    type: 'button', class: r.own === own ? 'chip on' : 'chip', 'aria-pressed': String(r.own === own),
    'aria-label': `Naam ${name} gebruiken`,
    onclick: () => { if (r.own !== own) { r.own = own; renderImport(); } },
  }, name);
  return impLine('Naam', h('div', { class: 'chips imp-chips' }, pill(r.name, true), pill(r.pick.name, false)));
}
const sameName = (a, b) => m.compact(a) === m.compact(b.name);

// Zoekveld in de Productgids met treffers als knopjes (ook voor "Waar lijkt het op?").
// Geen treffers: een tip om een algemener woord te proberen. Met onCat(id):
// is de zoekterm een categorie of een zoekwoord ervan ("vegetarisch", "zuivel"),
// dan staat eronder de link "Of kies de categorie …".
// context = naam van het product (de kaart): wat daarbij past komt vooraan
// (searchKnown). Eerst 6 knopjes; "Meer (n)…" toont de rest.
const SHOW_HITS = 6;
function knownSearch(onPick, placeholder = 'Waar lijkt het op? Bijv. olie, koekjes', onCat = null, context = '') {
  const results = h('div', { class: 'chips imp-chips' });
  const catHit = h('div', {});
  const input = h('input', {
    type: 'search', class: 'imp-search', placeholder, autocapitalize: 'off', enterkeyhint: 'search',
    'aria-label': 'Zoeken in de Productgids',
    oninput: () => {
      const q = input.value.trim();
      const hits = q ? searchKnown(q, Infinity, context) : [];
      const cat = onCat && q ? categoryByText(q) : null;
      const chip = (c) => h('button', { type: 'button', class: 'chip', onclick: () => onPick(c) }, c.name);
      const more = hits.length > SHOW_HITS ? h('button', {
        type: 'button', class: 'chip ghost',
        onclick: (e) => { e.currentTarget.replaceWith(...hits.slice(SHOW_HITS).map(chip)); },
      }, `Meer (${hits.length - SHOW_HITS})…`) : null;
      results.replaceChildren(...(q && !hits.length && !cat
        ? [h('span', { class: 'hint' }, 'Niets gevonden. Probeer een algemener woord, zoals maaltijd, snack of brood.')]
        : [...hits.slice(0, SHOW_HITS).map(chip), more].filter(Boolean)));
      catHit.replaceChildren(...(cat ? [h('button', { type: 'button', class: 'link-btn imp-owncat', onclick: () => onCat(cat.id) },
        'Of kies de categorie ', h('b', {}, cat.name))] : []));
    },
    onkeydown: (e) => { if (e.key === 'Enter') e.preventDefault(); },
  });
  return h('div', { class: 'imp-searchbox' }, input, results, catHit);
}

// Eén kaart opslaan zoals hij aan staat (✓ Klopt, of Opslaan voor een gewijzigde
// kaart). done = nagekeken: uit impPending.
// - naam = finalName(r) (uit de lijst of je eigen/geplakte naam). Heeft een ander
//   product die naam al, dan blijft de huidige naam staan (geen dubbele namen);
//   die naam komt in kept voor de melding;
// - artikel gekozen: categorie van dat artikel, en like als de naam anders is;
// - zelf een categorie: die categorie, like weg.
// Geeft true als er iets veranderde.
function saveRow(r, done, kept = []) {
  const p = r.product;
  const ch = {};
  let want = finalName(r);
  if (m.compact(want) !== m.compact(p.name)) {
    const other = m.findProductByName(state, want);
    if (other && other.id !== p.id) { kept.push(want); want = p.name; } else ch.name = want;
  }
  // Zelfde naam als het gekozen gidsartikel → gidsproduct (gid), tenzij een ander product
  // dat gidsartikel al is; anders eigen product dat erop lijkt (like).
  const g = r.pick && m.findGidsProduct(state, r.pick.name);
  const asGids = !!r.pick && m.compact(want) === m.compact(r.pick.name) && (!g || g.id === p.id);
  if (r.pick) Object.assign(ch, { cat: r.pick.cat, like: asGids ? '' : r.pick.name, gid: asGids ? r.pick.name : '' });
  else if (r.cat) Object.assign(ch, { cat: r.cat, like: '', gid: '' });
  // Alleen wat echt anders is (bijv. like stond er al).
  for (const [k, v] of Object.entries(ch)) if ((p[k] || '') === v) delete ch[k];
  if (done) impPending.delete(p.id);
  if (!Object.keys(ch).length) return false;
  m.updateProduct(state, p.id, ch);
  return true;
}

// Nakijken: elke wijziging op een kaart meteen bewaren (de kaart blijft tot
// ✓ Klopt). Aangeroepen na elke keuze (renderImport).
function autoSaveTodo() {
  let n = 0;
  for (const r of impRows) {
    if (r.removed || rowState(r) === r.start) continue;
    saveRow(r, false);
    r.start = rowState(r);
    n += 1;
  }
  if (n) changed();
}

// Categorieën nalopen → Opslaan: alle kaarten die anders zijn dan hun
// beginstand (zo'n product is daarmee ook nagekeken). Venster dicht, en
// onderin kort hoeveel er is aangepast.
function saveReview() {
  let n = 0;
  const kept = []; // namen die niet konden wijzigen (bestaan al)
  for (const r of impRows) {
    if (r.removed || rowState(r) === r.start) continue;
    if (saveRow(r, true, kept)) n += 1;
  }
  if (n) changed();
  impDlg.close();
  const keptText = kept.length ? ` ${kept.join(', ')} bestond al als product; daarom bleef de eigen naam staan.` : '';
  showToast((n ? `${count(n, 'product', 'producten')} aangepast.` : 'Niets veranderd.') + keptText);
}
$('#import-go').addEventListener('click', saveReview);

// ---------- "Hoeveel": vrije tekst met suggesties ----------
function qtyField(item) {
  const chips = h('div', { class: 'qty-chips', hidden: true });
  const input = h('input', {
    class: 'qty', value: item.qty || '', placeholder: 'hoeveel', inputmode: 'text',
    enterkeyhint: 'done', 'aria-label': `Hoeveel ${item.product.name}`,
    onchange: (e) => { m.setQty(state, item.id, e.target.value); scheduleSave(); },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
    onfocus: () => {
      const opts = m.qtySuggestions(item.product, defaultQty(item.product));
      chips.replaceChildren(...opts.map((v) => h('button', {
        type: 'button', class: 'chip',
        onpointerdown: (e) => e.preventDefault(), // focus blijft in het veld
        onclick: () => { input.value = v; m.setQty(state, item.id, v); input.blur(); changed(); },
      }, v)));
      chips.hidden = opts.length === 0;
    },
    onblur: () => setTimeout(() => { chips.hidden = true; }, 150),
  });
  return [input, chips];
}

// ---------- Alles opnieuw tekenen ----------
function render() {
  applyCollapsed();
  renderStoreFirst();
  renderOwnList();
  if (currentView === 'compose') { renderSearch(); renderMiniList(); }
  renderTabCount();
  if (currentView === 'shop') renderShop();
  if (currentView === 'settings') stores.render();
  wake.update();
}

// Welkomstwizard (onboarding.js): "Ik plak mijn lijst" → Lijst plakken;
// "Ik begin met typen" → de Zoeken-pagina met het toetsenbord open.
function startWith(kind) {
  if (kind === 'paste') openImport();
  else { showView('compose'); q.focus(); }
}

// Teller op de tab Winkelen: hoeveel er nog op de lijst staat (niet afgevinkt).
function renderTabCount() {
  const n = m.listItems(state).filter((i) => !i.checked).length;
  $('#tab-count').textContent = n ? String(n) : '';
}

// ---------- Product bewerken (naam, plek, lijkt op, categorie, foto) ----------
const dlg = $('#product-dialog');
const form = dlg.querySelector('form');
// Soort: een chip die het categorie-sheet opent (waarde in een verborgen veld).
let editing = null; // { id, imageId, newBlob, removed, resetCount, newSpots: { storeId: [naam] }, telling: fotoTelling() of undefined }

// ---------- Plek kiezen in de dialog (manier A: zelf aangeven) ----------
// Per winkel een rij chips: "Automatisch" (Padvinker gokt via producten die
// erop lijken en leert in de winkel), een bestaande plek, of "+ Nieuw".
// Een gekozen plek is de eigen plek van dit product; andere producten volgen
// vanzelf als ze erop lijken (routeInfo 'like').
// Onder elke winkel staat waar Padvinker het product zoekt. Dat is geen aparte
// logica: we passen de keuzes toe op een kopie van de state en vragen
// routeInfo/placeText (zelfde code als sorteren en labels in de winkel).
// Daarboven: Lijkt op (product uit de Productgids) en de categorie.

function dialogCat() { return form.elements.cat.value; }

// Lijkt op + categorie. Lijkt op is altijd te kiezen, ook als de naam zelf op
// de Productgids staat (bijv. gedroogde Cranberries die bij de Rozijnen
// liggen). Zonder eigen keuze toont de knop dan het product van de lijst zelf.
function renderDialogCat() {
  const name = form.elements.name.value.trim();
  const own = catalogMatch(name);   // de naam zelf op de Productgids, of null
  const known = !!own;
  const like = form.elements.like.value;
  // Kort label op de chip (▾ via CSS); de uitleg staat achter ⓘ (#cat-why).
  const label = like || own?.name || 'Kiezen…';
  $('#dlg-like').replaceChildren(h('button', {
    type: 'button', class: `chip like-chip${like ? ' on' : own ? '' : ' ghost'}`,
    onclick: async () => {
      const r = await pickLike({ name, current: like || own?.name || '', currentCat: dialogCat() });
      // Het product met de eigen naam gekozen: geen aparte "lijkt op" nodig.
      if (r?.item && own && m.compact(r.item.name) === m.compact(own.name)) { form.elements.like.value = ''; form.elements.cat.value = r.item.cat; }
      else if (r?.item) { form.elements.like.value = r.item.name; form.elements.cat.value = r.item.cat; }
      else if (r?.cat) { form.elements.like.value = ''; form.elements.cat.value = r.cat; }
      if (r) { renderDialogCat(); renderSpotPickers(); }
    },
  }, label));
  $('#dlg-cat').replaceChildren(catChip(dialogCat(), async () => {
    const cat = await pickCategory({ name, current: dialogCat() });
    // Zelf een categorie gekozen: die telt, niet meer die van "lijkt op".
    if (cat) { form.elements.cat.value = cat; if (cat !== catalogMatch(like)?.cat) form.elements.like.value = ''; renderDialogCat(); renderSpotPickers(); }
  }));
  $('#cat-why').textContent = like
    ? `Lijkt op ${like}: de categorie is daarvan overgenomen. Zo weet Padvinker beter waar het ligt.`
    : known
    ? 'Staat in de Productgids; daar komt de categorie vandaan. Zo weet Padvinker beter waar het ligt.'
    : 'Kies op welk product uit de Productgids dit lijkt: dan neemt Padvinker de categorie over en weet hij beter waar het ligt.';
  renderTipRow(); // de schatting hangt van naam en categorie af
}

// Keuzes uit de dialog: [{ storeId, value }]; value = spotId, 'new:Naam' of '' (automatisch).
function spotChoices() {
  return [...$('#spot-pickers').querySelectorAll('.spot-picker')].map((box) => ({
    storeId: box.dataset.store,
    value: box.dataset.value,
  }));
}

// Keuzes toepassen op st (de echte state bij Bewaren, of een kopie voor "Ligt volgens mij bij").
// Een andere plek kiezen (ook Automatisch) wist de geleerde volgorde (setProductSpot).
function applySpotChoices(st, productId, choices) {
  for (const { storeId, value } of choices) {
    const cur = m.getPlacement(st, storeId, productId)?.spotId || '';
    const spotId = value.startsWith('new:') ? m.findOrAddSpot(st, storeId, value.slice(4)).id : value;
    if (spotId !== cur) m.setProductSpot(st, storeId, productId, spotId || null);
  }
}

// Per winkel chips over meerdere regels, zodat alle plekken in beeld zijn (1.6.5.4):
// Automatisch, de plekken van de winkel, nieuwe plekken uit dit venster en "+ Nieuw".
// De gekozen waarde staat in data-value van .spot-picker (spotChoices leest hem).
// Bij de eerste winkel staat ⓘ (Hoe werkt de volgorde?).
function renderSpotPickers() {
  if (!editing) return;
  const id = editing.id;
  const box = $('#spot-pickers');
  const prev = new Map(spotChoices().map((c) => [c.storeId, c]));
  box.replaceChildren(...m.listStores(state).map((s, i) => {
    const saved = m.getPlacement(state, s.id, id)?.spotId || '';
    const value = prev.get(s.id)?.value ?? saved;
    const choose = (v) => { picker.dataset.value = v; renderSpotPickers(); renderOrderRows(); };
    const chip = (v, text) => h('button', {
      type: 'button', class: `chip${v === value ? ' on' : ''}`, 'aria-pressed': String(v === value),
      onclick: () => choose(v),
    }, text);
    // + Nieuw: naam vragen; bestaat hij al, dan die plek kiezen.
    const addNew = async () => {
      const typed = await ask({ title: `Nieuwe plek in ${s.name}`, yes: 'Toevoegen', input: { label: 'Naam van de plek', placeholder: 'Bijv. Gangpad 4 of Bij het bier' } });
      const name = m.capFirst((typed || '').trim());
      if (!name || !editing) return;
      const existing = s.spots.find((x) => m.compact(x.name) === m.compact(name));
      if (existing) return choose(existing.id);
      const mine = editing.newSpots[s.id] || [];
      if (!mine.some((n) => m.compact(n) === m.compact(name))) editing.newSpots[s.id] = [...mine, name];
      choose(`new:${name}`);
    };
    const band = h('div', { class: 'chips edit-spots', role: 'group', 'aria-label': `Plek in ${s.name}` },
      chip('', 'Automatisch'),
      s.spots.map((sp) => chip(sp.id, sp.name)),
      (editing.newSpots[s.id] || []).map((n) => chip(`new:${n}`, `${n} (nieuw)`)),
      h('button', { type: 'button', class: 'chip ghost', onclick: addNew }, '+ Nieuw'));
    // Voor de plek staat wie dat zegt: "Zelf gekozen:", "Geleerd in de winkel:" of "Padvinker
    // denkt:" (label uit m.placeText). Onbekend: alleen "plek nog onbekend", zonder voorloper.
    const pv = spotPreview({ storeId: s.id, value });
    const picker = h('div', { class: 'spot-picker', 'data-store': s.id, 'data-value': value },
      h('div', { class: 'edit-sub' }, h('span', { class: 'field-label' }, `Plek in ${s.name}`),
        i === 0 ? h('button', { type: 'button', class: 'link-btn help-btn edit-i', 'aria-label': 'Hoe werkt de volgorde?', title: 'Hoe werkt de volgorde?', onclick: () => helpSheet.showModal() }, 'ⓘ') : null),
      band,
      h('p', { class: 'spot-now' }, pv.dataset.label ? h('b', {}, `${pv.dataset.label} `) : null, pv),
      // Ingang naar de handleiding "Klopt de volgorde niet?" (1.13.0), één keer (bij de eerste winkel).
      i === 0 ? h('p', { class: 'order-help' }, h('button', { type: 'button', class: 'link-btn', onclick: guideFromEdit }, 'Klopt de volgorde niet?')) : null);
    return picker;
  }));
}

// ▸ Meer → geleerde volgorde per winkel: "Volgorde in Jumbo  42% van de route  Wissen".
// Het procent is de plaats op de route zoals de app hem gebruikt (m.learnedPercent:
// 0 = ingang, 100 = kassa, binnen de plek). Wissen gebeurt pas bij Bewaren
// (editing.clearOrder), met Ongedaan maken. Kies je een andere plek, dan vervalt de
// geleerde volgorde toch al (setProductSpot); dat staat er dan bij.
function renderOrderRows() {
  if (!editing) return;
  const id = editing.id;
  const choices = new Map(spotChoices().map((c) => [c.storeId, c.value]));
  const rows = m.listStores(state).map((s) => {
    const pct = m.learnedPercent(state, s.id, id);
    const saved = m.getPlacement(state, s.id, id)?.spotId || '';
    const label = h('span', { class: 'field-label' }, `Volgorde in ${s.name}`);
    if (pct == null) return h('p', { class: 'order-row' }, label, h('span', { class: 'order-val muted' }, 'nog niet geleerd'));
    if ((choices.get(s.id) ?? saved) !== saved) {
      return h('p', { class: 'order-row' }, label, h('span', { class: 'order-val muted' }, 'opnieuw leren (andere plek)'));
    }
    const toggle = (on) => { on ? editing.clearOrder.add(s.id) : editing.clearOrder.delete(s.id); renderOrderRows(); };
    return editing.clearOrder.has(s.id)
      ? h('p', { class: 'order-row' }, label, h('span', { class: 'order-val muted' }, 'wordt gewist bij Bewaren'),
        h('button', { type: 'button', class: 'link-btn', onclick: () => toggle(false) }, 'Ongedaan maken'))
      : h('p', { class: 'order-row' }, label, h('span', { class: 'order-val' }, `${pct}% van de route`),
        h('button', { type: 'button', class: 'link-btn', onclick: () => toggle(true) }, 'Wissen'));
  });
  $('#order-rows').replaceChildren(...rows);
}

// Waar Padvinker het product zoekt na Bewaren, uit routeInfo op een kopie.
// choice = de keuze zoals hij nu getekend wordt (niet uit het oude scherm lezen).
function spotPreview(choice) {
  const copy = structuredClone(state);
  m.updateProduct(copy, editing.id, { cat: dialogCat(), like: form.elements.like.value });
  applySpotChoices(copy, editing.id, [choice]);
  return spotText(copy, choice.storeId, editing.id);
}

// Foto in het Wijzigen-venster. url = eigen foto; fallback = plaatje uit de productgids
// (alleen als voorbeeld: dat is geen eigen foto, dus geen "Weghalen" en de knop blijft
// "Foto toevoegen"). Een eigen foto vervangt het gidsplaatje overal.
function showDialogPhoto(url, fallback = null) {
  const img = $('#dialog-photo');
  const src = url || fallback;
  img.hidden = !src;
  if (src) img.src = src;
  img.classList.toggle('gids', !url && !!fallback); // doorzichtig plaatje: niet bijsnijden
  $('#dialog-photo-none').hidden = !!src; // niets: 📷 in het vierkantje
  // Vierkantje: met foto of plaatje toont een tik hem groot, leeg opent het de fotokiezer.
  $('#photo-square').classList.toggle('zoom', !!src);
  $('#photo-square').setAttribute('aria-label', url ? 'Foto groot tonen' : src ? 'Plaatje groot tonen' : 'Foto kiezen of maken');
  $('#photo-remove').hidden = !url;
  $('#photo-pick-text').textContent = url ? 'Foto wijzigen' : 'Foto toevoegen';
}
// Plaatje uit de gids voor het product dat nu in het venster staat (op naam of "lijkt op").
function dialogGidsPlaatje() {
  const p = state.products[editing?.id];
  return (p?.gid && gidsPlaatje(p.gid)) || gidsPlaatje(form.elements.name.value) || gidsPlaatje(form.elements.like.value) || (p?.like ? gidsPlaatje(p.like) : null);
}

// Gidsproduct in Wijzigen: regel "Uit de Productgids: Slamix" met Gidsnaam terugzetten
// (alleen als de naam nu anders is) en + Variant; Lijkt op en Categorie verborgen,
// want die komen uit de gids. Eigen product: andersom.
function showGidsRow() {
  const p = state.products[editing?.id];
  const gid = p?.gid || '';
  $('#gids-row').hidden = !gid;
  $('#like-field').hidden = !!gid;
  $('#soort-field').hidden = !!gid;
  if (gid) $('#cat-why').hidden = true;
  $('#gids-name').textContent = gid;
  $('#gids-reset-name').hidden = !gid || m.compact(form.elements.name.value) === m.compact(gid);
}
form.elements.name.addEventListener('input', () => { if (editing) showGidsRow(); });
$('#gids-reset-name').addEventListener('click', () => {
  const p = state.products[editing?.id];
  if (!p?.gid) return;
  form.elements.name.value = p.gid; // bewaard bij Bewaren, zoals elke wijziging
  showGidsRow();
});
// + Variant: een eigen product dat op dit gidsartikel lijkt ("Slamix Italiaans").
// Het venster gaat dicht (wijzigingen vervallen); de melding biedt "Op de lijst".
$('#variant-add').addEventListener('click', async () => {
  const p = state.products[editing?.id];
  if (!p?.gid) return;
  const typed = await ask({ title: `Variant van ${p.gid}`, yes: 'Toevoegen', input: { label: 'Naam van de variant', value: `${p.gid} ` } });
  const name = (typed || '').trim();
  if (!name || m.compact(name) === m.compact(p.gid)) return;
  if (m.findProductByName(state, name)) { tell('Die naam bestaat al', `${name} hoort bij ${m.findProductByName(state, name).name}.`); return; }
  const item = catalogItem(p.gid) || { name: p.gid, cat: p.cat };
  const v = m.addVariant(state, item, name);
  editing = null;
  dlg.close();
  changed();
  showToast(`${v.name} gemaakt (lijkt op ${p.gid}).`, 'Op de lijst', () => addPicked(v));
});

async function editProduct(id) {
  const p = state.products[id];
  // clearOrder: winkels (storeId) waarvan de geleerde volgorde bij Bewaren gewist wordt.
  editing = { id, imageId: p.imageId, newBlob: null, removed: false, resetCount: false, newSpots: {}, clearOrder: new Set(), aka: [...(p.aka || [])] };
  // Foto-limiet: het aantal foto's alvast op de achtergrond ophalen, zodat een
  // tik op 📷 meteen kan melden dat de fotomap vol is (zie #photo-pick).
  if (getBackend()) { const ed = editing; fotoTelling().then((t) => { ed.telling = t; }); }
  showBought(p.useCount || 0);
  form.elements.name.value = p.name;
  form.elements.name.setCustomValidity('');
  form.elements.cat.value = category(p.cat).id;
  form.elements.like.value = p.like || '';
  $('#edit-tip').value = p.tipDays ?? '';
  $('#edit-aka').value = '';
  renderAka();
  $('#cat-why').hidden = true; // uitleg (ⓘ) dicht bij openen
  $('#cat-why-btn').setAttribute('aria-expanded', 'false');
  renderDialogCat();
  showGidsRow();
  // Per winkel: zelf een plek kiezen, of automatisch (lijkt op, en leren).
  $('#spot-pickers').replaceChildren();
  renderSpotPickers();
  renderOrderRows();
  // ▸ Meer: dicht, behalve bij een eigen product zonder "lijkt op" (daar moet je iets kiezen).
  // De korte uitleg achter "Meer" zegt wat erin staat.
  $('#edit-more').open = !p.gid && !p.like;
  $('#edit-more-hint').textContent = p.gid ? 'gids, in huis, gekocht, volgorde' : 'lijkt op, categorie, in huis, gekocht, volgorde';
  $('#photo-input').value = '';
  showDialogPhoto(await imageUrl(p.imageId), dialogGidsPlaatje());
  $('#edit-home').checked = isHome(state.products[editing.id]);
  editing.snapshot = dialogValues();
  dlg.returnValue = '';
  dlg.showModal();
}

// Suggesties tot … dagen na aankoop (product.tipDays). De schatting staat als grijze tekst in
// het lege veld en hangt af van naam en categorie. Waar Padvinker niets over zegt (non-food),
// is er geen veld.
function renderTipRow() {
  const guess = tipLimit({ name: form.elements.name.value, cat: form.elements.cat.value }, false);
  $('#tip-row').hidden = !guess && !$('#edit-tip').value;
  $('#edit-tip').placeholder = guess ? String(guess.days) : '';
}
$('#edit-tip').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, ''); });
const tipValue = () => { const v = $('#edit-tip').value; return v === '' ? undefined : Number(v); };

// ---------- Ook bekend als (product.aka, v1.24.0) ----------
// Andere namen voor dit product, om een recept of geplakte lijst te herkennen. editing.aka is de
// lijst in het venster; pas bij Bewaren gaat hij naar het product (setAka in saveEdit).
function renderAka(message = '') {
  $('#aka-chips').hidden = !editing.aka.length;
  $('#aka-chips').replaceChildren(...editing.aka.map((name) => h('button', {
    type: 'button', class: 'chip', 'aria-label': `${name} weghalen`,
    onclick: () => { editing.aka = editing.aka.filter((a) => a !== name); renderAka(); $('#edit-aka').focus({ preventScroll: true }); },
  }, `${name} ✕`)));
  $('#aka-msg').textContent = message;
  $('#aka-msg').hidden = !message;
}
// Naam uit het veld erbij. Geeft false als hij al van een ander product is (met uitleg eronder).
function takeAka() {
  const name = m.capFirst($('#edit-aka').value.trim());
  if (!name) { renderAka(); return true; }
  const item = catalogMatch(name);
  const other = m.findProductByName(state, name) || (item && m.findGidsProduct(state, item.name));
  if (other && other.id !== editing.id) {
    const where = m.compact(other.name) === m.compact(name) ? `Er is al een product ${other.name}.` : `${name} hoort al bij ${other.name}.`;
    renderAka(`${where} Is dat hetzelfde als dit product? Gebruik dan Samenvoegen met…`);
    return false;
  }
  const have = [form.elements.name.value, ...editing.aka].map(m.compact);
  if (!have.includes(m.compact(name))) editing.aka.push(name);
  $('#edit-aka').value = '';
  renderAka();
  return true;
}
$('#aka-add').addEventListener('click', () => { if (editing) { takeAka(); $('#edit-aka').focus({ preventScroll: true }); } });
// Enter voegt de naam toe in plaats van het venster te bewaren.
$('#edit-aka').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (editing) takeAka(); } });

// Teller "× gekocht": op 0 zetten gebeurt pas bij Bewaren.
function showBought(n) {
  $('#bought-row').hidden = !n;
  $('#bought-text').textContent = editing?.resetCount
    ? `${n}× gekocht → wordt 0 bij Bewaren`
    : `${n}× gekocht (zo vaak afgevinkt in de winkel)`;
  $('#bought-reset').hidden = !!editing?.resetCount;
}
$('#bought-reset').addEventListener('click', () => {
  if (!editing) return;
  editing.resetCount = true;
  showBought(state.products[editing.id]?.useCount || 0);
});

// Wat er in het venster staat, om wijzigingen te herkennen.
function dialogValues() {
  return JSON.stringify([form.elements.name.value, form.elements.cat.value, form.elements.like.value, $('#edit-home').checked, $('#edit-tip').value, editing?.aka, $('#edit-aka').value.trim(), spotChoices()]);
}
function dialogChanged() {
  return !!editing && (editing.newBlob || editing.removed || editing.resetCount || editing.clearOrder.size > 0 || dialogValues() !== editing.snapshot);
}

// "Klopt de volgorde niet?" in Wijzigen: de handleiding opent als laag over de app, maar
// Wijzigen is een modale dialog en zou erboven blijven. Dus eerst Wijzigen sluiten, met
// dezelfde vraag als bij ernaast tikken, dan de handleiding. Verder bewerken = geen van beide.
async function guideFromEdit() {
  const save = dialogChanged() ? await askSave() : false;
  if (save === null) return;
  if (save) {
    form.requestSubmit(form.querySelector('button[value="save"]'));
  } else {
    editing = null;
    dlg.close();
  }
  openGuide('#klopt-niet');
}

// Ernaast tikken: zonder wijzigingen sluiten, anders eerst vragen.
closeOnBackdrop(dlg, async () => {
  const save = dialogChanged() ? await askSave() : false;
  if (save === null) return; // verder bewerken
  if (save) {
    form.requestSubmit(form.querySelector('button[value="save"]'));
    return;
  }
  editing = null;
  dlg.close();
});

// Foto-limiet (Padvinker-opslag, database 2.1): is de fotomap van het gezin
// vol, dan geen nieuwe foto. Een foto vervangen mag (de oude gaat weg).
// Offline of niet te bepalen: toelaten (de database controleert ook nog).
// Wordt het een extra foto? Niet als het product al een foto heeft (vervangen)
// of als er in dit venster al een nieuwe gekozen is.
const isNewPhoto = (ed) => !(ed.imageId && !ed.removed) && !ed.newBlob;
const fotoMapVolMelding = (t) =>
  tell('Jullie fotomap is vol', `Er staan ${t.fotos} van de ${t.max} foto's in. Haal eerst een foto weg bij een ander product, of vervang een bestaande foto.`);

// Vangnet na het kiezen: was het aantal bij de tik nog niet bekend (trage
// verbinding), dan hier alsnog controleren.
$('#photo-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';   // dezelfde foto nog eens kiezen geeft weer een change
  if (!file || !editing) return;
  const ed = editing;
  if (getBackend() && isNewPhoto(ed)) {
    const t = await fotoTelling();
    if (t) ed.telling = t;
    if (fotoMapVol(t, true)) { fotoMapVolMelding(t); return; }
  }
  if (editing !== ed) return;   // venster intussen gesloten
  editing.newBlob = await resizeImage(file);
  editing.removed = false;
  showDialogPhoto(URL.createObjectURL(editing.newBlob));
});
// De knop, en het vierkantje als dat leeg is, openen de bestandskiezer (iPhone: foto maken of
// kiezen). Staat er een foto of plaatje in het vierkantje, dan toont een tik erop hem groot.
// Is de fotomap vol (aantal opgehaald bij het openen van het venster), dan eerst
// de melding en geen camera. Geen await hier: de iPhone opent de kiezer alleen
// direct na de tik.
for (const sel of ['#photo-pick', '#photo-square']) $(sel).addEventListener('click', () => {
  const shown = $('#dialog-photo');
  if (sel === '#photo-square' && !shown.hidden && shown.naturalWidth) {
    openBigPhoto(shown.src, !shown.classList.contains('gids'));
    return;
  }
  if (editing && isNewPhoto(editing) && fotoMapVol(editing.telling, true)) { fotoMapVolMelding(editing.telling); return; }
  $('#photo-input').click();
});

$('#photo-remove').addEventListener('click', () => {
  if (!editing) return;
  editing.newBlob = null;
  editing.removed = true;
  showDialogPhoto(null, dialogGidsPlaatje());
});

form.elements.name.addEventListener('input', () => form.elements.name.setCustomValidity(''));
// ⓘ naast Lijkt op: de uitleg over lijkt op en categorie tonen of verbergen.
$('#cat-why-btn').addEventListener('click', () => {
  const why = $('#cat-why');
  why.hidden = !why.hidden;
  $('#cat-why-btn').setAttribute('aria-expanded', String(!why.hidden));
});
// Naam gewijzigd: misschien staat hij nu (niet meer) op de Productgids.
form.elements.name.addEventListener('change', () => { if (editing) renderDialogCat(); });

form.addEventListener('submit', async (e) => {
  const ed = editing;
  if (!ed || e.submitter?.value !== 'save') { editing = null; return; }
  const name = form.elements.name.value.trim();
  const other = m.findProductByName(state, name);
  if (!name || (other && other.id !== ed.id)) {
    e.preventDefault(); // dialoog blijft open
    form.elements.name.setCustomValidity(!name ? 'Een naam is verplicht.'
      : m.compact(other.name) === m.compact(name) ? `Er bestaat al een product "${name}".` : `"${name}" hoort al bij ${other.name}.`);
    form.elements.name.reportValidity();
    return;
  }
  // Nog een andere naam in het veld: die hoort er ook bij. Kan dat niet, dan blijft het venster open.
  if (!takeAka()) {
    e.preventDefault();
    $('#edit-more').open = true;
    $('#aka-msg').scrollIntoView({ block: 'nearest' });
    return;
  }
  editing = null;
  saveDone = saveEdit(ed, name);
});
// Het bewaren zelf (met foto duurt het even). saveDone: Samenvoegen wacht tot dit klaar is.
let saveDone = Promise.resolve();
async function saveEdit(ed, name) {
  let imageId = ed.imageId;
  if (ed.newBlob || ed.removed) {
    if (imageId) { await photos.remove(imageId); urlCache.delete(imageId); }
    imageId = null;
  }
  if (ed.newBlob) {
    imageId = m.uid();
    await photos.add(imageId, ed.newBlob);
  }
  // Gidsproduct: categorie en lijkt op komen uit de gids, die blijven zoals ze zijn.
  // Eigen product: Lijkt op blijft, alleen "lijkt op zichzelf" is zinloos en wordt leeg.
  const isGids = !!state.products[ed.id]?.gid;
  const cat = form.elements.cat.value;
  const like = m.compact(form.elements.like.value) === m.compact(name) ? '' : form.elements.like.value;
  const choices = spotChoices();
  // Altijd in huis: alleen vastleggen als het anders is dan nu (de standaard blijft leeg).
  const home = $('#edit-home').checked;
  const homeChange = home !== isHome(state.products[ed.id]) ? { home } : {};
  const tipChange = tipValue() !== state.products[ed.id].tipDays ? { tipDays: tipValue() } : {};
  m.updateProduct(state, ed.id, { ...homeChange, ...tipChange, name, ...(isGids ? {} : { cat, like }), imageId, ...(ed.resetCount ? { useCount: 0, bought: [], out: undefined, noTip: undefined } : {}) }); // Op 0 zetten: ook de aankoopdagen en wat daarbij hoort
  m.setAka(state, ed.id, ed.aka);
  applySpotChoices(state, ed.id, choices);
  for (const storeId of ed.clearOrder) m.clearLearnedOne(state, storeId, ed.id); // ▸ Meer → Volgorde Wissen
  changed();
}

// ---------- Samenvoegen met… (Wijzigen → Meer, v1.21.1) ----------
// Twee producten die eigenlijk hetzelfde zijn worden er één. Eerst het andere product kiezen
// (ui-merge.js), dan welke naam blijft. Hoeveelheden op de lijst tellen op, recepten wijzen
// daarna naar het product dat blijft, en met Terugzetten is alles weer zoals het was.
$('#merge-open').addEventListener('click', async () => {
  const id = editing?.id;
  if (!id) return;
  const save = dialogChanged() ? await askSave() : false;
  if (save === null) return; // verder bewerken
  if (save) {
    form.requestSubmit(form.querySelector('button[value="save"]'));
    if (editing) return; // naam klopt niet: Wijzigen blijft open met de melding erbij
    await saveDone;
  } else {
    editing = null;
    dlg.close();
  }
  const a = state.products[id];
  const b = await pickProduct({
    product: a, ideas: m.similarProducts(state, id),
    search: (text) => m.searchProducts(state, text).filter((p) => p.id !== id && !p.loose).slice(0, 20),
  });
  if (!b) return;
  // De naam die je het vaakst kocht staat bovenaan. Een losse receptregel blijft nooit over.
  const [first, second] = (a.useCount || 0) >= (b.useCount || 0) ? [a, b] : [b, a];
  let keep = b;
  if (!a.loose) {
    const open = m.listItems(state).filter((i) => !i.checked && (i.productId === a.id || i.productId === b.id));
    const qty = open.length > 1 ? sumQty(open.map((i) => i.qty)) : '';
    const yes = await ask({
      title: 'Welke naam blijft?', yes: first.name, no: second.name, back: 'Annuleren',
      text: `Aankopen, plekken en recepten van beide gaan mee.${qty ? ` Op je lijst staat daarna samen ${qty}.` : ''}`,
    });
    if (yes === null) return;
    keep = yes ? first : second;
  }
  const drop = keep === a ? b : a;
  // state kan intussen vernieuwd zijn door een sync: alleen de id's gebruiken.
  const rec = m.mergeProducts(state, keep.id, drop.id, Date.now(), { add: true });
  if (!rec) return;
  changed();
  showToast(`${drop.name} hoort nu bij ${keep.name}.`, 'Terugzetten', () => { m.undoMerge(state, rec); changed(); });
});

// ---------- Product verwijderen (Wijzigen) en de melding met Terugzetten ----------
// Product verwijderen: meteen weg (ook van het lijstje), zonder vraag. Onderin
// staat dan "Kaasknabbels verwijderd · Terugzetten" (showToast). Wijzigingen in
// het venster vervallen; de foto blijft bewaard (komt terug met Terugzetten).
$('#product-delete').addEventListener('click', () => {
  const ed = editing;
  if (!ed) return;
  editing = null;
  dlg.close();
  deleteWithUndo(ed.id);
});

// Verwijderen met Terugzetten in de melding (Wijzigen en Aangepast en eigen).
function deleteWithUndo(id) {
  const p = state.products[id];
  if (!p) return;
  const items = m.removeProduct(state, id);
  changed();
  showToast(`${p.name} verwijderd`, 'Terugzetten', () => { m.restoreProduct(state, id, items); changed(); });
}

// Korte melding onderin, met eventueel één knop (bijv. Terugzetten). Blijft 6 seconden staan;
// kun je er iets mee terugdraaien, dan 12: je moet eerst lezen en begrijpen wat er gebeurde.
const UNDO_LABELS = ['Terugzetten', 'Ongedaan maken'];
// #toast is een popover: zo staat hij ook boven een open venster.
let toastTimer = null;
function showToast(text, action, onAction) {
  const t = $('#toast');
  clearTimeout(toastTimer);
  t.replaceChildren(...[h('span', {}, text), action ? h('button', {
    type: 'button', class: 'link-btn toast-btn',
    onclick: () => { hideToast(); onAction(); },
  }, action) : null].filter(Boolean));
  try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch { t.hidden = false; }
  toastTimer = setTimeout(hideToast, UNDO_LABELS.includes(action) ? 12000 : 6000);
}
function hideToast() {
  const t = $('#toast');
  clearTimeout(toastTimer);
  try { t.hidePopover(); } catch { /* al dicht, of geen popover */ }
}

// ---------- Jouw producten (⚙ → Producten) ----------
// Per rij: foto, naam, hoe vaak gekocht en wat het is, ✎ Wijzigen.
// Na elke wijziging tekent render() de lijst opnieuw.
// Leeg zoekveld (#own-q): "Vaak gekocht", alles wat je minstens één keer kocht, vaakst
// eerst (m.boughtProducts). Typ je iets: "Gevonden", alle producten die je hebt (ook
// nooit gekochte, aangepaste en eigen), met de zoekregels van Lijst maken (filterOwn),
// beste treffer eerst. Per rij: "12× gekocht", en "aangepast · uit de gids: Slamix"
// of "eigen · lijkt op Slamix". Terug naar gids alleen bij aangepast, Verwijderen
// alleen bij eigen. De tekst blijft staan tot je hem wist (✕ of Escape).
function renderOwnList() {
  const text = $('#own-q').value;
  const searching = !!m.fold(text);
  const list = searching ? filterOwn(m.searchProducts(state, ''), text) : m.boughtProducts(state);
  const any = Object.values(state.products).some((p) => !p.deleted);
  const on = onListIds();
  $('#own-title').textContent = searching ? 'Gevonden' : 'Vaak gekocht';
  $('#own-q-clear').hidden = !text;
  $('#own-count').textContent = list.length ? `(${list.length})` : '';
  $('.own-search').hidden = !any;
  $('#own-empty').hidden = !any || searching || list.length > 0;
  $('#own-none').hidden = !searching || list.length > 0;
  $('#own-nothing').hidden = any;
  const pill = (text, label, onclick) => h('button', { type: 'button', class: 'pill-sm', 'aria-label': label, onclick }, text);
  const kind = (p) => p.gid ? (m.isAdjusted(p) ? `aangepast · uit de gids: ${p.gid}` : '') : p.like ? `eigen · lijkt op ${p.like}` : 'eigen';
  const label = (p) => [p.useCount ? `${p.useCount}× gekocht` : 'nog niet gekocht', kind(p)].filter(Boolean).join(' · ');
  $('#own-list').replaceChildren(...list.map((p) => h('li', { class: 'row product-row' }, h('div', { class: 'row-main' },
    p.imageId ? thumb(p.imageId) : null,
    h('span', { class: 'name' }, h('span', { class: 'name-text' }, p.name),
      labelLine(label(p), on.has(p.id) ? 'op je lijstje' : '')),
    !p.gid ? pill('Verwijderen', `${p.name} verwijderen`, () => deleteWithUndo(p.id))
      : m.isAdjusted(p) ? pill('Terug naar gids', `${p.name} terug naar de gids`, () => resetWithAsk(p)) : null,
    editBtn(p.id, p.name)))));
}

// Zoekveld van Aangepast en eigen: bij elke letter opnieuw filteren. ✕ maakt leeg
// (pointerdown zonder focusverlies, zodat het toetsenbord open blijft), Enter sluit het
// toetsenbord, Escape maakt leeg.
$('#own-q').addEventListener('input', renderOwnList);
$('#own-q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  if (e.key === 'Escape') { e.target.value = ''; renderOwnList(); }
});
$('#own-q-clear').addEventListener('pointerdown', (e) => e.preventDefault());
$('#own-q-clear').addEventListener('click', () => { $('#own-q').value = ''; renderOwnList(); $('#own-q').focus(); });

// Gidsproduct terug naar de gids: eigen omschrijving en eigen foto vervallen (na een vraag,
// want de foto is daarna echt weg). Plekken, teller en hoeveelheden blijven.
async function resetWithAsk(p) {
  if (!(await ask({
    title: 'Terugzetten naar de gids?',
    text: `${p.name} wordt weer ${p.gid}.${p.imageId ? ' Je eigen foto wordt verwijderd.' : ''}`,
    yes: 'Terugzetten', danger: !!p.imageId,
  }))) return;
  const before = m.resetToGids(state, p.id);
  if (before?.imageId) { await photos.remove(before.imageId).catch(() => {}); urlCache.delete(before.imageId); }
  changed();
  showToast(`${p.gid} staat weer zoals in de gids.`);
}

render();
sync.syncNow();

// ---------- Welkom, uitnodiging en installeren (onboarding.js) ----------
const onboarding = initOnboarding({
  hasData: () => Object.values(state.products).some((p) => !p.deleted),
  onStart: startWith,
  hasStore,
  addStore: addFirstStore,
  openGuide: (hash) => openGuide(hash),
  onLinked: () => { adapter.reset(); sync.restart(); if (currentView === 'settings') settings.render(); },
  // Eigenaar: naar Instellingen, bij Waar wordt onze lijst bewaard → Geavanceerd.
  onOwner: () => {
    sessionStorage.setItem(`${KEY}collapsed.backend`, '0');
    viewBeforeSettings = 'compose';
    showView('settings');
    showSettingsPage('family');
    $('#backend-advanced').open = true;
  },
});
onboarding.start(settings.takeLinkFromUrl());
settings.onPasteInvite(() => onboarding.pasteInvite());
// ⚙ → "Uitleg opnieuw bekijken": de introductie nog eens (intro.js).
$('#intro-again').addEventListener('click', () => onboarding.introAgain());

// ---------- "Nieuw in Padvinker" (1.20.0; vroeger "ziet er wat anders uit", 1.11.0) ----------
// Eén keer per toestel na een update met nieuws (NEWS in version.js). uiSeen = de versie
// waarvan dit toestel het nieuws al zag. Een nieuwe gebruiker krijgt de pagina niet (hij
// kent het oude niet) en wordt meteen als "gezien" gemarkeerd. Staat er al een venster of
// de welkomstpagina open, dan wachten we tot de volgende keer openen (niet markeren).
const UI_SEEN_KEY = `${KEY}uiSeen`;
async function maybeShowNews() {
  const news = newsSince(localStorage.getItem(UI_SEEN_KEY));
  if (!news) return;
  const returning = Object.values(state.products).some((p) => !p.deleted);
  if (returning && (document.querySelector('dialog[open]') || !$('#welcome').hidden)) return;
  localStorage.setItem(UI_SEEN_KEY, news.version);
  if (returning) await showNews(news);
}

// De pagina zelf: na een update, en bij ⚙ → "Wat is er nieuw?" (dan de nieuwste versie).
// Onderaan "Vorige versie (1.20.1)", en met ‹ weer terug naar de nieuwere. single = de punten
// zijn van precies één versie; na een update kunnen ze van meer gemiste versies zijn.
async function showNews(news, single = false) {
  const pages = [{ ...news, single }];
  for (;;) {
    const page = pages.at(-1);
    const older = olderNews(page.version);
    const choice = await showNewsPage(page, older, pages.length > 1);
    if (choice === 'footer') pages.push({ ...older, single: true });
    else if (choice === 'back') pages.pop();
    else {
      if (choice === 'secondary') openGuide(page.guide);
      return;
    }
  }
}
function showNewsPage(news, older, back) {
  return showFullPage({
    back,
    footer: older ? `Vorige versie (${older.version})` : null,
    art: h('img', { src: 'icons/icon.svg', alt: '', class: 'fp-logo' }),
    title: news.single ? `Nieuw in versie ${news.version}` : 'Nieuw in Padvinker',
    lines: news.single ? [] : [`Je hebt nu versie ${VERSION}. Je lijst, producten en winkels zijn gewoon gebleven.`],
    list: news.points,
    primary: 'Verder',
    secondary: 'Meer over wat er nieuw is', // de punten kunnen van meer versies zijn
    skipLabel: 'Sluiten',
  });
}
maybeShowNews();
$('#news-again').addEventListener('click', () => showNews(NEWS[0], true));

// ---------- Opnieuw beginnen (Instellingen, onderaan) ----------
// Wist alles: producten, lijst, winkels, plekken, geleerde volgorde en foto's.
// Het account en de koppeling blijven. m.resetState zet een wismoment (resetAt):
// bij samenvoegen vallen alle oudere records weg, ook die van andere toestellen.
// Daarna start de onboarding-stap "Heb je al een boodschappenlijst?".
const resetDlg = $('#reset-dialog');
closeOnBackdrop(resetDlg);
const liveOf = (coll) => Object.values(state[coll]).filter((r) => !r.deleted);
settings.onReset(() => {
  const n = (coll) => liveOf(coll).length;
  const pics = liveOf('products').filter((p) => p.imageId).length;
  // Opsomming van wat weg gaat; regels met 0 vallen weg.
  const items = [
    n('products') || n('list') ? `je ${count(n('products'), 'product', 'producten')} en je boodschappenlijst` : null,
    n('stores') ? `je ${count(n('stores'), 'winkel', 'winkels')}, met hun plekken en de geleerde volgorde` : null,
    n('recipes') ? `je ${count(n('recipes'), 'recept', 'recepten')}` : null,
    pics ? count(pics, 'foto', "foto's") : null,
  ].filter(Boolean);
  $('#reset-what').replaceChildren(
    items.length ? h('p', {}, h('b', {}, 'Dit wordt gewist:')) : h('p', {}, 'Er staat nog niets in Padvinker.'),
    items.length ? h('ul', { class: 'reset-list' }, items.map((t) => h('li', {}, t))) : null,
    h('p', {}, (getBackend() ? 'Ook op de telefoons van je gezin. ' : '') + 'Je account blijft bestaan. Wissen kun je niet ongedaan maken.'));
  $('#reset-confirm').value = '';
  $('#reset-go').disabled = true;
  resetDlg.showModal();
});
$('#reset-confirm').addEventListener('input', (e) => {
  $('#reset-go').disabled = e.target.value.trim().toUpperCase() !== 'WISSEN';
});
// Kopie bewaren: de hele state als JSON-bestand (zonder foto's). Vanuit het
// paneel 💾 Kopie en vanuit Opnieuw beginnen. Het moment komt in localStorage
// (per apparaat) voor de regel "Laatste kopie: …".
const LAST_COPY_KEY = `${KEY}lastCopy`;
function saveCopy() {
  // backupAt = moment van bewaren; Kopie terugzetten toont die datum.
  const now = Date.now();
  const blob = new Blob([JSON.stringify({ ...state, backupAt: now }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `padvinker-backup-${new Date(now).toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  localStorage.setItem(LAST_COPY_KEY, String(now));
  renderCopyLast();
}
$('#reset-backup').addEventListener('click', saveCopy);
$('#copy-save').addEventListener('click', saveCopy);
settings.onSaveCopy(saveCopy);   // ook aangeboden bij Gezin opheffen

// "Laatste kopie: 15 dec 2026" of "Nog geen kopie bewaard op dit apparaat."
function renderCopyLast() {
  const t = Number(localStorage.getItem(LAST_COPY_KEY)) || 0;
  $('#copy-last').textContent = t
    ? `Laatste kopie: ${new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : 'Nog geen kopie bewaard op dit apparaat.';
}
renderCopyLast();
$('#reset-go').addEventListener('click', async () => {
  if ($('#reset-confirm').value.trim().toUpperCase() !== 'WISSEN') return;
  for (const p of liveOf('products')) if (p.imageId) await photos.remove(p.imageId).catch(() => {});
  urlCache.clear();
  state = m.resetState();
  localStorage.removeItem(STORE_KEY);
  visit = null;
  resetDlg.close();
  showView('compose');
  changed();
  onboarding.openWizard('list');
});
// ---------- Kopie terugzetten (Instellingen, blok Opnieuw beginnen) ----------
// Bestand kiezen of inhoud plakken → controleren (model.parseBackup) → tonen wat
// erin zit → met TERUGZETTEN alles vervangen (model.restoreState: nieuw wismoment,
// ook op de telefoons van je gezin). Foto's zitten niet in een kopie; bestaande
// foto's blijven bewaard en horen weer bij hun product als dat in de kopie staat.
const restoreDlg = $('#restore-dialog');
closeOnBackdrop(restoreDlg);
let restoreSrc = null; // de geldige kopie (object), of null
function restoreCheck() {
  const text = $('#restore-text').value.trim();
  const info = $('#restore-info');
  restoreSrc = null;
  if (text) {
    try {
      restoreSrc = m.parseBackup(text);
      const k = (coll) => Object.values(restoreSrc[coll] || {}).filter((r) => r && !r.deleted).length;
      // Datum: backupAt (bij downloaden gezet), anders de nieuwste wijziging; alleen als die geloofwaardig is (na 2020).
      const newest = restoreSrc.backupAt || Math.max(0, ...['products', 'stores', 'list'].flatMap((c) => Object.values(restoreSrc[c] || {}).map((r) => r?.updatedAt || 0)));
      const when = newest > Date.UTC(2020, 0, 1) ? ` (kopie van ${new Date(newest).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })})` : '';
      info.textContent = `Gevonden: ${count(k('products'), 'product', 'producten')}, ${count(k('stores'), 'winkel', 'winkels')}${when}. ` +
        'Dit vervangt alles wat er nu staat' + (getBackend() ? ', ook op de telefoons van je gezin.' : '.');
      info.className = 'form-msg ok';
    } catch (e) {
      info.textContent = e.message;
      info.className = 'form-msg error';
    }
  }
  info.hidden = !text;
  $('#restore-confirm-label').hidden = !restoreSrc;
  $('#restore-go').disabled = !restoreSrc || $('#restore-confirm').value.trim().toUpperCase() !== 'TERUGZETTEN';
}
$('#restore-open').addEventListener('click', () => {
  $('#restore-text').value = '';
  $('#restore-confirm').value = '';
  $('#restore-file').value = '';
  restoreCheck();
  restoreDlg.showModal();
});
$('#restore-file-btn').addEventListener('click', () => $('#restore-file').click());
$('#restore-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  $('#restore-text').value = await file.text();
  restoreCheck();
});
$('#restore-text').addEventListener('input', restoreCheck);
$('#restore-confirm').addEventListener('input', restoreCheck);
$('#restore-go').addEventListener('click', () => {
  if (!restoreSrc || $('#restore-confirm').value.trim().toUpperCase() !== 'TERUGZETTEN') return;
  state = m.restoreState(restoreSrc, Date.now(), autoCat, GIDS);
  localStorage.removeItem(STORE_KEY);
  visit = null;
  restoreDlg.close();
  showView('compose');
  changed();
});

onInstallAvailable((can) => { $('#install-app').hidden = !can; });
$('#install-app').addEventListener('click', () => promptInstall());

// ---------- Offline: service worker en versie ----------
const swReady = 'serviceWorker' in navigator
  ? navigator.serviceWorker.register('./sw.js').catch((err) => { console.warn('Padvinker: service worker niet geregistreerd', err); return null; })
  : Promise.resolve(null);

$('#app-version').textContent = `Padvinker ${VERSION}`;
function updateMsg(text, kind = 'info') {
  const el = $('#update-msg');
  el.textContent = text; el.className = `form-msg ${kind}`; el.hidden = !text;
}
// ---------- Nieuwe versie (pil onderaan Instellingen) ----------
// Bij het openen van Instellingen haalt checkVersion het versienummer van de
// site: js/version.js met ?fresh=<tijd>. Die ?fresh gaat langs de bewaarde kopie
// van de service worker (sw.js) én langs de cache van GitHub Pages (nieuw adres).
// Is het hoger dan VERSION, dan wordt de pil groen: "Updaten naar versie n.n.n".
// Tik op de groene pil = installUpdate: de service worker haalt de nieuwe
// versie binnen, daarna herladen. Zonder internet blijft de pil gewoon staan.
const updateBtn = $('#update-check');
let newVersion = null; // nieuwere versie op de site ('1.3.4'), of null

// Is versie a hoger dan b? Per getal vergelijken: '1.10.0' > '1.9.2'.
function isNewer(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}

// Versienummer op de site, of een fout (geen internet, of de site gaf iets anders).
async function latestVersion() {
  const res = await fetch(`js/version.js?fresh=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`versie: ${res.status}`);
  const found = (await res.text()).match(/VERSION\s*=\s*['"]([\d.]+)['"]/);
  if (!found) throw new Error('versie: niet gevonden');
  return found[1];
}

// Pil tekenen: groen met het nummer als er een nieuwe is, anders omlijnd.
function showUpdatePill() {
  updateBtn.disabled = false;
  updateBtn.classList.toggle('new', !!newVersion);
  updateBtn.textContent = newVersion ? `Updaten naar versie ${newVersion}` : 'Zoeken naar nieuwe versie';
}

// Nakijken of er een nieuwe versie is. manual = de gebruiker tikte zelf: dan
// ook een melding als er niets nieuws is of als het niet lukte.
let lastCheck = 0; // tijdstip (ms) van de laatste check
async function checkVersion(manual = false) {
  if (!manual && !offered) updateMsg(''); // Instellingen opnieuw open: oude melding weg
  lastCheck = Date.now();
  try {
    const v = await latestVersion();
    newVersion = isNewer(v, VERSION) ? v : null;
    showUpdatePill();
    $('#update-badge').hidden = !newVersion;
    if (manual) updateMsg(newVersion ? '' : 'Je hebt de nieuwste versie.', 'ok');
  } catch {
    if (manual) updateMsg('Zoeken lukte niet. Controleer je internetverbinding en probeer het opnieuw.', 'error');
  }
}

// ---------- Nieuwe versie bij het openen ----------
// Bij het opstarten (en als de app na meer dan een uur terug in beeld komt)
// kijkt Padvinker op de achtergrond of er een nieuwe versie is; het opstarten
// wacht daar niet op. Is er een, dan offerUpdate():
// - doe je nog niets (Lijstje maken, geen venster open, niet aan het typen, nog
//   niet getikt sinds het openen): Instellingen gaat open met de groene pil in
//   beeld en een melding;
// - anders springt het scherm niet: ⚙ krijgt een groen ↑ (#update-badge).
// Eén keer per opstart (offered), zodat je niet steeds teruggestuurd wordt.
let touched = false;  // getikt of getypt sinds het openen
let offered = false;  // Instellingen al een keer geopend voor de update
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { touched = true; }, { once: true, capture: true });
function offerUpdate() {
  if (!newVersion) return;
  $('#update-badge').hidden = false;
  const idle = !touched && currentView === 'compose' && !document.querySelector('dialog[open]') && !busyTyping() && document.activeElement !== q;
  if (offered || !idle) return;
  offered = true;
  viewBeforeSettings = currentView;
  showView('settings');
  updateMsg(`Er is een nieuwe versie: ${newVersion}. Tik op de groene knop om bij te werken.`, 'ok');
  updateBtn.scrollIntoView({ block: 'center' });
}
async function checkOnOpen() {
  await checkVersion();
  offerUpdate();
}
checkOnOpen();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - lastCheck > 60 * 60 * 1000) checkOnOpen();
});

// Nieuwe versie installeren: de service worker haalt alles binnen (sw.js neemt
// het direct over), daarna herladen = de nieuwe versie gebruiken.
async function installUpdate() {
  updateBtn.disabled = true;
  updateBtn.textContent = 'Bijwerken…';
  updateMsg('');
  try {
    const reg = await swReady;
    if (reg) {
      await reg.update();
      const sw = reg.installing || reg.waiting;
      if (sw) {
        await new Promise((resolve, reject) => {
          if (sw.state === 'activated') return resolve();
          sw.addEventListener('statechange', () => {
            if (sw.state === 'activated') resolve();
            if (sw.state === 'redundant') reject(new Error('mislukt'));
          });
        });
      }
    }
    location.reload();
  } catch {
    showUpdatePill();
    updateMsg('Bijwerken lukte niet. Controleer je internetverbinding en probeer het opnieuw.', 'error');
  }
}

// Groen: meteen bijwerken. Omlijnd: zoeken, en is er een nieuwe, meteen bijwerken.
updateBtn.addEventListener('click', async () => {
  if (newVersion) { installUpdate(); return; }
  updateBtn.disabled = true;
  updateMsg('Zoeken…');
  await checkVersion(true);
  if (newVersion) installUpdate();
});

// ---------- Handleiding binnen de app (v1.10.2) ----------
// Elke link naar handleiding.html (📖 Handleiding, "Handleiding" bij Controleer,
// "Meer in de handleiding", …) opent de handleiding in #guide-view: een ingebed
// venster over het hele scherm, met ‹ Terug. Zo hoeft de app niet opnieuw te
// laden; op de iPhone bleef hij daarna soms hangen (zie store-local.js).
// De losse pagina handleiding.html blijft werken voor links van buiten.
const guideView = $('#guide-view');
const guideFrame = $('#guide-frame');
function openGuide(hash = '') {
  guideFrame.src = `handleiding.html${hash}`;
  guideView.hidden = false;
  document.body.classList.add('guide-open');
}
function closeGuide() {
  guideView.hidden = true;
  document.body.classList.remove('guide-open');
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a) return;
  const url = new URL(a.getAttribute('href'), location.href);
  if (url.origin !== location.origin || !url.pathname.endsWith('/handleiding.html')) return;
  e.preventDefault();
  a.closest('dialog')?.close();   // een venster (bijv. uitleg volgorde) zou de handleiding bedekken
  openGuide(url.hash);
});
$('#guide-close').addEventListener('click', closeGuide);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !guideView.hidden) closeGuide(); });
