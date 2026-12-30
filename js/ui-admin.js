// Padvinker - tegel 🏘 Gezinnen: beheer van de Padvinker-opslag (een gedeeld
// Supabase-project met meerdere gezinnen). Alleen zichtbaar voor de beheerder
// (household_info.admin). Toont nooit de inhoud van een lijst: alleen
// gezinsnaam, gezinshoofd, aantal leden, aantal foto's en datums (rpc admin_households).
//
// Wat de beheerder hier kan:
//   - gebruik zien tegenover het gratis plan (rpc usage_info);
//   - een nieuw gezin maken en het gezinshoofd uitnodigen (create_household,
//     daarna ✉ Mail, Delen… of Link kopiëren met een koppellink; het gezinshoofd kiest zelf
//     een wachtwoord in de welkomstwizard);
//   - per gezin: link opnieuw sturen, tijdelijk wachtwoord, gezin verwijderen.
import { getBackend, makeLink } from './settings.js';
import { createHousehold, adminHouseholds, ownerPassword, usageInfo, deleteHousehold } from './account.js';
import { getHousehold } from './sync.js';
import { ask } from './ask.js';

const $ = (sel) => document.querySelector(sel);

// Gratis plan van Supabase (december 2026): 500 MB database, 1 GB bestanden.
export const FREE_DB = 500 * 1024 * 1024;
export const FREE_FILES = 1024 * 1024 * 1024;

// 12345678 → "12 MB"; onder 1 MB in kB.
export function formatBytes(n) {
  n = Number(n) || 0;
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} kB`;
}

// Regels voor de gebruiksmeter: [{ label, text, pct }].
export function usageLines(u) {
  const pct = (a, b) => Math.min(100, Math.round((Number(a) || 0) * 100 / b));
  return [
    { label: 'Database', text: `${formatBytes(u.db_bytes)} van 500 MB`, pct: pct(u.db_bytes, FREE_DB) },
    { label: "Foto's", text: `${formatBytes(u.foto_bytes)} van 1 GB · ${u.fotos} ${u.fotos === 1 ? 'foto' : "foto's"}`, pct: pct(u.foto_bytes, FREE_FILES) },
    { label: 'Gezinnen', text: `${u.households} ${u.households === 1 ? 'gezin' : 'gezinnen'} · ${u.members} ${u.members === 1 ? 'lid' : 'leden'}`, pct: null },
  ];
}

// Eén regel uitleg per gezin, bijv. "paul@… · 3 leden · bijgewerkt 22 dec".
export function householdDetail(row) {
  const date = (t) => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  if (!row.owner_email) {
    return row.invited_owner
      ? `${row.invited_owner} · uitgenodigd, nog niet aangemeld`
      : 'Geen gezinshoofd en geen uitnodiging';
  }
  const parts = [row.owner_email, `${row.members} ${row.members === 1 ? 'lid' : 'leden'}`];
  if (row.fotos != null) parts.push(`${row.fotos} ${row.fotos === 1 ? 'foto' : "foto's"}`);   // vanaf database 2.1
  if (row.updated_at) parts.push(`bijgewerkt ${date(row.updated_at)}`);
  return parts.join(' · ');
}

// Mail en deeltekst voor een nieuw gezinshoofd. Zonder namen van personen:
// het gaat om de Padvinker-opslag.
export function ownerInviteMail(link, hhName, { again = false } = {}) {
  const subject = again ? 'Je koppellink voor Padvinker' : 'Uitnodiging voor Padvinker';
  const body = [
    'Hoi,',
    '',
    again
      ? `Hier is je link om Padvinker (opnieuw) te koppelen aan de lijst van ${hhName}. Log in met je eigen wachtwoord.`
      : `Je bent uitgenodigd om Padvinker te gebruiken voor de boodschappenlijst van ${hhName}. Jullie lijst staat in de Padvinker-opslag; alleen jullie gezin kan hem zien.`,
    again ? '' : 'Je wordt gezinshoofd: je maakt een account met je eigen wachtwoord en kunt daarna je gezinsleden uitnodigen.',
    '',
    'Jouw persoonlijke link:',
    link,
    '',
    'Tik op de link op je telefoon en volg de stappen.',
    '',
    'Deze link is alleen voor jou bedoeld; stuur hem niet door.',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  return { subject, body };
}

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

export function initAdmin() {
  const tile = $('.settings-tile.households');

  function msg(text, kind = 'info') {
    const m = $('#hh-msg');
    m.textContent = text || '';
    m.className = `form-msg ${kind}`;
    m.hidden = !text;
  }

  // De tegel alleen voor de beheerder. Aangeroepen na elke synchronisatie
  // (dan is household_info bekend) en na in- of uitloggen.
  function update() {
    tile.hidden = !(getBackend() && getHousehold()?.admin);
  }

  // Koppellink voor een gezinshoofd. again = het account bestaat al (wizard
  // begint bij Inloggen); anders Account aanmaken met eigen wachtwoord.
  // code = uitnodigingscode (admin_households.invite_code) bij een nog niet
  // aangemeld gezinshoofd: zonder die code laat de database geen account toe.
  const ownerLink = (email, again, code = '') =>
    makeLink(getBackend(), location.origin + location.pathname, email, { login: again, inviteCode: code });

  function mail(email, hhName, again, code) {
    const { subject, body } = ownerInviteMail(ownerLink(email, again, code), hhName, { again });
    location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  async function share(email, hhName, again, code) {
    const { body } = ownerInviteMail(ownerLink(email, again, code), hhName, { again });
    try {
      if (navigator.share) await navigator.share({ title: 'Uitnodiging Padvinker', text: body });
      else { await navigator.clipboard.writeText(body); msg('Uitnodiging gekopieerd. Plak hem in een bericht of mail.', 'ok'); }
    } catch (err) {
      if (err?.name !== 'AbortError') msg(`Delen lukte niet. Kopieer deze tekst en stuur hem zelf:\n${body}`);
    }
  }
  // Link kopiëren: alleen de koppellink op het klembord, voor wie op een pc
  // geen mail wil openen (het Windows-deelvenster kan geen tekst kopiëren).
  async function copyLink(email, again, code) {
    const link = ownerLink(email, again, code);
    try {
      await navigator.clipboard.writeText(link);
      msg(`Link voor ${email} gekopieerd. Plak hem in een bericht of mail.`, 'ok');
    } catch {
      msg(`Kopiëren lukte niet. Selecteer deze link en kopieer hem zelf:\n${link}`);
    }
  }
  const sendRow = (email, hhName, again, label, code = '') => el('div', { class: 'send-row' },
    el('span', { class: 'send-label' }, label),
    el('button', { type: 'button', class: 'small-btn', onclick: () => mail(email, hhName, again, code) }, '✉\uFE0E Mail'),
    el('button', { type: 'button', class: 'small-btn', onclick: () => share(email, hhName, again, code) }, 'Delen…'),
    el('span', { class: 'send-or' }, 'of'),
    el('button', { type: 'button', class: 'small-btn', onclick: () => copyLink(email, again, code) }, 'Link kopiëren'));

  async function renderUsage() {
    const box = $('#usage-box');
    try {
      const lines = usageLines(await usageInfo());
      box.replaceChildren(...lines.map((l) => el('div', { class: 'usage-line' },
        el('div', { class: 'usage-text' }, el('b', {}, l.label), ` ${l.text}`),
        l.pct == null ? null : el('div', { class: `usage-bar${l.pct >= 80 ? ' full' : ''}`, role: 'meter', 'aria-valuenow': l.pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': `${l.label}: ${l.pct}%` },
          el('span', { style: `width:${l.pct}%` })))));
    } catch (err) {
      box.replaceChildren(el('p', { class: 'form-msg error' }, err.message));
    }
  }

  async function renderList() {
    let rows;
    try { rows = await adminHouseholds(); } catch (err) { msg(err.message, 'error'); return; }
    $('#hh-count').textContent = `(${rows.length})`;
    $('#hh-list').replaceChildren(...rows.map((r) => el('li', { class: 'row family-row hh-row' },
      el('div', { class: 'row-main' },
        el('span', { class: 'who' }, el('b', {}, r.name), r.eigen ? ' (jouw gezin)' : '',
          el('span', { class: 'role' }, householdDetail(r)))),
      // Nog niet aangemeld: uitnodiging (opnieuw) sturen.
      !r.owner_email && r.invited_owner ? sendRow(r.invited_owner, r.name, false, 'Uitnodiging sturen via:', r.invite_code || '') : null,
      // Aangemeld (niet je eigen gezin): link, tijdelijk wachtwoord, verwijderen.
      r.owner_email && !r.eigen ? sendRow(r.owner_email, r.name, true, 'Link opnieuw sturen via:') : null,
      !r.eigen ? el('div', { class: 'button-row hh-actions' },
        r.owner_email ? el('button', { type: 'button', class: 'link-btn', onclick: () => tempPassword(r) }, 'Tijdelijk wachtwoord') : null,
        el('button', { type: 'button', class: 'danger-link', onclick: () => remove(r) }, 'Gezin verwijderen…')) : null)));
  }

  async function tempPassword(r) {
    if (!(await ask({ title: 'Tijdelijk wachtwoord maken?', text: `Voor ${r.owner_email} (${r.name}). Het huidige wachtwoord vervalt.`, yes: 'Wachtwoord maken' }))) return;
    try {
      const pw = await ownerPassword(r.id);
      msg(`Tijdelijk wachtwoord voor ${r.owner_email}: ${pw}\nGeef het door (bijv. telefonisch) en vraag het gezinshoofd het daarna te wijzigen via Account → Wachtwoord wijzigen.`, 'ok');
    } catch (err) { msg(err.message, 'error'); }
  }

  async function remove(r) {
    const typed = await ask({
      title: `Gezin "${r.name}" verwijderen?`,
      text: "Dit wist de lijst, alle foto's, de uitnodigingen en de accounts van alle leden. Dit kun je niet ongedaan maken.",
      yes: 'Gezin verwijderen', danger: true, input: { label: `Typ ter bevestiging: ${r.name}` },
    });
    if (typeof typed !== 'string') return; // Annuleren of Esc
    if (typed.trim().toLowerCase() !== r.name.trim().toLowerCase()) { msg('Niet verwijderd: de gezinsnaam klopte niet.', 'error'); return; }
    msg('Bezig met verwijderen…');
    try {
      await deleteHousehold(r.id);
      msg(`Gezin "${r.name}" is verwijderd.`, 'ok');
    } catch (err) { msg(err.message, 'error'); }
    await load();
  }

  $('#hh-new-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#hh-new-name').value.trim();
    const email = $('#hh-new-email').value;
    try {
      await createHousehold(email, name);
      $('#hh-new-name').value = '';
      $('#hh-new-email').value = '';
      await load();
      msg(`Gezin "${name}" is gemaakt. Stuur de uitnodiging: klik bij het gezin op ✉ Mail, Delen… of Link kopiëren.`, 'ok');
    } catch (err) { msg(err.message, 'error'); }
  });

  async function load() {
    await Promise.all([renderUsage(), renderList()]);
  }
  tile.addEventListener('click', () => { msg(''); load(); });

  return { update, load };
}
