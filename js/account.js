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

export async function signUp(email, password) {
  const c = await requireClient();
  const { data, error } = await c.auth.signUp({ email: cleanEmail(email), password });
  if (error) throw new Error(dutch(error));
  if (!data.session) {
    throw new Error('Account gemaakt, maar Supabase wil eerst een bevestiging per mail. Zet in Supabase "Confirm email" uit (Authentication → Sign In / Providers → Email).');
  }
}

// Gezinslid met een geheim wachtwoord uit de uitnodigingslink: inloggen, en
// bestaat het account nog niet, dan aanmaken. Het gezinslid ziet het nooit.
export async function signInWithSecret(email, secret) {
  const c = await requireClient();
  email = cleanEmail(email);
  const first = await c.auth.signInWithPassword({ email, password: secret });
  if (!first.error) return;
  if (!/invalid login credentials/i.test(first.error.message)) throw new Error(dutch(first.error));
  const { data, error } = await c.auth.signUp({ email, password: secret });
  if (error) {
    if (/already registered|already exists/i.test(error.message)) {
      throw new Error('Er bestaat al een account met dit e-mailadres, met een ander wachtwoord. Vraag de eigenaar om je opnieuw uit te nodigen, of log in via Instellingen met je eigen wachtwoord.');
    }
    throw new Error(dutch(error));
  }
  if (!data.session) {
    throw new Error('Account gemaakt, maar Supabase wil eerst een bevestiging per mail. De eigenaar moet in Supabase "Confirm email" uitzetten.');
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
    c.from('invites').select('email,created_at').order('created_at'),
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
  if (error && error.code !== '23505') {          // al uitgenodigd: nieuwe link is prima
    if (error.code === '42501' || /row-level security/i.test(error.message)) throw new Error('Alleen de eigenaar kan mensen uitnodigen.');
    throw new Error(dutch(error));
  }
  return { email, secret: await memberSecret(email, true) };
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
  if (!data || !data.length) throw new Error('Dat lukte niet. De eigenaar kan het gezin niet verlaten.');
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
      // 3. Lid van het gezin.
      const join = await c.rpc('join_household');
      role = join.error ? null : join.data;
      if (role === 'owner' || role === 'member') add('Lid van het gezin', 'ok', role === 'owner' ? 'eigenaar' : 'lid');
      else if (role === 'geen-toegang') add('Lid van het gezin', 'fout', 'Dit e-mailadres is niet uitgenodigd. Vraag de eigenaar om je uit te nodigen.', 'gezinsleden');
      else add('Lid van het gezin', 'fout', join.error ? dutch(join.error) : 'Onbekend antwoord.', 'stap2');
      if (role === 'owner' || role === 'member') {
        // 4. Gedeelde lijst.
        const list = await c.from('list').select('version').eq('id', 1).maybeSingle();
        if (list.error) add('Gedeelde lijst', 'fout', `De lijst kon niet worden gelezen (${dutch(list.error)}). Voer stap 2 van de handleiding (opnieuw) uit.`, 'stap2');
        else if (!list.data) add('Gedeelde lijst', 'fout', 'De lijst ontbreekt in de database. Voer stap 2 van de handleiding (opnieuw) uit.', 'stap2');
        else add('Gedeelde lijst', 'ok', `versie ${list.data.version}`);
        // 5. Foto-opslag.
        const fotos = await c.storage.from('fotos').list('', { limit: 1 });
        if (fotos.error) add('Foto-opslag', 'fout', 'De foto-opslag ontbreekt of is niet toegankelijk. Voer stap 2 van de handleiding (opnieuw) uit.', 'stap2');
        else add('Foto-opslag', 'ok');
      } else {
        for (const t of ['Gedeelde lijst', 'Foto-opslag']) skip(t);
      }
      // 6 en 7. Database-updates (alleen de eigenaar kan dit zien).
      if (role === 'owner') {
        const logins = await c.from('member_logins').select('email', { head: true, count: 'exact' });
        if (logins.error && missingTable(logins.error)) add('Database-update 0.11', 'fout', 'Voer supabase/update-0.11.sql uit.', 'bijwerken');
        else if (logins.error) add('Database-update 0.11', 'fout', dutch(logins.error), 'bijwerken');
        else add('Database-update 0.11', 'ok');
        // Bestaat member_secret? Met een leeg adres weigert hij (niet uitgenodigd): niets verandert.
        const ms = await c.rpc('member_secret', { em: '', renew: false });
        if (ms.error && missingFn(ms.error)) add('Database-update 0.11.3', 'fout', 'Voer supabase/update-0.11.3.sql uit.', 'bijwerken');
        else add('Database-update 0.11.3', 'ok');
      }
    }
  }
  // 8 en 9. Niet van buitenaf te controleren; alleen de eigenaar kan dit in Supabase.
  if (role === 'member') return out;
  add('Bevestigingsmail uit', 'zelf', 'Zelf nakijken in Supabase: Confirm email moet uit staan.', 'stap3');
  add('Poortwachter aan', 'zelf', 'Zelf nakijken in Supabase: de hook Before User Created met hook_alleen_uitgenodigd.', 'stap4');
  return out;
}

async function requireClient() {
  const c = await getClient();
  if (!c) throw new Error('Vul eerst bij "Waar bewaren we onze lijst?" het projectadres en de sleutel in.');
  return c;
}

function cleanEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// Foutmeldingen van Supabase in gewone taal.
export function dutch(error) {
  const msg = String(error?.message || error || '');
  if (/niet uitgenodigd/i.test(msg)) return 'Dit e-mailadres is niet uitgenodigd. Vraag de eigenaar van de lijst om je uit te nodigen.';
  if (/invalid login credentials/i.test(msg)) return 'E-mailadres of wachtwoord klopt niet.';
  if (/already registered|already exists/i.test(msg)) return 'Er bestaat al een account met dit e-mailadres. Kies Inloggen.';
  const len = msg.match(/at least (\d+) characters/i);
  if (len) return `Het wachtwoord moet minstens ${len[1]} tekens hebben.`;
  if (/weak|pwned|leaked/i.test(msg)) return 'Dit wachtwoord is te zwak of komt voor in gelekte lijsten. Kies een ander.';
  if (/invalid api key|no api key/i.test(msg)) return 'De publieke sleutel klopt niet. Controleer hem bij "Waar bewaren we onze lijst?".';
  if (/rate limit|too many/i.test(msg)) return 'Te veel pogingen achter elkaar. Wacht even en probeer het opnieuw.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return 'Geen verbinding met de opslag. Controleer je internet en het projectadres. (Slaapt het project? De eigenaar kan het wekken in Supabase.)';
  }
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'Dit e-mailadres is niet geldig.';
  return msg || 'Onbekende fout.';
}
