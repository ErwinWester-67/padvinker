// Padvinker - scherm Instellingen: "Waar bewaren we onze lijst?", Account en Gezin.
import { getBackend, setBackend, clearBackend, validateBackend, makeLink, parseLink } from './settings.js';
import { accountStatus, signIn, signUp, signOut, resetClient,
  loadFamily, inviteMember, cancelInvite, removeMember, leaveFamily } from './account.js';

const $ = (sel) => document.querySelector(sel);

const ROLE_TEXT = {
  owner: 'eigenaar van deze lijst',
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

// Het bericht dat je via WhatsApp, Berichten of mail stuurt.
export function inviteText(email, link, appUrl) {
  return [
    'Je bent uitgenodigd voor onze Padvinker-lijst.',
    `1. Open ${appUrl} in Safari en zet hem op je beginscherm (Deel → Zet op beginscherm).`,
    '2. Open Padvinker vanaf je beginscherm, tik op ⚙ en plak deze koppellink:',
    link,
    `3. Kies "Account aanmaken" met ${email} en een wachtwoord.`,
  ].join('\n');
}

export function initSettings({ onBack }) {
  let signupMode = false;
  let accountChanged = () => {};
  let syncNow = () => {};
  let lastSync = { kind: 'uit' };
  let editingBackend = false; // gekoppeld, maar de invulvelden toch tonen (Wijzigen)

  function msg(el, text, kind = 'info') {
    el.textContent = text || '';
    el.className = `form-msg ${kind}`;
    el.hidden = !text;
  }

  // ---------- Waar bewaren we onze lijst? ----------
  $('#settings-back').addEventListener('click', onBack);

  $('#backend-edit').addEventListener('click', () => { editingBackend = true; render(); });
  $('#backend-cancel').addEventListener('click', () => {
    editingBackend = false;
    $('#backend-link').value = '';
    msg($('#backend-msg'), '');
    render();
  });

  $('#backend-link').addEventListener('input', () => {
    const b = parseLink($('#backend-link').value);
    if (b) {
      $('#backend-url').value = b.url;
      $('#backend-key').value = b.key;
      msg($('#backend-msg'), 'Koppellink herkend. Tik op Opslaan.', 'ok');
    } else if ($('#backend-link').value.trim()) {
      msg($('#backend-msg'), 'Dit is geen geldige koppellink.', 'error');
    } else {
      msg($('#backend-msg'), '');
    }
  });

  $('#backend-save').addEventListener('click', async () => {
    try {
      const before = getBackend();
      const v = setBackend({ url: $('#backend-url').value, key: $('#backend-key').value });
      if (!before || before.url !== v.url || before.key !== v.key) { await resetClient(); accountChanged(); }
      $('#backend-link').value = '';
      editingBackend = false;
      msg($('#backend-msg'), 'Opgeslagen.', 'ok');
      render();
    } catch (err) {
      msg($('#backend-msg'), err.message, 'error');
    }
  });

  $('#backend-share').addEventListener('click', async () => {
    const b = getBackend();
    if (!b) return;
    const link = makeLink(b);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Padvinker koppellink', text: 'Open Padvinker, ga naar ⚙ Instellingen en plak deze koppellink:', url: link });
      } else {
        await navigator.clipboard.writeText(link);
        msg($('#backend-msg'), 'Koppellink gekopieerd. Stuur hem naar je gezinsleden.', 'ok');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') msg($('#backend-msg'), `Delen lukte niet. De link is: ${link}`, 'info');
    }
  });

  $('#backend-clear').addEventListener('click', async () => {
    if (!confirm('Dit apparaat loskoppelen van de gedeelde lijst? Je lijst op dit apparaat blijft bewaard.')) return;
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
      if (signupMode) await signUp($('#login-email').value, $('#login-pw').value);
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
      return;
    }
    $('#account-in').hidden = false;
    $('#account-who').textContent = `Ingelogd als ${st.email}`;
    if (st.error) msg($('#account-msg'), st.error, 'error');
    else if (st.role === 'geen-toegang') msg($('#account-msg'), 'Je hebt nog geen toegang tot deze lijst. Vraag de eigenaar om je e-mailadres uit te nodigen.', 'error');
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
    let fam;
    try {
      fam = await loadFamily();
    } catch (err) {
      panel.hidden = false;
      msg($('#family-msg'), err.message, 'error');
      return;
    }
    panel.hidden = false;
    const iAmOwner = fam.members.some((x) => x.user_id === fam.me && x.role === 'owner');
    $('#family-count').textContent = `(${fam.members.length})`;
    $('#family-members').replaceChildren(...fam.members.map((x) => {
      const isMe = x.user_id === fam.me;
      const label = `${x.email}${isMe ? ' (jij)' : ''}`;
      return el('li', { class: 'row family-row' },
        el('div', { class: 'row-main' },
          el('span', { class: 'who' }, label, el('span', { class: 'role' }, x.role === 'owner' ? 'eigenaar' : 'lid')),
          iAmOwner && !isMe
            ? el('button', { type: 'button', class: 'icon-btn', title: 'Uit het gezin halen', 'aria-label': `${x.email} uit het gezin halen`, onclick: () => doRemove(x) }, '✕\uFE0E')
            : null));
    }));
    $('#family-owner').hidden = !iAmOwner;
    $('#family-leave').hidden = iAmOwner;
    if (iAmOwner) {
      $('#family-noinvites').hidden = fam.invites.length > 0;
      $('#family-invites').replaceChildren(...fam.invites.map((x) =>
        el('li', { class: 'row family-row' },
          el('div', { class: 'row-main' },
            el('span', { class: 'who' }, x.email),
            el('button', { type: 'button', class: 'small-btn', onclick: () => shareInvite(x.email) }, 'Delen'),
            el('button', { type: 'button', class: 'icon-btn', title: 'Uitnodiging intrekken', 'aria-label': `Uitnodiging voor ${x.email} intrekken`, onclick: () => doCancel(x.email) }, '✕\uFE0E')))));
    }
  }

  async function shareInvite(email) {
    const b = getBackend();
    if (!b) return;
    const text = inviteText(email, makeLink(b), location.origin + location.pathname);
    try {
      if (navigator.share) await navigator.share({ title: 'Uitnodiging Padvinker', text });
      else {
        await navigator.clipboard.writeText(text);
        msg($('#family-msg'), 'Uitnodiging gekopieerd. Plak hem in een bericht of mail.', 'ok');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') msg($('#family-msg'), 'Delen lukte niet. Gebruik Koppellink delen hierboven.', 'error');
    }
  }

  $('#invite-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const email = await inviteMember($('#invite-email').value);
      $('#invite-email').value = '';
      msg($('#family-msg'), `${email} is uitgenodigd. Tik op Delen om de uitnodiging te sturen.`, 'ok');
      await renderFamily();
    } catch (err) {
      msg($('#family-msg'), err.message, 'error');
    }
  });

  async function doCancel(email) {
    if (!confirm(`Uitnodiging voor ${email} intrekken?`)) return;
    try {
      await cancelInvite(email);
      msg($('#family-msg'), `Uitnodiging voor ${email} ingetrokken.`, 'ok');
      await renderFamily();
    } catch (err) { msg($('#family-msg'), err.message, 'error'); }
  }

  async function doRemove(member) {
    if (!confirm(`${member.email} uit het gezin halen? Diegene kan de lijst daarna niet meer zien.`)) return;
    try {
      await removeMember(member.user_id);
      msg($('#family-msg'), `${member.email} is uit het gezin gehaald.`, 'ok');
      await renderFamily();
    } catch (err) { msg($('#family-msg'), err.message, 'error'); }
  }

  $('#family-leave').addEventListener('click', async () => {
    if (!confirm('Het gezin verlaten? Je ziet de gedeelde lijst daarna niet meer; wat op dit apparaat staat blijft bewaard.')) return;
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
    else if (st.kind === 'offline' || st.kind === 'fout') msg(el, st.message, st.kind === 'fout' ? 'error' : 'info');
    else msg(el, '');
  }
  $('#sync-now').addEventListener('click', () => syncNow());

  // Status eerst: gekoppeld (met Delen, Wijzigen en Loskoppelen), of alleen op dit
  // apparaat (met de invulvelden: koppellink, of zelf invullen onder Geavanceerd).
  function render() {
    const b = getBackend();
    $('#backend-card').classList.toggle('linked', !!b);
    $('#backend-status').textContent = b
      ? `✓ Gekoppeld aan ${new URL(b.url).host}. Je lijst wordt gedeeld met je gezin.`
      : 'Alleen op dit apparaat. Koppel je lijst om hem met je gezin te delen.';
    $('#backend-linked').hidden = !b;
    $('#backend-setup').hidden = !!b && !editingBackend;
    $('#backend-cancel').hidden = !b;
    $('#backend-clear').hidden = !b;
    if (b && editingBackend) $('#backend-advanced').open = true;
    if (b && document.activeElement !== $('#backend-url') && document.activeElement !== $('#backend-key')) {
      $('#backend-url').value = b.url;
      $('#backend-key').value = b.key;
    }
    renderAccount();
  }

  // Koppellink geopend (…#koppel=…): invullen, maar pas opslaan na een tik.
  function takeLinkFromUrl() {
    if (!location.hash.includes('koppel=')) return false;
    const text = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    editingBackend = true;
    $('#backend-link').value = text;
    $('#backend-link').dispatchEvent(new Event('input'));
    return true;
  }

  setMode(false);
  return {
    render,
    takeLinkFromUrl,
    validate: validateBackend,
    onAccountChange: (fn) => { accountChanged = fn; },
    onSyncNow: (fn) => { syncNow = fn; },
    syncStatus: (st) => { lastSync = st; showSync(); },
  };
}
