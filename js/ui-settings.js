// Padvinker - scherm Instellingen: "Waar wordt onze lijst bewaard?", Account en Gezin.
import { getBackend, setBackend, clearBackend, validateBackend, makeLink, parseLink } from './settings.js';
import { accountStatus, signIn, signUp, signOut, resetClient,
  loadFamily, inviteMember, cancelInvite, removeMember, leaveFamily, memberSecret, checkSetup,
  householdInfo, renameHousehold, changePassword, deleteHousehold, fotoTelling } from './account.js';
import { getHousehold } from './sync.js';
import { privacyParagraphs, storageLabel } from './privacy.js';
import { ask } from './ask.js';

const $ = (sel) => document.querySelector(sel);

const ROLE_TEXT = {
  owner: 'gezinshoofd',
  member: 'lid van het gezin',
};

// Klein DOM-hulpje (tekst altijd via textContent).
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
}

// Het bericht dat je via WhatsApp, Berichten of mail stuurt. De link bevat het
// e-mailadres; de welkomstpagina en de wizard doen de rest. again = het gezinslid
// heeft al een account en wil (opnieuw) koppelen, bijv. op een nieuw apparaat.
// auto = de link bevat het geheime wachtwoord: inloggen gaat vanzelf.
// De mail via ✉ Mail: onderwerp en tekst. Het gezinslid kopieert alleen de link.
export function inviteMail(link, { again = false, auto = false } = {}) {
  const subject = again ? 'Je koppellink voor Padvinker' : 'Uitnodiging voor onze boodschappenlijst in Padvinker';
  const body = [
    'Hoi,',
    '',
    again
      ? 'Hier is je link om Padvinker (opnieuw) te koppelen aan onze boodschappenlijst, bijvoorbeeld op een nieuw apparaat.'
      : 'Je bent uitgenodigd voor onze gezamenlijke boodschappenlijst in Padvinker.',
    auto ? 'Je hoeft geen account of wachtwoord te maken; dat regelt de app.' : 'Log daarna in met je eigen wachtwoord.',
    '',
    'Jouw persoonlijke link:',
    link,
    '',
    'Heb je Padvinker nog niet? Tik op de link en volg de stappen om de app op je beginscherm te zetten.',
    '',
    'Staat Padvinker al op je beginscherm? Houd je vinger op de link en kies Kopieer link. Open Padvinker en tik op ⚙ → Delen met je gezin → Waar wordt onze lijst bewaard? → Uitnodiging plakken.',
    '',
    'Deze link is alleen voor jou bedoeld; stuur hem niet door.',
  ].join('\n');
  return { subject, body };
}

export function inviteText(link, { again = false, auto = false } = {}) {
  return (again ? [
    'Hier is je link om Padvinker (opnieuw) te koppelen aan onze boodschappenlijst.',
    auto ? 'Open hem op je telefoon of iPad en volg de stappen:' : 'Open hem op je telefoon of iPad en log in met je wachtwoord:',
    link,
  ] : [
    'Je bent uitgenodigd voor onze boodschappenlijst in Padvinker.',
    'Open deze link op je telefoon en volg de stappen:',
    link,
  ]).join('\n');
}

// expand(sel): klap een paneel open (inklappen zit in app.js).
export function initSettings({ expand = () => {} }) {
  let signupMode = false;
  let pasteInvite = () => {}; // opent het plakvenster van de welkomstwizard
  let isOwner = false;        // bekend na het laden van het gezin
  let accountChanged = () => {};
  let syncNow = () => {};
  let lastSync = { kind: 'uit' };
  let editingBackend = false; // gekoppeld, maar de invulvelden toch tonen (Wijzigen)
  let myEmail = '';           // e-mailadres van wie is ingelogd (renderAccount)

  function msg(el, text, kind = 'info') {
    el.textContent = text || '';
    el.className = `form-msg ${kind}`;
    el.hidden = !text;
  }

  // ---------- Waar wordt onze lijst bewaard? ----------
  // (Terug uit Instellingen: de knop rechtsboven, zie showView in app.js.)

  $('#backend-edit').addEventListener('click', () => { editingBackend = true; render(); });
  $('#backend-cancel').addEventListener('click', () => {
    editingBackend = false;
    msg($('#backend-msg'), '');
    render();
  });

  // Controleer mijn instellingen: punt voor punt, alleen lezen.
  const CHECK_ICON = { ok: '✓', fout: '✗', zelf: '?', niet: '–' };
  $('#check-setup').addEventListener('click', async () => {
    const btn = $('#check-setup');
    btn.disabled = true;
    $('#check-box').hidden = false;
    $('#check-results').replaceChildren();
    $('#check-summary').textContent = 'Bezig met controleren…';
    try {
      const results = await checkSetup((r) => {
        $('#check-results').append(el('li', { class: `check-item is-${r.state}` },
          el('span', { class: 'check-icon', 'aria-hidden': 'true' }, CHECK_ICON[r.state]),
          el('span', { class: 'check-text' },
            el('b', {}, r.title), r.text ? ` – ${r.text}` : '',
            r.help && r.state !== 'ok' ? ' ' : '',
            r.help && r.state !== 'ok' ? el('a', { href: `handleiding.html#${r.help}`, class: 'check-help' }, 'Handleiding') : '')));
      });
      const tested = results.filter((r) => r.state === 'ok' || r.state === 'fout');
      const ok = tested.filter((r) => r.state === 'ok').length;
      const self = results.filter((r) => r.state === 'zelf').length;
      $('#check-summary').textContent = `${ok} van ${tested.length} in orde` + (self ? ` · ${self} punten om zelf na te kijken` : '');
    } catch (err) {
      $('#check-summary').textContent = `Controleren lukte niet: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  // ⓘ Wie kan dit zien? (alleen bij de Padvinker-opslag): uitleg open/dicht.
  $('#privacy-open').addEventListener('click', () => {
    const box = $('#privacy-box');
    box.hidden = !box.hidden;
    $('#privacy-open').setAttribute('aria-expanded', String(!box.hidden));
  });

  // Uitnodiging plakken: hetzelfde venster als bij de eerste start.
  $('#backend-paste').addEventListener('click', () => pasteInvite());

  $('#backend-save').addEventListener('click', async () => {
    try {
      const before = getBackend();
      const v = setBackend({ url: $('#backend-url').value, key: $('#backend-key').value });
      if (!before || before.url !== v.url || before.key !== v.key) { await resetClient(); accountChanged(); }
      editingBackend = false;
      msg($('#backend-msg'), 'Opgeslagen.', 'ok');
      render();
    } catch (err) {
      msg($('#backend-msg'), err.message, 'error');
    }
  });

  $('#backend-clear').addEventListener('click', async () => {
    if (!(await ask({ title: 'Dit apparaat loskoppelen?', text: 'Je ziet de gedeelde lijst dan niet meer. Je lijst op dit apparaat blijft bewaard.', yes: 'Loskoppelen', danger: true }))) return;
    await resetClient();
    clearBackend();
    accountChanged();
    $('#backend-url').value = '';
    $('#backend-key').value = '';
    msg($('#backend-msg'), 'Losgekoppeld.', 'ok');
    render();
  });

  // ---------- Account ----------
  function setMode(signup) {
    signupMode = signup;
    $('#login-title').textContent = signup ? 'Account aanmaken' : 'Inloggen';
    $('#login-submit').textContent = signup ? 'Account aanmaken' : 'Inloggen';
    $('#login-pw').autocomplete = signup ? 'new-password' : 'current-password';
    $('#login-switch').textContent = signup ? 'Ik heb al een account: inloggen' : 'Nog geen account? Account aanmaken';
    $('#login-signup-hint').hidden = !signup;
    msg($('#login-msg'), '');
  }
  $('#login-switch').addEventListener('click', () => setMode(!signupMode));

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#login-submit');
    btn.disabled = true;
    msg($('#login-msg'), signupMode ? 'Account aanmaken…' : 'Inloggen…');
    try {
      if (signupMode) await signUp($('#login-email').value, $('#login-pw').value);   // zonder code: eigen opslag (EIGENAAR)
      else await signIn($('#login-email').value, $('#login-pw').value);
      $('#login-pw').value = '';
      msg($('#login-msg'), '');
      accountChanged();
      await renderAccount();
    } catch (err) {
      msg($('#login-msg'), err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#logout').addEventListener('click', async () => {
    await signOut();
    accountChanged();
    setMode(false);
    await renderAccount();
  });

  async function renderAccount() {
    const panel = $('#account-panel');
    if (!getBackend()) { panel.hidden = true; $('#family-panel').hidden = true; return; }
    panel.hidden = false;
    $('#account-in').hidden = true;
    $('#login-form').hidden = true;
    $('#family-panel').hidden = true;
    msg($('#account-msg'), 'Bezig met controleren…');
    let st;
    try {
      st = await accountStatus();
    } catch (err) {
      msg($('#account-msg'), err.message, 'error');
      $('#login-form').hidden = false;
      return;
    }
    msg($('#account-msg'), '');
    if (!st.email) {
      $('#login-form').hidden = false;
      expand('[data-key="account"]'); // niet ingelogd: Account meteen open
      return;
    }
    $('#account-in').hidden = false;
    myEmail = st.email;
    $('#account-who').textContent = `Ingelogd als ${st.email}`;
    if (st.error) msg($('#account-msg'), st.error, 'error');
    else if (st.role === 'geen-toegang') msg($('#account-msg'), 'Je hebt nog geen toegang tot deze lijst. Vraag het gezinshoofd om je e-mailadres uit te nodigen.', 'error');
    else {
      $('#account-who').textContent = `Ingelogd als ${st.email}, ${ROLE_TEXT[st.role] || st.role}.`;
      msg($('#account-msg'), '');
    }
    showSync();
    if (st.role === 'owner' || st.role === 'member') renderFamily();
    else $('#family-panel').hidden = true;
  }

  // ---------- Gezin ----------
  async function renderFamily() {
    const panel = $('#family-panel');
    let fam, fotos;
    try {
      // Gezinsgegevens apart: bij een fout (bijv. oud project) toch de leden tonen.
      [fam, hhInfo, fotos] = await Promise.all([loadFamily(), householdInfo().catch(() => null), fotoTelling()]);
    } catch (err) {
      panel.hidden = false;
      msg($('#family-msg'), err.message, 'error');
      return;
    }
    panel.hidden = false;
    const iAmOwner = fam.members.some((x) => x.user_id === fam.me && x.role === 'owner');
    isOwner = iAmOwner;
    renderCard();
    renderReset();
    renderHousehold(iAmOwner);
    renderFotos(fotos);
    // Gezinslid: alleen zien wie er meedoen; beheren doet de eigenaar.
    $('#family-title').textContent = iAmOwner ? 'Gezin' : 'Wie doen mee';
    $('#family-count').textContent = `(${fam.members.length})`;
    $('#family-members').replaceChildren(...fam.members.map((x) => {
      const isMe = x.user_id === fam.me;
      const label = `${x.email}${isMe ? ' (jij)' : ''}`;
      // Opnieuw koppelen (nieuw apparaat). Met geheim: gaat vanzelf;
      // zonder (eigenaar, oud account): de wizard begint bij Inloggen.
      // Eigenaar zelf: eigen wachtwoord, geen geheim. Anderen: geheim (zo nodig
      // gemaakt bij het sturen; een eigen wachtwoord wordt dan vervangen).
      const opts = { again: true, secret: fam.secrets[x.email], member: x.role !== 'owner' && iAmOwner };
      return el('li', { class: 'row family-row' },
        el('div', { class: 'row-main' },
          el('span', { class: 'who' }, label, el('span', { class: 'role' }, x.role === 'owner' ? 'gezinshoofd' : 'lid')),
          iAmOwner && !isMe
            ? el('button', { type: 'button', class: 'icon-btn', title: 'Uit het gezin halen', 'aria-label': `${x.email} uit het gezin halen`, onclick: () => doRemove(x) }, '✕\uFE0E')
            : null),
        iAmOwner ? sendRow(x.email, opts, 'Link om opnieuw te koppelen sturen via:') : null);
    }));
    $('#family-owner').hidden = !iAmOwner;
    $('#family-leave').hidden = iAmOwner;
    if (iAmOwner) {
      $('#family-noinvites').hidden = fam.invites.length > 0;
      $('#family-invites').replaceChildren(...fam.invites.map((x) =>
        el('li', { class: 'row family-row' },
          el('div', { class: 'row-main' },
            el('span', { class: 'who' }, x.email),
            el('button', { type: 'button', class: 'icon-btn', title: 'Uitnodiging intrekken', 'aria-label': `Uitnodiging voor ${x.email} intrekken`, onclick: () => doCancel(x.email) }, '✕\uFE0E')),
          sendRow(x.email, { secret: fam.secrets[x.email], invite: true, inviteCode: x.code || '' }, 'Uitnodiging sturen via:'))));
    }
  }

  // ---------- Gezinsnaam, wachtwoord en opheffen (gezinshoofd, database 2.0) ----------
  let hhInfo = null;          // householdInfo() bij de laatste renderFamily
  let saveCopy = () => {};    // Kopie bewaren (app.js)

  // Wat het gezinshoofd en de leden van het gezin zelf zien:
  // - gezinshoofd: gezinsnaam wijzigen, Wachtwoord wijzigen, Gezin opheffen…
  //   (opheffen niet bij het gezin van de beheerder: dat weigert de database ook);
  // - lid: alleen de gezinsnaam.
  // Bij een project van vóór 2.0 (household null) geen naam en geen opheffen.
  function renderHousehold(iAmOwner) {
    const hh = hhInfo?.household;
    $('#hh-name-form').hidden = !(iAmOwner && hh);
    $('#hh-name-text').hidden = !(!iAmOwner && hh);
    if (hh && document.activeElement !== $('#hh-name')) $('#hh-name').value = hhInfo.name || '';
    $('#hh-name-text').textContent = hh ? `Gezinsnaam: ${hhInfo.name}` : '';
    $('#pw-open').hidden = !iAmOwner;
    if (!iAmOwner) $('#pw-form').hidden = true;
    $('#hh-delete-box').hidden = !(iAmOwner && hh && !hhInfo.admin);
  }

  // "Foto's: 212 van 300" (Padvinker-opslag, database 2.1). Alleen als er een
  // limiet is; telling = fotoTelling() (null = onbekend: niets tonen).
  function renderFotos(telling) {
    const box = $('#hh-fotos');
    const show = !!(telling && telling.max != null);
    box.hidden = !show;
    if (!show) return;
    const vol = telling.fotos >= telling.max;
    box.textContent = `Foto's: ${telling.fotos} van ${telling.max}` + (vol ? ' · de fotomap is vol' : '');
    box.classList.toggle('warn', vol);
  }

  $('#hh-name-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await renameHousehold($('#hh-name').value);
      msg($('#family-msg'), 'Gezinsnaam bewaard.', 'ok');
      accountChanged();        // gezin opnieuw opvragen: de statuskaart toont de nieuwe naam
      await renderFamily();
    } catch (err) { msg($('#family-msg'), err.message, 'error'); }
  });

  $('#pw-open').addEventListener('click', () => {
    $('#pw-form').hidden = false;
    $('#pw-user').value = myEmail;   // voor de wachtwoordbeheerder van iPhone/iPad
    msg($('#pw-msg'), '');
    $('#pw-new').focus();
  });
  $('#pw-cancel').addEventListener('click', () => { $('#pw-form').hidden = true; $('#pw-new').value = ''; });
  $('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await changePassword($('#pw-new').value);
      $('#pw-new').value = '';
      $('#pw-form').hidden = true;
      msg($('#account-msg'), 'Wachtwoord gewijzigd.', 'ok');
    } catch (err) { msg($('#pw-msg'), err.message, 'error'); }
  });

  // Gezin opheffen: eerst een kopie aanbieden, dan de gezinsnaam laten typen.
  // Daarna is dit apparaat losgekoppeld; de lijst op het apparaat blijft.
  $('#hh-delete').addEventListener('click', async () => {
    const info = hhInfo;
    if (!info?.household) return;
    const name = info.name || 'Ons gezin';
    const copy = await ask({
      title: 'Eerst een kopie bewaren?', text: 'We raden aan om een kopie van jullie lijst te bewaren voordat je het gezin opheft.',
      yes: 'Kopie bewaren', no: 'Zonder kopie verder', back: 'Annuleren',
    });
    if (copy === null) return;
    if (copy) saveCopy();
    const typed = await ask({
      title: 'Gezin opheffen?',
      text: "Dit wist in de opslag: de gedeelde lijst, alle foto's, de uitnodigingen en de accounts van alle gezinsleden, ook dat van jou. Op dit apparaat blijft je lijst bewaard.\n\nDit kun je niet ongedaan maken.",
      yes: 'Gezin opheffen', danger: true, input: { label: `Typ ter bevestiging: ${name}` },
    });
    if (typeof typed !== 'string') return; // Annuleren of Esc
    if (typed.trim().toLowerCase() !== name.trim().toLowerCase()) {
      msg($('#family-msg'), 'Niet opgeheven: de gezinsnaam klopte niet.', 'error');
      return;
    }
    msg($('#family-msg'), 'Bezig met opheffen…');
    try {
      await deleteHousehold(info.household);
    } catch (err) {
      msg($('#family-msg'), err.message, 'error');
      return;
    }
    msg($('#family-msg'), '');
    await resetClient();
    clearBackend();
    hhInfo = null;
    accountChanged();
    msg($('#backend-msg'), 'Het gezin is opgeheven. Je lijst staat nog op dit apparaat.', 'ok');
    render();
  });

  // "Sturen via: [✉ Mail] of [Delen…]": één keuze, twee manieren.
  function sendRow(email, opts, label) {
    return el('div', { class: 'send-row' },
      el('span', { class: 'send-label' }, label),
      el('button', { type: 'button', class: 'small-btn', 'aria-label': `✉ Mail naar ${email}`, onclick: () => mailInvite(email, opts) }, '✉\uFE0E Mail'),
      el('button', { type: 'button', class: 'small-btn', 'aria-label': `Delen met ${email} via een app`, onclick: () => shareInvite(email, opts) }, 'Delen…'),
      el('span', { class: 'send-or' }, 'of'),
      el('button', { type: 'button', class: 'small-btn', 'aria-label': `Link voor ${email} kopiëren`, onclick: () => copyInvite(email, opts) }, 'Link kopiëren'));
  }

  // Nog geen geheim (oude uitnodiging, of lid met eigen wachtwoord)? Dan nu
  // maken; de database zet het meteen als wachtwoord op het account.
  async function withSecret(email, opts) {
    if (opts.secret || !(opts.invite || opts.member)) return opts;
    if (opts.member && !(await ask({ title: 'Nieuwe link maken?', text: `${email} krijgt een link waarmee koppelen vanzelf gaat. Een zelfgekozen wachtwoord vervalt.`, yes: 'Link maken' }))) return null;
    try {
      const secret = await memberSecret(email);
      renderFamily();
      return { ...opts, secret };
    } catch (err) {
      msg($('#family-msg'), err.message, 'error');
      return null;
    }
  }

  // inviteCode: alleen bij een openstaande uitnodiging (database 2.0); zonder
  // die code laat de database geen nieuw account toe.
  function inviteLink(email, { again = false, secret = '', inviteCode = '' } = {}) {
    const b = getBackend();
    return b ? makeLink(b, location.origin + location.pathname, email, { login: again && !secret, secret, inviteCode }) : null;
  }

  // ✉ Mail: opent het mailprogramma met ontvanger, onderwerp en tekst ingevuld.
  async function mailInvite(email, opts = {}) {
    opts = await withSecret(email, opts);
    if (!opts) return;
    const link = inviteLink(email, opts);
    if (!link) return;
    const { subject, body } = inviteMail(link, { again: !!opts.again, auto: !!opts.secret });
    location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  async function shareInvite(email, opts = {}) {
    opts = await withSecret(email, opts);
    if (!opts) return;
    const { again = false, secret = '', inviteCode = '' } = opts;
    const link = inviteLink(email, { again, secret, inviteCode });
    if (!link) return;
    const text = inviteText(link, { again, auto: !!secret });
    try {
      if (navigator.share) await navigator.share({ title: 'Uitnodiging Padvinker', text });
      else {
        await navigator.clipboard.writeText(text);
        msg($('#family-msg'), 'Uitnodiging gekopieerd. Plak hem in een bericht of mail.', 'ok');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') msg($('#family-msg'), `Delen lukte niet. Kopieer deze tekst en stuur hem zelf:\n${text}`, 'info');
    }
  }

  // Link kopiëren: alleen de koppellink op het klembord (handig op een pc,
  // waar het Windows-deelvenster geen tekst kan kopiëren).
  async function copyInvite(email, opts = {}) {
    opts = await withSecret(email, opts);
    if (!opts) return;
    const link = inviteLink(email, opts);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      msg($('#family-msg'), `Link voor ${email} gekopieerd. Plak hem in een bericht of mail.`, 'ok');
    } catch {
      msg($('#family-msg'), `Kopiëren lukte niet. Selecteer deze link en kopieer hem zelf:\n${link}`, 'info');
    }
  }

  $('#invite-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { email } = await inviteMember($('#invite-email').value);
      $('#invite-email').value = '';
      await renderFamily();
      msg($('#family-msg'), `${email} is uitgenodigd. Stuur de uitnodiging: klik hierboven op ✉ Mail, Delen… of Link kopiëren`, 'ok');
    } catch (err) {
      msg($('#family-msg'), err.message, 'error');
    }
  });

  async function doCancel(email) {
    if (!(await ask({ title: 'Uitnodiging intrekken?', text: `De uitnodiging voor ${email} werkt daarna niet meer.`, yes: 'Intrekken', danger: true }))) return;
    try {
      await cancelInvite(email);
      msg($('#family-msg'), `Uitnodiging voor ${email} ingetrokken.`, 'ok');
      await renderFamily();
    } catch (err) { msg($('#family-msg'), err.message, 'error'); }
  }

  async function doRemove(member) {
    if (!(await ask({ title: 'Uit het gezin halen?', text: `${member.email} kan daarna niet meer inloggen en de lijst niet meer zien.`, yes: 'Uit het gezin halen', danger: true }))) return;
    try {
      await removeMember(member.user_id);
      msg($('#family-msg'), `${member.email} is uit het gezin gehaald.`, 'ok');
      await renderFamily();
    } catch (err) { msg($('#family-msg'), err.message, 'error'); }
  }

  $('#family-leave').addEventListener('click', async () => {
    if (!(await ask({ title: 'Het gezin verlaten?', text: 'Je ziet de gedeelde lijst daarna niet meer. Wat op dit apparaat staat, blijft bewaard.', yes: 'Gezin verlaten', danger: true }))) return;
    try {
      await leaveFamily();
      accountChanged();
      await renderAccount();
    } catch (err) { msg($('#family-msg'), err.message, 'error'); }
  });

  // ---------- Status van het delen ----------
  const time = (t) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  function showSync() {
    const st = lastSync;
    const el = $('#sync-status');
    if (st.kind === 'ok') msg(el, `Gedeeld met je gezin. Laatst bijgewerkt om ${time(st.lastSync)}.`, 'ok');
    else if (st.kind === 'bezig') msg(el, st.lastSync ? `Bijwerken… (laatst om ${time(st.lastSync)})` : 'Bijwerken…');
    else if (st.kind === 'offline' || st.kind === 'fout' || st.kind === 'update') msg(el, st.message, st.kind === 'offline' ? 'info' : 'error');
    else msg(el, '');
  }
  $('#sync-now').addEventListener('click', () => syncNow());

  // Status eerst: gekoppeld (met Delen, Wijzigen en Loskoppelen), of alleen op dit
  // apparaat (met de invulvelden: koppellink, of zelf invullen onder Geavanceerd).
  // De statuskaart. Het gezin (getHousehold, sync.js) is pas bekend na de
  // eerste synchronisatie; daarom ook aangeroepen vanuit syncStatus.
  // Padvinker-opslag: geen projectadres, geen Wijzigen (alleen de beheerder),
  // wel ⓘ Wie kan dit zien?. Eigen opslag: zoals vroeger.
  function renderCard() {
    const b = getBackend();
    const info = b ? getHousehold() : null;
    $('#backend-card').classList.toggle('linked', !!b);
    if (b) {
      const { main, detail } = storageLabel(info, new URL(b.url).host);
      $('#backend-status').textContent = main;
      $('#backend-detail').textContent = detail;
    } else {
      $('#backend-status').textContent = '📱 Alleen op dit apparaat';
      $('#backend-detail').textContent = 'Koppel je lijst om hem met je gezin te delen.';
    }
    const shared = !!info?.shared;
    $('#backend-edit').hidden = !isOwner || (shared && !info.admin);
    $('#privacy-open').hidden = !shared;
    if (!shared) $('#privacy-box').hidden = true;
    if (shared) {
      $('#privacy-box').replaceChildren(...privacyParagraphs(info.beheerder).map((t) => el('p', {}, t)),
        el('p', {}, el('a', { href: 'handleiding.html#padvinker-opslag' }, 'Meer in de handleiding')));
    }
    $('#privacy-open').setAttribute('aria-expanded', String(!$('#privacy-box').hidden));
  }

  function render() {
    const b = getBackend();
    renderCard();
    renderReset();
    $('#backend-linked').hidden = !b;
    $('#backend-setup').hidden = !!b && !editingBackend;
    // Gekoppeld: geen Uitnodiging plakken meer (ook niet bij Wijzigen); een
    // ander gezin kiezen kan na Dit apparaat loskoppelen….
    $('#backend-invite').hidden = !!b;
    $('#backend-cancel').hidden = !b;
    $('#backend-clear').hidden = !b;
    if (b && editingBackend) $('#backend-advanced').open = true;
    if (b && document.activeElement !== $('#backend-url') && document.activeElement !== $('#backend-key')) {
      $('#backend-url').value = b.url;
      $('#backend-key').value = b.key;
    }
    renderAccount();
  }

  // Opnieuw beginnen: alleen voor de eigenaar, of zonder koppeling (dan is de
  // lijst alleen van dit apparaat). Het venster zelf staat in app.js (onReset).
  let resetFn = () => {};
  function renderReset() {
    $('#reset-box').hidden = !!getBackend() && !isOwner;
    // Kopie terugzetten vervangt alles, ook bij het gezin: dezelfde regel.
    $('#restore-open').hidden = !!getBackend() && !isOwner;
  }
  $('#reset-open').addEventListener('click', () => resetFn());

  // Koppellink geopend (…#koppel=…): uit de adresbalk halen en teruggeven;
  // de welkomstwizard (onboarding.js) handelt hem verder af.
  function takeLinkFromUrl() {
    if (!location.hash.includes('koppel=')) return null;
    const text = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    return text;
  }

  setMode(false);
  return {
    render,
    takeLinkFromUrl,
    validate: validateBackend,
    onAccountChange: (fn) => { accountChanged = fn; },
    onSyncNow: (fn) => { syncNow = fn; },
    onPasteInvite: (fn) => { pasteInvite = fn; },
    onReset: (fn) => { resetFn = fn; },
    onSaveCopy: (fn) => { saveCopy = fn; },
    syncStatus: (st) => { lastSync = st; showSync(); renderCard(); },
  };
}
