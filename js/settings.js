// Padvinker - "Waar bewaren we onze lijst?": projectadres en publieke sleutel
// van het Supabase-project van het gezin. Wordt alleen op dit apparaat bewaard
// (localStorage), nooit in de broncode.

const KEY = 'padvinker.backend';
const LINK_PARAM = 'koppel';

export function getBackend() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return v && v.url && v.key ? { url: v.url, key: v.key } : null;
  } catch {
    return null;
  }
}

export function setBackend(b) {
  const v = validateBackend(b);
  localStorage.setItem(KEY, JSON.stringify(v));
  return v;
}

export function clearBackend() {
  localStorage.removeItem(KEY);
}

// Controleer en normaliseer. Gooit een Error met een Nederlandse uitleg.
export function validateBackend({ url, key }) {
  url = String(url || '').trim().replace(/\/+$/, '');
  key = String(key || '').trim();
  if (!url) throw new Error('Vul het projectadres in.');
  let u;
  try { u = new URL(url); } catch { throw new Error('Het projectadres is geen geldig webadres.'); }
  if (u.protocol !== 'https:') throw new Error('Het projectadres moet met https:// beginnen.');
  url = u.origin;
  if (!key) throw new Error('Vul de publieke sleutel in.');
  if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
    throw new Error('Dit is de GEHEIME sleutel. Gebruik die nergens; kies de publieke sleutel (sb_publishable_… of anon).');
  }
  if (!key.startsWith('sb_publishable_') && jwtRole(key) !== 'anon') {
    throw new Error('Dit lijkt geen publieke sleutel. Die begint met sb_publishable_ (of is de anon-sleutel).');
  }
  return { url, key };
}

function jwtRole(key) {
  const parts = key.split('.');
  if (parts.length !== 3 || !key.startsWith('eyJ')) return null;
  try { return JSON.parse(fromB64url(parts[1])).role || null; } catch { return null; }
}

// ---------- Koppellink ----------
// https://…/padvinker/#koppel=<base64url van {"u":…,"k":…,"e":…}>
// e = e-mailadres van de uitgenodigde (optioneel; vult het aanmeldformulier in).
// Het deel na # wordt niet naar de webserver gestuurd.

export function makeLink(b, base = location.origin + location.pathname, email = '') {
  const data = { u: b.url, k: b.key };
  if (email) data.e = String(email).trim().toLowerCase();
  return `${base}#${LINK_PARAM}=${toB64url(JSON.stringify(data))}`;
}

// Herkent een volledige koppellink, alleen het deel na #, of alleen de code.
// Geeft { url, key, email } (email kan leeg zijn) of null.
export function parseLink(text) {
  text = String(text || '').trim();
  if (!text) return null;
  const m = text.match(new RegExp(`(?:^|[#&])${LINK_PARAM}=([A-Za-z0-9_-]+)`));
  const code = m ? m[1] : (/^[A-Za-z0-9_-]{20,}$/.test(text) ? text : null);
  if (!code) return null;
  try {
    const { u, k, e } = JSON.parse(fromB64url(code));
    return { ...validateBackend({ url: u, key: k }), email: typeof e === 'string' ? e : '' };
  } catch {
    return null;
  }
}

function toB64url(s) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
