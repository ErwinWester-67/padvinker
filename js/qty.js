// Padvinker - rekenen met hoeveelheden. Pure functies, te testen met node --test.
//
// "Hoeveel" is vrije tekst ("2", "500 gram", "groot pak"). Voor recepten moet Padvinker
// kunnen optellen: 2 zelf + 3 uit een recept = 5. Dat doet sumQty.

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
export const GLYPHS = Object.keys(FRACTIONS).join('');

// Tekst -> getal: "1½" = 1.5, "1 1/2" = 1.5, "1,5" = 1.5, "1.000" = 1000. Geen getal → NaN.
export function toNumber(s) {
  let m = s.match(/^(\d+)?\s*([½¼¾⅓⅔⅛])$/);
  if (m) return Number(m[1] || 0) + FRACTIONS[m[2]];
  m = s.match(/^(?:(\d+)\s+)?(\d)\/(\d)$/);
  if (m) return Number(m[1] || 0) + (Number(m[3]) ? Number(m[2]) / Number(m[3]) : 0);
  if (/^\d{1,3}\.\d{3}$/.test(s)) return Number(s.replace('.', ''));
  return Number(s.replace(',', '.'));
}

// Getal -> tekst: gram en liter met een komma ("1,5"), de rest met een breuk ("1½"),
// want "0,5 bosje" leest niet prettig.
export function showNumber(n, metric) {
  if (!metric) {
    const whole = Math.floor(n);
    const glyph = Object.keys(FRACTIONS).find((g) => Math.abs(n - whole - FRACTIONS[g]) < 0.01);
    if (glyph) return `${whole || ''}${glyph}`;
  }
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

// Gewicht in gram en inhoud in ml: verschillende maten tellen zo bij elkaar op.
const MASS = { g: 1, gr: 1, gram: 1, ons: 100, pond: 500, kg: 1000, kilo: 1000, kilogram: 1000 };
const VOLUME = { ml: 1, cl: 10, dl: 100, l: 1000, liter: 1000 };
// Verpakkingen: enkelvoud en meervoud zijn dezelfde maat ("1 blik" + "2 blikken").
const PACKS = [['pak', 'pakken'], ['zak', 'zakken'], ['blik', 'blikken'], ['fles', 'flessen'], ['pot', 'potten'],
  ['bos', 'bossen'], ['doos', 'dozen'], ['rol', 'rollen'], ['bak', 'bakken'], ['beker', 'bekers'], ['krop', 'kroppen'],
  ['krat', 'kratten'], ['struik', 'struiken'], ['stronk', 'stronken'], ['bol', 'bollen'], ['plak', 'plakken'],
  ['vel', 'vellen'], ['tros', 'trossen'], ['net', 'netten'],
  ...['pakje', 'zakje', 'blikje', 'flesje', 'potje', 'bosje', 'doosje', 'bakje', 'bekertje', 'kuipje', 'bolletje',
    'plakje', 'velletje', 'netje', 'blokje'].map((w) => [w, `${w}s`])];
const PACK = new Map(PACKS.flatMap((p) => p.map((w) => [w, p])));

const QTY = new RegExp(String.raw`^(\d+\s*[${GLYPHS}]|[${GLYPHS}]|\d+\s+\d\/\d|\d\/\d|\d+(?:[.,]\d+)?)\s*([a-z]*)\.?$`, 'i');

// "500 gram" -> { kind: 'mass', n: 500 }. Soorten: mass (gram), volume (ml), count (stuks of
// zonder maat), of de verpakking zelf ('blik'). Niet te lezen ("groot pak", "2-3") → null.
function readQty(q) {
  const m = String(q).trim().match(QTY);
  if (!m) return null;
  const n = toNumber(m[1]);
  const u = m[2].toLowerCase();
  if (!Number.isFinite(n)) return null;
  if (Object.hasOwn(MASS, u)) return { kind: 'mass', n: n * MASS[u], unit: u };
  if (Object.hasOwn(VOLUME, u)) return { kind: 'volume', n: n * VOLUME[u], unit: u };
  if (!u || ['x', 'st', 'stuk', 'stuks'].includes(u)) return { kind: 'count', n, unit: u };
  return PACK.has(u) ? { kind: PACK.get(u)[0], n, unit: u } : null;
}

function showQty(kind, n, units) {
  if (kind === 'mass') return n >= 1000 ? `${showNumber(n / 1000, true)} kg` : `${showNumber(n, true)} gram`;
  if (kind === 'volume') {
    if (n >= 1000) return `${showNumber(n / 1000, true)} liter`;
    return units.every((u) => u === 'dl') ? `${showNumber(n / 100, true)} dl` : `${showNumber(n, true)} ml`;
  }
  if (kind === 'count') return showNumber(n, false);
  return `${showNumber(n, false)} ${PACK.get(kind)[n > 1 ? 1 : 0]}`;
}

// Hoeveelheden optellen. Dezelfde soort maat wordt één getal; wat niet bij elkaar past,
// komt erachter met een +. Lege tellen niet mee. Volgorde: zoals ze binnenkomen.
//   ['2', '3'] → '5' · ['500 gram', '1 kg'] → '1,5 kg' · ['1 zak', '500 gram'] → '1 zak + 500 gram'
export function sumQty(list) {
  const given = list.map((q) => String(q ?? '').trim()).filter(Boolean);
  if (given.length < 2) return given[0] || ''; // één hoeveelheid blijft precies zoals hij is
  const groups = new Map();
  for (const q of given) {
    const r = readQty(q);
    const k = r ? r.kind : `tekst:${q.toLowerCase()}`; // twee keer "groot pak" blijft één keer staan
    const g = groups.get(k) || { kind: r?.kind, n: 0, units: [], text: q, times: 0 };
    g.n += r?.n || 0;
    g.units.push(r?.unit);
    g.times += 1;
    groups.set(k, g);
  }
  return [...groups.values()].map((g) => (g.kind && g.times > 1 ? showQty(g.kind, g.n, g.units) : g.text)).join(' + ');
}
