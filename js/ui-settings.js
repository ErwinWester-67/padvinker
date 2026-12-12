// Padvinker - scherm Instellingen: "Waar bewaren we onze lijst?" en Account.
import { getBackend, setBackend, clearBackend, validateBackend, makeLink, parseLink } from './settings.js';
import { accountStatus, signIn, signUp, signOut, resetClient } from './account.js';

const $ = (sel) => document.querySelector(sel);

const ROLE_TEXT = {
  owner: 'eigenaar van deze lijst',
  member: 'lid van het gezin',
};

export function initSettings({ onBack }) {
  let signupMode = false;
  let accountChanged = () => {};
  let syncNow = () => {};
  let lastSync = { kind: 'uit' };

  function msg(el, text, kind = 'info') {
    el.textContent = text || '';
    el.className = `form-msg ${kind}`;
    el.hidden = !text;
  }

  // ---------- Waar bewaren we onze lijst? ----------
  $('#settings-back').addEventListener('click', onBack);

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
    if (!getBackend()) { panel.hidden = true; return; }
    panel.hidden = false;
    $('#account-in').hidden = true;
    $('#login-form').hidden = true;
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
  }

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

  function render() {
    const b = getBackend();
    $('#backend-status').textContent = b
      ? `Gekoppeld aan ${new URL(b.url).host}.`
      : 'Nog niet gekoppeld: je lijst staat alleen op dit apparaat.';
    if (b && document.activeElement !== $('#backend-url') && document.activeElement !== $('#backend-key')) {
      $('#backend-url').value = b.url;
      $('#backend-key').value = b.key;
    }
    $('#backend-share').hidden = !b;
    $('#backend-clear').hidden = !b;
    renderAccount();
  }

  // Koppellink geopend (…#koppel=…): invullen, maar pas opslaan na een tik.
  function takeLinkFromUrl() {
    if (!location.hash.includes('koppel=')) return false;
    const text = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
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
