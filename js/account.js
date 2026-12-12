// Padvinker - account bij het Supabase-project van het gezin:
// inloggen met e-mail en wachtwoord, account aanmaken (alleen als je
// uitgenodigd bent), uitloggen en lid worden van het gezin.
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
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'padvinker.auth' },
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
  const [mem, inv] = await Promise.all([
    c.from('members').select('user_id,email,role,joined_at').order('joined_at'),
    c.from('invites').select('email,created_at').order('created_at'),
  ]);
  if (mem.error) throw new Error(dutch(mem.error));
  return { me: session.user.id, members: mem.data || [], invites: inv.error ? [] : (inv.data || []) };
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function inviteMember(email) {
  email = cleanEmail(email);
  if (!EMAIL_RE.test(email)) throw new Error('Vul een geldig e-mailadres in.');
  const c = await requireClient();
  const { data: { session } } = await c.auth.getSession();
  const { data: existing } = await c.from('members').select('email').eq('email', email);
  if (existing && existing.length) throw new Error(`${email} is al lid van het gezin.`);
  const { error } = await c.from('invites').insert({ email, invited_by: session.user.id });
  if (error) {
    if (error.code === '23505') throw new Error(`${email} is al uitgenodigd.`);
    if (error.code === '42501' || /row-level security/i.test(error.message)) throw new Error('Alleen de eigenaar kan mensen uitnodigen.');
    throw new Error(dutch(error));
  }
  return email;
}

export async function cancelInvite(email) {
  const c = await requireClient();
  const { error } = await c.from('invites').delete().eq('email', email);
  if (error) throw new Error(dutch(error));
}

export async function removeMember(userId) {
  const c = await requireClient();
  const { data, error } = await c.from('members').delete().eq('user_id', userId).select('user_id');
  if (error) throw new Error(dutch(error));
  if (!data || !data.length) throw new Error('Dat lukte niet. Alleen de eigenaar kan leden verwijderen; de eigenaar zelf kan niet weg.');
}

export async function leaveFamily() {
  const c = await requireClient();
  const { data: { session } } = await c.auth.getSession();
  return removeMember(session.user.id);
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
