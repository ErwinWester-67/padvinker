// Padvinker - import van geplakte tekst (bijvoorbeeld OneNote-pagina's).
// - parseLine: één regel -> { name, qty } (opsommingstekens, vinkjes en nummering weg,
//   hoeveelheid herkend: "2 liter", "500 g", "2x", "x2", "(groot pak)").
// - parseImport: een gewone lijst -> rijen, dubbele namen samengevoegd.
// - parsePages: OneNote-pagina's (titel + datumregel + tijd) -> [{ title, rows }].
import { capFirst, norm } from './model.js';

const UNITS = [
  'gram', 'gr', 'g', 'kilo', 'kg', 'liter', 'l', 'ml', 'cl', 'dl',
  'stuks', 'stuk', 'st', 'pak', 'pakken', 'pakje', 'pakjes', 'zak', 'zakken', 'zakje', 'zakjes',
  'blik', 'blikken', 'fles', 'flessen', 'pot', 'potten', 'bos', 'bosjes', 'doos', 'dozen',
  'rol', 'rollen', 'krat', 'kratten', 'bakje', 'bakjes', 'plakken', 'tros', 'net',
].join('|');
const NUM = String.raw`\d+(?:[.,]\d+)?(?:\s*[-/]\s*\d+(?:[.,]\d+)?)?`;

// Opsommingstekens, vinkjes, "[ ]"/"[x]" en nummering aan het begin.
const BULLET = /^(?:[\s\-–—*•·◦▪▫●○■□☐☑☒✓✔✗✘>]+|\[[ xX✓]?\]\s*|\d+[.)]\s+)+/;
const LEAD_QTY = new RegExp(String.raw`^(${NUM})\s*(?:x\s+|(${UNITS})\.?\s+|(?=[a-zà-ÿ]{3}))`, 'i');
// Achteraan: "2", "2 liter", "1liter", "2x", "x2".
const TRAIL_QTY = new RegExp(String.raw`\s+(?:(${NUM})\s*(${UNITS})?\.?|(${NUM})?\s*x|x\s*(${NUM}))$`, 'i');
const PAREN = /\s*\(([^()]+)\)$/;
const HAS_UNIT = new RegExp(String.raw`\b(?:${UNITS})\b`, 'i');

// OneNote-paginakop: titel, dan een datumregel, dan eventueel een tijdregel.
const DATE_LINE = /^(maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag)\s+\d{1,2}\s+\p{L}+\s+\d{4}$/iu;
const TIME_LINE = /^\d{1,2}:\d{2}$/;
const TITLE_PREFIX = /^sectie\s*[-–:]\s*/i;

// Harde spaties -> gewone, meerdere spaties -> één, geen spatie vóór een komma.
export function cleanLine(line) {
  return (line || '').replace(/[   ]/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}

export function parseLine(line) {
  if (/^\s*\/\//.test(line || '')) return null; // "// uitleg" (bijv. in het plek-sjabloon)
  let s = cleanLine(line).replace(BULLET, '').trim();
  if (!s) return null;
  let qty = '';

  // Haakjes aan het eind zijn alleen een hoeveelheid als er een cijfer of eenheid in staat:
  // "(groot pak)" wel, "Uien (rode)" niet.
  const paren = s.match(PAREN);
  if (paren && (/\d/.test(paren[1]) || HAS_UNIT.test(paren[1]))) {
    qty = paren[1].trim();
    s = s.slice(0, paren.index).trim();
  }

  if (!qty) {
    const lead = s.match(LEAD_QTY);
    if (lead && s.length > lead[0].length) {
      qty = lead[2] ? `${lead[1]} ${lead[2]}` : lead[1];
      s = s.slice(lead[0].length).trim();
    }
  }
  if (!qty) {
    const trail = s.match(TRAIL_QTY);
    if (trail && trail.index > 0) {
      qty = trail[1] ? (trail[2] ? `${trail[1]} ${trail[2]}` : trail[1]) : (trail[3] || trail[4] || '');
      s = s.slice(0, trail.index).trim();
    }
  }
  s = s.replace(/[:;,.]+$/, '').trim();
  if (!s || !/\p{L}/u.test(s)) return null;
  return { name: capFirst(s), qty };
}

// Hele tekst: regels omzetten en dubbele namen samenvoegen (de eerste hoeveelheid telt).
export function parseImport(text) {
  const seen = new Map();
  for (const line of (text || '').split(/\r?\n/)) {
    const r = parseLine(line);
    if (!r) continue;
    const k = norm(r.name);
    if (!seen.has(k)) seen.set(k, r);
    else if (!seen.get(k).qty && r.qty) seen.get(k).qty = r.qty;
  }
  return [...seen.values()];
}

// Kop van een plek in een eigen lijst of het plek-sjabloon: "# Gangpad 2" of
// "Bij het bier:". Geeft de naam, of null. (Een artikel met een dubbele punt
// aan het eind wordt dus een kop; zo staat het ook in de uitleg.)
export function headingOf(line) {
  const t = cleanLine(line);
  const m = t.match(/^#+\s*(.*\S)\s*$/) || t.match(/^(?!\/\/)(.*\p{L}.*?)\s*:$/u);
  return m ? capFirst(m[1].replace(/:$/, '').trim()) : null;
}

// Eén of meer OneNote-pagina's, of een lijst met koppen (# of :). Tekst vóór de
// eerste kop krijgt title ''.
// Pagina's zonder artikelen vallen weg.
export function parsePages(text) {
  const lines = (text || '').split(/\r?\n/).map(cleanLine);
  const pages = [];
  let cur = { title: '', lines: [] };
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] && DATE_LINE.test(lines[i + 1] || '')) {
      pages.push(cur);
      cur = { title: capFirst(lines[i].replace(TITLE_PREFIX, '')), lines: [] };
      i += 1;                                           // datumregel overslaan
      if (TIME_LINE.test(lines[i + 1] || '')) i += 1;  // tijdregel overslaan
      continue;
    }
    const head = headingOf(lines[i]);
    if (head) {
      pages.push(cur);
      cur = { title: head, lines: [] };
      continue;
    }
    cur.lines.push(lines[i]);
  }
  pages.push(cur);
  return pages
    .map((p) => ({ title: p.title, rows: parseImport(p.lines.join('\n')) }))
    .filter((p) => p.rows.length);
}

// Plek-sjabloon om in je eigen notitie-app in te vullen en daarna te plakken.
// groups = [{ spot: 'Gangpad 2', names: ['Melk', …] }] in looproute-volgorde
// (wat Padvinker al weet); leeg = een voorbeeld. Uitleg staat op regels met //.
export function spotTemplate(storeName = '', groups = []) {
  const head = [
    `// Plek-sjabloon voor Padvinker${storeName ? ` (${storeName})` : ''}.`,
    '// Zet je plekken in de volgorde waarin je door de winkel loopt.',
    '// Een plek is een regel met # ervoor; de naam kies je zelf.',
    '// Daaronder wat je daar koopt, één per regel (hoeveelheid mag erachter).',
    '// Klaar? Kopieer alles en plak het in Padvinker bij Lijst importeren.',
    '',
  ];
  const body = groups.length ? groups : [
    { spot: 'Groente bij de ingang', names: ['Boerenkool', 'Spitskool 1 stuk', 'Bananen'] },
    { spot: 'Gangpad 2', names: ['Volkorenbrood', 'Pindakaas'] },
    { spot: 'Bij het bier', names: ['Bier 6', 'Chips'] },
  ];
  return [...head, ...body.flatMap((g) => [`# ${g.spot}`, ...g.names, ''])].join('\n').trimEnd() + '\n';
}
