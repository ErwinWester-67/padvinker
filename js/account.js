// Padvinker - account bij het Supabase-project van het gezin:
// inloggen met e-mail en wachtwoord, account aanmaken (alleen als je
// uitgenodigd bent), uitloggen en lid worden van het gezin.
import { KEY } from './env.js';
import { getBackend } from './settings.js';

let client = null;
let clientFor = null;
let libPromise = null;

// De Supabase-bibliotheek (js/vendor/supabase.js) laden we pas als hij nodig is.
function loadLib() {
  if (window.supabase?.createClient) return Promise.resolve(window.supabase);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL('./vendor/supabase.js', import.meta.url).href;
      s.onload = () => resolve(window.supabase);
      s.onerror = () => { libPromise = null; reject(new Error('De Supabase-bibliotheek kon niet worden geladen.')); };
      document.head.append(s);
    });
  }
  return libPromise;
}

export async function getClient() {
  const b = getBackend();
  if (!b) return null;
  const id = `${b.url}|${b.key}`;
  if (client && clientFor === id) return client;
  const lib = await loadLib();
  client = lib.createClient(b.url, b.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: `${KEY}auth` },
  });
  clientFor = id;
  return client;
}

// Na het wijzigen of loskoppelen van het project: oude verbinding vergeten.
export async function resetClient() {
  if (client) {
    try { await client.auth.signOut({ scope: 'local' }); } catch { /* maakt niet uit */ }
  }
  client = null;
  clientFor = null;
}

// { configured, email, role, error }
// role: 'owner' | 'member' | 'geen-toegang' | null (niet ingelogd)
export async function accountStatus() {
  const c = await getClient();
  if (!c) return { configured: false, email: null, role: null };
  const { data: { session } } = await c.auth.getSession();
  if (!session) return { configured: true, email: null, role: null };
  const { data, error } = await c.rpc('join_household');
  return {
    configured: true,
    email: session.user.email,
    role: error ? null : data,
    error: error ? dutch(error) : null,
  };
}

export async function signIn(email, password) {
  const c = await requireClient();
  const { error } = await c.auth.signInWithPassword({ email: cleanEmail(email), password });
  if (error) throw new Error(dutch(error));
}

// inviteCode = de code uit de koppellink (vanaf database 2.0). Gaat mee als
// gebruikersgegeven; de poortwachter in de database (hook_alleen_uitgenodigd)
// laat het account alleen toe als de code bij de uitnodiging hoort.
export const signUpOptions = (inviteCode) => (inviteCode ? { data: { code: inviteCode } } : undefined);

export async function signUp(email, password, inviteCode = '') {
  const c = await requireClient();
  const { data, error } = await c.auth.signUp({ email: cleanEmail(email), password, options: signUpOptions(inviteCode) });
  if (error) throw new Error(dutch(error));
  if (!data.session) {
    throw new Error('Account gemaakt, maar Supabase wil eerst een bevestiging per mail. Zet in Supabase "Confirm email" uit (Authentication → Sign In / Providers → Email).');
  }
}

// Gezinslid met een geheim wachtwoord uit de uitnodigingslink: inloggen, en
// bestaat het account nog niet, dan aanmaken. Het gezinslid ziet het nooit.
export async function signInWithSecret(email, secret, inviteCode = '') {
  const c = await requireClient();
  email = cleanEmail(email);
  const first = await c.auth.signInWithPassword({ email, password: secret });
  if (!first.error) return;
  if (!/invalid login credentials/i.test(first.error.message)) throw new Error(dutch(first.error));
  const { data, error } = await c.auth.signUp({ email, password: secret, options: signUpOptions(inviteCode) });
  if (error) {
    if (/already registered|already exists/i.test(error.message)) {
      throw new Error('Er bestaat al een account met dit e-mailadres, met een ander wachtwoord. Vraag het gezinshoofd om je opnieuw uit te nodigen, of log in via Instellingen met je eigen wachtwoord.');
    }
    throw new Error(dutch(error));
  }
  if (!data.session) {
    throw new Error('Account gemaakt, maar Supabase wil eerst een bevestiging per mail. Wie het Supabase-project beheert, moet daar "Confirm email" uitzetten.');
  }
}

const OUTDATED_DB = 'De database van je gezin moet eerst worden bijgewerkt: plak supabase/update-0.11.sql in Supabase (SQL Editor → Run). Zie de handleiding.';
const OUTDATED_DB_0113 = 'De database van je gezin moet eerst worden bijgewerkt: plak supabase/update-0.11.3.sql in Supabase (SQL Editor → Run).';
const missingTable = (e) => /42P01|PGRST20[25]|does not exist|could not find the (table|function)/i.test(`${e?.code} ${e?.message}`);

export async function signOut() {
  const c = await getClient();
  if (c) await c.auth.signOut({ scope: 'local' });
}

// ---------- Gezin: leden en uitnodigingen ----------
// Wat je mag zien en doen regelt de database (Row Level Security):
// leden zien de leden; alleen de eigenaar ziet en beheert uitnodigingen.

export async function loadFamily() {
  const c = await requireClient();
  const { data: { session } } = await c.auth.getSession();
  if (!session) throw new Error('Je bent niet ingelogd.');
  const [mem, inv, logins] = await Promise.all([
    c.from('members').select('user_id,email,role,joined_at').order('joined_at'),
    // '*': vanaf 2.0 met code (voor de koppellink); oudere projecten hebben die kolom niet.
    c.from('invites').select('*').order('created_at'),
    c.from('member_logins').select('email,secret'),
  ]);
  if (mem.error) throw new Error(dutch(mem.error));
  // Geheime wachtwoorden (alleen de eigenaar krijgt ze; anderen een lege lijst).
  const secrets = Object.fromEntries((logins.error ? [] : logins.data || []).map((x) => [x.email, x.secret]));
  return {
    me: session.user.id, members: mem.data || [], invites: inv.error ? [] : (inv.data || []),
    secrets, outdated: !!logins.error && missingTable(logins.error),
  };
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Uitnodigen: e-mailadres op de uitnodigingslijst en een nieuw geheim
// wachtwoord (gaat mee in de link). Bestaat het account al, dan krijgt het dit
// wachtwoord (member_secret in de database). Geeft { email, secret }.
export async function inviteMember(email) {
  email = cleanEmail(email);
  if (!EMAIL_RE.test(email)) throw new Error('Vul een geldig e-mailadres in.');
  const c = await requireClient();
  const { data: { session } } = await c.auth.getSession();
  const { data: existing } = await c.from('members').select('email').eq('email', email);
  if (existing && existing.length) throw new Error(`${email} is al lid van het gezin.`);
  const { error } = await c.from('invites').insert({ email, invited_by: session.user.id });
  const msg = inviteError(error);
  if (msg) throw new Error(msg);
  return { email, secret: await memberSecret(email, true) };
}

// Melding bij een mislukte uitnodiging, of null als het goed is.
// 23505 is "bestaat al": al uitgenodigd door dit gezin is prima (nieuwe link),
// maar de database (vanaf 2.0) meldt zo ook dat het adres bij een ander gezin hoort.
export function inviteError(error) {
  if (!error) return null;
  if (/ander gezin|hoort al bij een gezin/i.test(error.message || '')) {
    return 'Dit e-mailadres hoort al bij een ander gezin in deze opslag. Iemand kan maar bij één gezin horen.';
  }
  if (error.code === '23505') return null;
  if (error.code === '42501' || /row-level security/i.test(error.message || '')) return 'Alleen het gezinshoofd kan mensen uitnodigen.';
  return dutch(error);
}

// Het geheim van een gezinslid (of uitnodiging); maakt er een als het er nog
// niet is en zet het als wachtwoord op een bestaand account.
export async function memberSecret(email, renew = false) {
  const c = await requireClient();
  const { data, error } = await c.rpc('member_secret', { em: cleanEmail(email), renew });
  if (error) {
    if (missingTable(error)) throw new Error(OUTDATED_DB_0113);
    throw new Error(dutch(error));
  }
  return data;
}

export async function cancelInvite(email) {
  const c = await requireClient();
  const { error } = await c.from('invites').delete().eq('email', email);
  if (error) throw new Error(dutch(error));
  await c.from('member_logins').delete().eq('email', email);  // geheim mag weg
}

// Eigenaar haalt een lid weg: lidmaatschap, geheim en account (remove_member).
export async function removeMember(userId) {
  const c = await requireClient();
  const { error } = await c.rpc('remove_member', { target: userId });
  if (!error) return;
  if (missingTable(error)) throw new Error(OUTDATED_DB);
  throw new Error(dutch(error));
}

// Zelf het gezin verlaten (alleen lidmaatschap; het account blijft).
export async function leaveFamily() {
  const c = await requireClient();
  const { data: { session } } = await c.auth.getSession();
  const { data, error } = await c.from('members').delete().eq('user_id', session.user.id).select('user_id');
  if (error) throw new Error(dutch(error));
  if (!data || !data.length) throw new Error('Dat lukte niet. Het gezinshoofd kan het gezin niet verlaten.');
}

// ---------- Gezin (vanaf database 2.0) ----------

const OUTDATED_DB_20 = 'De database moet eerst worden bijgewerkt: plak supabase/update-2.0.sql in Supabase (SQL Editor → Run). Zie de handleiding.';

// Rij van de tabel list voor dit gezin: vóór 2.0 altijd id = 1.
// (Zelfde regel als listFilter in sync.js; sync.js importeert dit bestand,
// dus hier een eigen kopie om een kringverwijzing te voorkomen.)
export const listRow = (info) => (info?.household ? ['household_id', info.household] : ['id', 1]);

// Gegevens over je gezin, zoals sync.js ze ook gebruikt:
// { role, household, name, admin, shared, beheerder }. Bij een project van
// vóór 2.0: household null, name '', admin/shared false.
export async function householdInfo() {
  const c = await requireClient();
  const res = await c.rpc('household_info');
  if (!res.error) return res.data || {};
  if (!missingFn(res.error)) throw new Error(dutch(res.error));
  const { data: role, error } = await c.rpc('join_household');
  if (error) throw new Error(dutch(error));
  return { role, household: null, name: '', admin: false, shared: false, beheerder: null };
}

// Is het gekoppelde project de Padvinker-opslag? Werkt ook zonder inloggen
// (welkomstwizard, vóór Account aanmaken). Geeft { gedeeld, beheerder }.
// Project van vóór 2.0, of een fout: { gedeeld: false } (dan geen uitleg).
export async function opslagInfo() {
  const c = await getClient();
  if (!c) return { gedeeld: false, beheerder: null };
  try {
    const { data, error } = await c.rpc('opslag_info');
    if (error || !data) return { gedeeld: false, beheerder: null };
    return { gedeeld: !!data.gedeeld, beheerder: data.beheerder || null };
  } catch {
    return { gedeeld: false, beheerder: null };
  }
}

// Gezinshoofd wijzigt de gezinsnaam.
export async function renameHousehold(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Vul een naam in.');
  if (name.length > 60) throw new Error('De naam mag hooguit 60 tekens hebben.');
  const info = await householdInfo();
  if (!info.household) throw new Error(OUTDATED_DB_20);
  const c = await requireClient();
  const { data, error } = await c.from('households').update({ name }).eq('id', info.household).select('id');
  if (error) throw new Error(dutch(error));
  if (!data || !data.length) throw new Error('Alleen het gezinshoofd kan de naam wijzigen.');
}

// Eigen wachtwoord wijzigen (gezinshoofd; gezinsleden hebben een geheim
// wachtwoord uit de link en zien deze knop niet).
export async function changePassword(password) {
  const c = await requireClient();
  const { error } = await c.auth.updateUser({ password });
  if (error) throw new Error(dutch(error));
}

// Foto's in porties wissen (Supabase neemt er niet onbeperkt tegelijk).
export function inChunks(list, size = 100) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// Gezin opheffen: eerst alle foto's van het gezin wissen (kan niet via SQL),
// dan delete_household (lijst, uitnodigingen, leden en hun accounts).
// Door het gezinshoofd (eigen gezin) of de beheerder.
export async function deleteHousehold(householdId) {
  const c = await requireClient();
  const names = await c.rpc('household_photo_names', { hh: householdId });
  if (names.error) throw new Error(missingFn(names.error) ? OUTDATED_DB_20 : dutch(names.error));
  for (const part of inChunks(names.data || [])) {
    const { error } = await c.storage.from('fotos').remove(part);
    if (error) throw new Error(dutch(error));
  }
  const { error } = await c.rpc('delete_household', { hh: householdId });
  if (error) throw new Error(dutch(error));
}

// ---------- Beheer van de Padvinker-opslag (alleen beheerder) ----------

// Nieuw gezin met een uitnodiging voor het gezinshoofd. Geeft het id terug.
export async function createHousehold(email, name) {
  email = cleanEmail(email);
  if (!EMAIL_RE.test(email)) throw new Error('Vul een geldig e-mailadres in.');
  const c = await requireClient();
  const { data, error } = await c.rpc('create_household', { owner_email: email, hh_name: String(name || '').trim() });
  if (error) throw new Error(missingFn(error) ? OUTDATED_DB_20 : dutch(error));
  return data;
}

// Alle gezinnen: [{ id, name, created_at, owner_email, invited_owner,
// members, updated_at, eigen }]. Nooit de inhoud van een lijst.
export async function adminHouseholds() {
  const c = await requireClient();
  const { data, error } = await c.rpc('admin_households');
  if (error) throw new Error(missingFn(error) ? OUTDATED_DB_20 : dutch(error));
  return data || [];
}

// Tijdelijk wachtwoord voor het gezinshoofd van een ander gezin.
export async function ownerPassword(householdId) {
  const c = await requireClient();
  const { data, error } = await c.rpc('admin_owner_password', { hh: householdId });
  if (error) throw new Error(dutch(error));
  return data;
}

// Gebruik t.o.v. het gratis plan: { db_bytes, foto_bytes, fotos, households, members }.
// Foto's van mijn gezin en de limiet (database 2.1): { fotos, max }, max = null
// bij eigen opslag. Null als dit niet te bepalen is (niet ingelogd, offline,
// database van vóór 2.1): dan laat de app het toevoegen gewoon toe.
export async function fotoTelling() {
  try {
    const c = await getClient();
    if (!c) return null;
    const { data, error } = await c.rpc('foto_telling');
    return error ? null : data;
  } catch {
    return null;
  }
}

// Is de fotomap vol? telling = fotoTelling(). Een foto vervangen telt niet als
// extra foto (de oude gaat weg), dus alleen bij een nieuwe foto (isNew).
export const fotoMapVol = (telling, isNew) =>
  !!(isNew && telling && telling.max != null && telling.fotos >= telling.max);

export async function usageInfo() {
  const c = await requireClient();
  const { data, error } = await c.rpc('usage_info');
  if (error) throw new Error(missingFn(error) ? OUTDATED_DB_20 : dutch(error));
  return data;
}

// ---------- Controleer mijn instellingen ----------
// Alleen lezen: er wordt niets aangemaakt of gewijzigd. step(r) krijgt elk
// resultaat zodra het bekend is: { title, state: 'ok'|'fout'|'zelf'|'niet', text, help }
// (help = anker in de handleiding). Geeft de lijst terug.
const missingFn = (e) => /PGRST202|42883|could not find the function/i.test(`${e?.code} ${e?.message}`);
export async function checkSetup(step = () => {}) {
  const out = [];
  const add = (title, state, text = '', help = '') => { const r = { title, state, text, help }; out.push(r); step(r); return r; };
  const skip = (title) => add(title, 'niet', 'Niet gecontroleerd (eerst het punt hierboven oplossen).');
  let role = null;   // eigenaar, lid of onbekend
  let info = null;   // householdInfo(), zodra ingelogd
  const c = await getClient();
  if (!c) { add('Project gekoppeld', 'fout', 'Dit apparaat is niet gekoppeld.', 'stap6'); return out; }

  // 1. Bereikbaar en juiste sleutel.
  const ping = await c.rpc('ping');
  if (ping.error) {
    const m = `${ping.error.message}`;
    if (/invalid api key|no api key|jwt|401/i.test(m)) add('Project bereikbaar', 'fout', 'De publieke sleutel klopt niet. Vul hem opnieuw in bij Geavanceerd.', 'stap5');
    else if (missingFn(ping.error)) add('Project bereikbaar', 'fout', 'Bereikbaar, maar de database is nog niet klaargezet.', 'stap2');
    else add('Project bereikbaar', 'fout', 'Geen verbinding. Controleer je internet en het projectadres. Slaapt het project? Klik in Supabase op Restore project.', 'wakker');
    for (const t of ['Ingelogd', 'Lid van het gezin', 'Gedeelde lijst', 'Foto-opslag']) skip(t);
  } else {
    add('Project bereikbaar', 'ok');
    // 2. Ingelogd.
    const { data: { session } } = await c.auth.getSession();
    if (!session) {
      add('Ingelogd', 'fout', 'Je bent niet ingelogd. Log in bij Account.', 'stap6');
      for (const t of ['Lid van het gezin', 'Gedeelde lijst', 'Foto-opslag']) skip(t);
    } else {
      add('Ingelogd', 'ok', session.user.email);
      // 3. Lid van het gezin (vanaf 2.0 via household_info, anders join_household).
      let joinError = null;
      try { info = await householdInfo(); } catch (err) { joinError = err; }
      role = info ? info.role : null;
      const wie = info?.name ? ` van ${info.name}` : '';
      if (role === 'owner' || role === 'member') add('Lid van het gezin', 'ok', (role === 'owner' ? 'gezinshoofd' : 'lid') + wie);
      else if (role === 'geen-toegang') add('Lid van het gezin', 'fout', 'Dit e-mailadres is niet uitgenodigd. Vraag het gezinshoofd om je uit te nodigen.', 'gezinsleden');
      else add('Lid van het gezin', 'fout', joinError ? joinError.message : 'Onbekend antwoord.', 'stap2');
      if (role === 'owner' || role === 'member') {
        // 4. Gedeelde lijst (de rij van dit gezin).
        const [col, val] = listRow(info);
        const list = await c.from('list').select('version').eq(col, val).maybeSingle();
        if (list.error) add('Gedeelde lijst', 'fout', `De lijst kon niet worden gelezen (${dutch(list.error)}). Voer stap 2 van de handleiding (opnieuw) uit.`, 'stap2');
        else if (!list.data) add('Gedeelde lijst', 'fout', 'De lijst ontbreekt in de database. Voer stap 2 van de handleiding (opnieuw) uit.', 'stap2');
        else add('Gedeelde lijst', 'ok', `versie ${list.data.version}`);
        // 5. Foto-opslag (vanaf 2.0 de map van het gezin).
        const fotos = await c.storage.from('fotos').list(info.household || '', { limit: 1 });
        if (fotos.error) add('Foto-opslag', 'fout', 'De foto-opslag ontbreekt of is niet toegankelijk. Voer stap 2 van de handleiding (opnieuw) uit.', 'stap2');
        else add('Foto-opslag', 'ok');
      } else {
        for (const t of ['Gedeelde lijst', 'Foto-opslag']) skip(t);
      }
      // 6 t/m 8. Database-updates (alleen de eigenaar van het project; in de
      // Padvinker-opslag is dat de beheerder, niet elk gezinshoofd).
      if (role === 'owner' && (!info.shared || info.admin)) {
        const logins = await c.from('member_logins').select('email', { head: true, count: 'exact' });
        if (logins.error && missingTable(logins.error)) add('Database-update 0.11', 'fout', 'Voer supabase/update-0.11.sql uit.', 'bijwerken');
        else if (logins.error) add('Database-update 0.11', 'fout', dutch(logins.error), 'bijwerken');
        else add('Database-update 0.11', 'ok');
        // Bestaat member_secret? Met een leeg adres weigert hij (niet uitgenodigd): niets verandert.
        const ms = await c.rpc('member_secret', { em: '', renew: false });
        if (ms.error && missingFn(ms.error)) add('Database-update 0.11.3', 'fout', 'Voer supabase/update-0.11.3.sql uit.', 'bijwerken');
        else add('Database-update 0.11.3', 'ok');
        if (!info.household) add('Database-update 2.0', 'fout', 'Voer supabase/update-2.0.sql uit.', 'bijwerken');
        else add('Database-update 2.0', 'ok');
        // 2.1: foto-limiet. Bestaat foto_telling? (alleen lezen)
        if (info.household) {
          const ft = await c.rpc('foto_telling');
          if (ft.error && missingFn(ft.error)) add('Database-update 2.1', 'fout', 'Voer supabase/update-2.1.sql uit.', 'bijwerken');
          else add('Database-update 2.1', 'ok');
        }
      }
    }
  }
  // 8 en 9. Niet van buitenaf te controleren; alleen de eigenaar van het
  // project kan dit in Supabase. In de Padvinker-opslag is dat de beheerder.
  if (role === 'member') return out;
  if (info?.shared && !info.admin) return out;
  add('Bevestigingsmail uit', 'zelf', 'Zelf nakijken in Supabase: Confirm email moet uit staan.', 'stap3');
  add('Poortwachter aan', 'zelf', 'Zelf nakijken in Supabase: de hook Before User Created met hook_alleen_uitgenodigd.', 'stap4');
  return out;
}

async function requireClient() {
  const c = await getClient();
  if (!c) throw new Error('Vul eerst bij "Waar wordt onze lijst bewaard?" het projectadres en de sleutel in.');
  return c;
}

function cleanEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// Foutmeldingen van Supabase in gewone taal.
export function dutch(error) {
  const msg = String(error?.message || error || '');
  if (/uitnodiging is niet geldig/i.test(msg)) return 'Deze uitnodiging is niet geldig. Open de link uit je uitnodiging opnieuw, of vraag om een nieuwe uitnodiging.';
  if (/niet uitgenodigd/i.test(msg)) return 'Dit e-mailadres is niet uitgenodigd. Vraag het gezinshoofd om je uit te nodigen.';
  if (/invalid login credentials/i.test(msg)) return 'E-mailadres of wachtwoord klopt niet.';
  if (/already registered|already exists/i.test(msg)) return 'Er bestaat al een account met dit e-mailadres. Kies Inloggen.';
  const len = msg.match(/at least (\d+) characters/i);
  if (len) return `Het wachtwoord moet minstens ${len[1]} tekens hebben.`;
  if (/weak|pwned|leaked/i.test(msg)) return 'Dit wachtwoord is te zwak of komt voor in gelekte lijsten. Kies een ander.';
  if (/invalid api key|no api key/i.test(msg)) return 'De publieke sleutel klopt niet. Controleer hem bij "Waar wordt onze lijst bewaard?".';
  if (/rate limit|too many/i.test(msg)) return 'Te veel pogingen achter elkaar. Wacht even en probeer het opnieuw.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return 'Geen verbinding met de opslag. Controleer je internet en het projectadres. (Slaapt het project? Wie het Supabase-project beheert, kan het daar wekken.)';
  }
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'Dit e-mailadres is niet geldig.';
  return msg || 'Onbekende fout.';
}
