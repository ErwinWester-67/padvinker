// Padvinker - welkom en installeren.
// 1. Welkomstpagina in de browser (telefoon): uitnodiging kopiëren, op het
//    beginscherm zetten (uitleg per browser, of de knop Installeren op Android).
//    Nodig omdat de app op het beginscherm een eigen opslag heeft.
// 2. Welkomstwizard bij de eerste start: uitgenodigd (plakken → wachtwoord),
//    een eigen lijst, of zelf instellen (eigenaar).
// 3. Bij een eigen lijst daarna, als er nog geen winkel is: "In welke winkel doe
//    je je boodschappen?" (stap store). Dan: "Heb je al een boodschappenlijst?" met
//    plakken (import, met de Productgids) of zelf typen. Gezinsleden slaan dit over:
//    hun lijst komt van de eigenaar. De eigenaar gaat eerst naar Instellingen en
//    ziet dezelfde keuzes daarna in de lege lijst (app.js, #start-help).
import { KEY } from './env.js';
import { getBackend, setBackend, parseLink } from './settings.js';
import { resetClient, signUp, signIn, signInWithSecret, opslagInfo, accountStatus } from './account.js';
import { privacyParagraphs } from './privacy.js';
import { runIntro, runWijIntro } from './intro.js';

const $ = (sel) => document.querySelector(sel);
const SEEN_KEY = `${KEY}welcomeSeen`;

// ---------- Omgeving ----------
export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

// Welke browser? Bepaalt waar "Zet op beginscherm" zit.
export function detectBrowser(ua = navigator.userAgent, touch = navigator.maxTouchPoints || 0) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (ios && /EdgiOS/.test(ua)) return 'edge-ios';
  if (ios && /CriOS/.test(ua)) return 'chrome-ios';
  if (ios && /FxiOS/.test(ua)) return 'firefox-ios';
  if (ios) return 'safari-ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}
const isMobile = (b) => b !== 'other';

export const HOWTO = {
  'safari-ios': 'Tik onderin (of bovenin op de iPad) op Deel: het vierkantje met het pijltje omhoog. Kies "Zet op beginscherm" en tik op Voeg toe.',
  'edge-ios': 'Tik onderin op ⋯ (meer), dan op Delen. Kies "Zet op beginscherm" en tik op Voeg toe.',
  'chrome-ios': 'Tik in de adresbalk op Deel (het vierkantje met het pijltje omhoog). Kies "Zet op beginscherm" en tik op Voeg toe.',
  'firefox-ios': 'Tik op ☰ (menu), dan op Delen. Kies "Zet op beginscherm" en tik op Voeg toe.',
  android: 'Tik op ⋮ (menu) en kies "App installeren" of "Toevoegen aan startscherm".',
  other: 'Zoek in het menu van je browser naar "Delen", "Zet op beginscherm" of "App installeren".',
};

// ---------- Installeren (Android, Chrome/Edge op de computer) ----------
let installEvent = null;
const installListeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  installListeners.forEach((fn) => fn(true));
});
window.addEventListener('appinstalled', () => { installEvent = null; installListeners.forEach((fn) => fn(false)); });
export function onInstallAvailable(fn) { installListeners.add(fn); fn(!!installEvent); }
export async function promptInstall() {
  if (!installEvent) return false;
  installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  if (outcome === 'accepted') installEvent = null;
  return outcome === 'accepted';
}

// ---------- Welkom en wizard ----------
// ctx = { hasData: () => bool, onLinked: () => void, onOwner: () => void,
//         onStart: (kind: 'paste' | 'type') => void,
//         hasStore: () => bool, addStore: (name) => void,
//         openGuide: (hash) => void }
export function initOnboarding(ctx) {
  const wiz = $('#wizard');
  let inviteText = '';      // de koppellink uit de adresbalk (of geplakt)
  let invite = null;        // { url, key, email }
  let signupMode = true;

  const markSeen = () => localStorage.setItem(SEEN_KEY, '1');
  const msg = (el, text, kind = 'info') => { el.textContent = text || ''; el.className = `form-msg ${kind}`; el.hidden = !text; };

  // ----- Welkomstpagina (browser) -----
  function showWelcome() {
    const browser = detectBrowser();
    $('#welcome-invited').hidden = !invite;
    $('#welcome-copy-step').hidden = !invite;
    $('#welcome-howto').textContent = HOWTO[browser];
    $('#welcome-open').textContent = invite
      ? 'Tik daar op Plakken: je uitnodiging wordt herkend en koppelen gaat vanzelf.'
      : 'Dan staat hij tussen je andere apps en werkt hij ook zonder internet.';
    onInstallAvailable((can) => { $('#welcome-install').hidden = !can; });
    $('#welcome').hidden = false;
    document.body.classList.add('welcome-open');
  }
  function hideWelcome() {
    $('#welcome').hidden = true;
    document.body.classList.remove('welcome-open');
  }
  $('#welcome-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(inviteText);
      msg($('#welcome-copied'), '✓ Gekopieerd. Zet Padvinker nu op je beginscherm.', 'ok');
    } catch {
      msg($('#welcome-copied'), 'Kopiëren lukte niet. Bewaar het bericht met de link; je kunt hem straks plakken.', 'error');
    }
  });
  $('#welcome-install').addEventListener('click', () => promptInstall());
  $('#welcome-browser').addEventListener('click', () => {
    hideWelcome();
    if (invite) openWizard('paste'); else if (!ctx.hasData() && !getBackend()) openWizard('start'); else markSeen();
  });

  // ----- Wizard -----
  function step(name) {
    // Eerst een winkel: zonder winkel komt "Heb je al een boodschappenlijst?" pas
    // na de stap "In welke winkel doe je je boodschappen?".
    if (name === 'list' && !ctx.hasStore()) name = 'store';
    for (const s of wiz.querySelectorAll('[data-step]')) s.hidden = s.dataset.step !== name;
    if (name === 'store') setTimeout(() => $('#wiz-store').focus(), 0);
    if (name === 'paste') {
      $('#wiz-link').value = inviteText;
      checkPasted();
    }
    if (name === 'account') {
      setMode(!invite?.login);           // al een account? dan Inloggen
      $('#wiz-email').value = invite?.email || '';
      msg($('#wiz-msg'), '');
    }
  }
  function openWizard(name) {
    step(name);
    if (!wiz.open) wiz.showModal();
  }
  function closeWizard() { markSeen(); wiz.close(); }
  wiz.addEventListener('cancel', () => markSeen()); // Esc
  // ✕ rechtsboven of naast het venster tikken: stoppen (later verder via
  // Instellingen). Op een iPad zonder toetsenbord is er geen Esc.
  $('#wiz-close').addEventListener('click', () => closeWizard());
  wiz.addEventListener('click', (e) => {
    if (e.target !== wiz) return;
    const r = wiz.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeWizard();
  });

  $('#wiz-invited').addEventListener('click', () => step('paste'));
  // Eigen lijst: eerst de introductie (intro.js, 1.12.0), dan winkel en lijst.
  $('#wiz-own').addEventListener('click', async () => {
    wiz.close();
    afterIntro(await runIntro());
  });
  // Wat na de intro komt. again = opnieuw bekeken via ⚙ (dan staat de app er al).
  //   done:  winkel kiezen (als die er nog niet is) en "Heb je al een lijst?";
  //          bij opnieuw bekijken met een winkel: niets meer
  //   list:  "gewoon als lijstje": stilletjes een winkel "Mijn winkel" (de app
  //          heeft er een nodig), dan meteen typen
  //   guide: handleiding over plekken
  //   skip:  niets; zonder winkel vraagt de app er later zelf om ("Eerst je winkel")
  function afterIntro(r, again = false) {
    if (r === 'done') {
      if (!again) openWizard('list');            // step() kiest zelf 'store' als er geen winkel is
      else if (!ctx.hasStore()) openWizard('store');
      else markSeen();
      return;
    }
    markSeen();
    if (r === 'list') {
      if (!ctx.hasStore()) ctx.addStore('Mijn winkel');
      if (!again) ctx.onStart('type');
    } else if (r === 'guide') ctx.openGuide('#plekken');
  }
  // ⚙ → "Uitleg opnieuw bekijken". Een gezinslid (rol 'member') krijgt de wij-versie
  // (1.14.1, Erwin); het gezinshoofd en wie zonder gezin werkt de gewone intro.
  async function introAgain() {
    if (await isMember()) {
      if ((await runWijIntro()) === 'guide') ctx.openGuide('#klopt-niet');
      return;
    }
    afterIntro(await runIntro({ again: true }), true);
  }
  // Rol opvragen bij de database (accountStatus). Hooguit 2,5 s wachten: offline of
  // bij een fout gewoon de gewone intro, die klopt voor iedereen ook grotendeels.
  async function isMember() {
    if (!getBackend()) return false;
    try {
      const st = await Promise.race([accountStatus(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 2500))]);
      return st.role === 'member';
    } catch {
      return false;
    }
  }
  // Winkel invullen → Verder: winkel aanmaken (app.js addFirstStore), dan de lijst-stap.
  $('#wiz-store-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#wiz-store');
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    ctx.addStore(name);
    input.value = '';
    step('list');
  });
  for (const b of wiz.querySelectorAll('[data-step="list"] [data-start]')) {
    b.addEventListener('click', () => { closeWizard(); ctx.onStart(b.dataset.start); });
  }
  $('#wiz-owner').addEventListener('click', () => { closeWizard(); ctx.onOwner(); });
  $('#wiz-back').addEventListener('click', () => step('start'));

  // Plakken: knop (vraagt het klembord) of zelf in het veld plakken.
  // Uitnodiging met geheim wachtwoord: koppelen en inloggen gaan meteen vanzelf.
  let connecting = false;
  function checkPasted() {
    const text = $('#wiz-link').value.trim();
    invite = parseLink(text);
    $('#wiz-paste-next').disabled = !invite;
    $('#wiz-paste-next').hidden = !!invite?.secret;
    if (invite?.secret) { autoConnect(); return; }
    if (invite) msg($('#wiz-paste-msg'), `✓ Uitnodiging herkend${invite.email ? ` voor ${invite.email}` : ''}.`, 'ok');
    else msg($('#wiz-paste-msg'), text ? 'Dit is geen geldige uitnodiging. Plak de hele link uit het bericht.' : '');
  }
  async function link() {
    const before = getBackend();
    setBackend(invite);
    if (!before || before.url !== invite.url || before.key !== invite.key) await resetClient();
  }
  async function autoConnect() {
    if (connecting) return;
    connecting = true;
    msg($('#wiz-paste-msg'), `✓ Uitnodiging herkend voor ${invite.email}. Bezig met koppelen…`, 'ok');
    try {
      await link();
      await signInWithSecret(invite.email, invite.secret, invite.inviteCode);
      ctx.onLinked();
      joined();
    } catch (err) {
      msg($('#wiz-paste-msg'), err.message, 'error');
    } finally {
      connecting = false;
    }
  }
  $('#wiz-link').addEventListener('input', checkPasted);
  $('#wiz-paste').addEventListener('click', async () => {
    try {
      $('#wiz-link').value = await navigator.clipboard.readText();
      checkPasted();
    } catch {
      msg($('#wiz-paste-msg'), 'Plakken lukte niet vanzelf. Houd je vinger in het veld hieronder en kies Plak.', 'error');
      $('#wiz-link').focus();
    }
  });
  // Verder na het plakken: koppelen, dan Account. Nieuw account in de
  // Padvinker-opslag (gedeeld project)? Eerst de uitleg "Wie kan jullie lijst
  // zien?". Bij eigen opslag, of als er al een account is (Inloggen), niet.
  $('#wiz-paste-next').addEventListener('click', async () => {
    if (!invite) return;
    const btn = $('#wiz-paste-next');
    btn.disabled = true;
    try {
      await link();
      const opslag = invite.login ? { gedeeld: false } : await opslagInfo();
      if (opslag.gedeeld) {
        $('#wiz-privacy-text').replaceChildren(...privacyParagraphs(opslag.beheerder).map((t) => {
          const p = document.createElement('p');
          p.textContent = t;
          return p;
        }));
        step('privacy');
      } else {
        step('account');
      }
    } finally {
      btn.disabled = false;
    }
  });
  $('#wiz-privacy-ok').addEventListener('click', () => step('account'));

  // Account: aanmaken (standaard) of inloggen.
  function setMode(signup) {
    signupMode = signup;
    $('#wiz-acc-title').textContent = signup ? 'Kies een wachtwoord' : 'Inloggen';
    $('#wiz-acc-hint').textContent = signup
      ? 'Met je e-mailadres en een wachtwoord maak je je account. Je iPhone kan een sterk wachtwoord voorstellen en onthouden.'
      : 'Log in met je e-mailadres en wachtwoord.';
    $('#wiz-submit').textContent = signup ? 'Account aanmaken' : 'Inloggen';
    $('#wiz-pw').autocomplete = signup ? 'new-password' : 'current-password';
    $('#wiz-switch').textContent = signup ? 'Ik heb al een account: inloggen' : 'Nog geen account? Account aanmaken';
    msg($('#wiz-msg'), '');
  }
  $('#wiz-switch').addEventListener('click', () => setMode(!signupMode));
  $('#wiz-account').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#wiz-submit');
    btn.disabled = true;
    msg($('#wiz-msg'), signupMode ? 'Account aanmaken…' : 'Inloggen…');
    try {
      if (signupMode) await signUp($('#wiz-email').value, $('#wiz-pw').value, invite?.inviteCode || '');
      else await signIn($('#wiz-email').value, $('#wiz-pw').value);
      $('#wiz-pw').value = '';
      ctx.onLinked();
      joined();
    } catch (err) {
      msg($('#wiz-msg'), err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
  // Gekoppeld (uitnodiging of inloggen): wizard dicht en de wij-intro (intro.js, 1.14.0).
  // Die vervangt de oude stap "Klaar!". Niet awaited: de aanroeper (koppelen) is klaar.
  async function joined() {
    closeWizard();
    const r = await runWijIntro();
    if (r === 'guide') ctx.openGuide('#klopt-niet');
  }

  // ----- Start -----
  // linkText: een koppellink uit de adresbalk (of null).
  function start(linkText) {
    if (linkText) { inviteText = linkText.startsWith('#') ? location.origin + location.pathname + linkText : linkText; invite = parseLink(inviteText); }
    const fresh = !ctx.hasData() && !getBackend();
    if (!fresh && !invite) { markSeen(); return; }
    const seen = localStorage.getItem(SEEN_KEY) === '1';
    // In de browser op een telefoon: eerst op het beginscherm zetten.
    if (!isStandalone() && isMobile(detectBrowser()) && (invite || !seen)) { showWelcome(); return; }
    if (invite) openWizard('paste');
    else if (!seen) openWizard('start');
  }

  // Knop "Uitnodiging plakken" in Instellingen.
  function pasteInvite() {
    inviteText = '';
    invite = null;
    openWizard('paste');
  }

  // Koppellink geplakt in Instellingen: dezelfde stappen als de uitnodiging.
  function useLink(text) {
    inviteText = text;
    invite = parseLink(text);
    openWizard('paste');
  }

  return { start, openWizard, useLink, pasteInvite, introAgain };
}
