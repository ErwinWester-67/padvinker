// Padvinker - introductie (1.12.0).
//
// Doel (Erwin): nieuwe gebruikers motiveren voor het enige "werk" in Padvinker (de
// route leren), of eerlijk laten merken dat Padvinker geen probleem van hen oplost.
// Kern van de boodschap: je hoeft niets voor te bereiden. Kies je winkel en vink af
// wat je in je mandje legt; Padvinker leert de volgorde vanzelf (model.learnCheck).
//
// Opbouw: schermvullende pagina's (fullpage.js) met puntjes bovenin en altijd
// "Overslaan ✕" rechtsboven.
//   welkom    → met opt-in "Eerst in 20 seconden zien hoe het werkt" (demo)
//   [demo]    → alleen als gekozen: lijst door elkaar → op volgorde van de route
//   herken    → "Herken je dit?"  Ja → verder · Nee → zijpagina 'nietnodig'
//   zelftest  → drie vragen (tikken)
//   uitkomst  → eerlijk advies (fitAdvice)
//   werk      → "Zo weinig werk is het"
// Daarna gaat onboarding.js verder met de winkel en de lijst (wizard).
//
// runIntro() geeft terug: 'done' (door tot het eind), 'skip' (Overslaan ✕),
// 'list' (gebruiker kiest "gewoon als lijstje": geen route-uitleg meer, wel de app)
// of 'guide' (tikte op "Sneller? Leg onderweg plekken vast": handleiding openen).
// Opnieuw bekijken kan via ⚙ (app.js); dat verandert niets aan de gegevens.

import { showFullPage } from './fullpage.js';

// ---------- Zelftest: pure functies (getest in tests/intro.test.js) ----------
// answers = { same: 'ja'|'nee', size: 'klein'|'midden'|'groot', together: 'ja'|'nee' }
// Punten: vaste winkel weegt het zwaarst (zonder vaste winkel valt er weinig te leren),
// dan de lengte van de lijst; samen boodschappen doen helpt een beetje (gedeelde lijst).
export function fitScore(a) {
  let s = 0;
  if (a.same === 'ja') s += 2;
  if (a.size === 'midden') s += 1;
  if (a.size === 'groot') s += 2;
  if (a.together === 'ja') s += 1;
  return s;
}
// 'goed' (4–5), 'beetje' (2–3) of 'niet' (0–1).
export function fitAdvice(a) {
  const s = fitScore(a);
  return s >= 4 ? 'goed' : s >= 2 ? 'beetje' : 'niet';
}

// ---------- Demo: hoe vaak loop je terug? ----------
// items: [{ name, aisle }] in lijstvolgorde. Terug = het gangpad is lager dan het vorige.
export function backtracks(items) {
  let n = 0;
  for (let i = 1; i < items.length; i++) if (items[i].aisle < items[i - 1].aisle) n++;
  return n;
}
// Voorbeeldlijst in willekeurige (maar vaste) volgorde; aisle = gangpad 1 (ingang) … 6 (kassa).
export const DEMO_ITEMS = [
  { name: 'Melk', aisle: 4 },
  { name: 'Bananen', aisle: 1 },
  { name: 'Pasta', aisle: 3 },
  { name: 'Brood', aisle: 2 },
  { name: 'Kaas', aisle: 4 },
  { name: 'Tomaten', aisle: 1 },
  { name: 'Wasmiddel', aisle: 6 },
  { name: 'Koffie', aisle: 5 },
];

// ---------- Plaatjes (eigen SVG, geen tekst van buiten) ----------
const INK = 'currentColor';
// Plattegrondje met zes gangpaden en een route: rommelig (zigzag) of recht.
function routeArt(straight) {
  const path = straight
    ? 'M14 88 L14 20 L46 20 L46 88 L78 88 L78 20 L110 20 L110 88 L142 88 L142 20 L174 20 L174 88'
    : 'M14 88 L110 30 L46 70 L174 24 L14 40 L142 80 L78 22 L174 88';
  const shelves = [30, 62, 94, 126, 158].map((x) => `<rect x="${x - 4}" y="30" width="8" height="48" rx="2" fill="${INK}" opacity=".15"/>`).join('');
  return `<svg viewBox="0 0 188 104" aria-hidden="true"><rect x="2" y="2" width="184" height="100" rx="10" fill="none" stroke="${INK}" stroke-opacity=".3" stroke-width="2"/>${shelves}<path d="${path}" fill="none" stroke="${straight ? 'var(--brand-text)' : '#d0453b'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${straight ? '0' : '6 5'}"/></svg>`;
}
// Mandje met vinkje (werk-pagina) en een logo-achtig welkom.
const BASKET = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 21 C14 9 34 9 34 21" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/><path d="M7 21 h34 l-4 19 c-.3 1.5-1.4 2-2.6 2 H13.6 c-1.2 0-2.3-.5-2.6-2 Z" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M17 31 l5 5 l9-10" fill="none" stroke="var(--brand-text)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function logo() {
  const img = el('img', 'fp-logo');
  img.src = 'icons/icon.svg'; img.alt = '';
  return img;
}

// ---------- Zelftest: drie vragen met tik-knoppen ----------
const QUESTIONS = [
  { key: 'same', q: 'Doe je je boodschappen meestal in dezelfde winkel?', opts: [['ja', 'Ja'], ['nee', 'Nee, wisselt']] },
  { key: 'size', q: 'Hoeveel staat er meestal op je lijst?', opts: [['klein', 'Minder dan 10'], ['midden', '10 tot 25'], ['groot', 'Meer dan 25']] },
  { key: 'together', q: 'Doe je de boodschappen samen met anderen in je huis?', opts: [['ja', 'Ja'], ['nee', 'Nee']] },
];
function quizContent(answers) {
  return (api) => {
    const box = el('div', 'quiz');
    const update = () => api.setPrimary(QUESTIONS.every((x) => answers[x.key]));
    for (const x of QUESTIONS) {
      const block = el('div', 'quiz-q');
      block.append(el('p', 'quiz-text', x.q));
      const row = el('div', 'quiz-opts');
      row.setAttribute('role', 'radiogroup');
      for (const [val, label] of x.opts) {
        const b = el('button', answers[x.key] === val ? 'quiz-opt on' : 'quiz-opt', label);
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(answers[x.key] === val));
        b.addEventListener('click', () => {
          answers[x.key] = val;
          for (const o of row.children) { o.classList.toggle('on', o === b); o.setAttribute('aria-checked', String(o === b)); }
          update();
        });
        row.append(b);
      }
      block.append(row);
      box.append(block);
    }
    queueMicrotask(update);
    return box;
  };
}

// ---------- Demo: lijst door elkaar → op volgorde ----------
// Tik op "Op volgorde zetten": de regels schuiven naar hun plek (FLIP-animatie) en
// de teller "Teruglopen" gaat van n× naar 0×.
function demoContent() {
  return (api) => {
    const box = el('div', 'demo');
    const count = el('p', 'demo-count');
    const list = el('ol', 'demo-list');
    const rows = DEMO_ITEMS.map((it) => {
      const li = el('li', 'demo-row');
      li.append(el('span', 'demo-name', it.name), el('span', 'demo-aisle', `gangpad ${it.aisle}`));
      li.dataset.aisle = it.aisle;
      return li;
    });
    list.append(...rows);
    const setCount = (n) => {
      count.replaceChildren('Heen en weer lopen: ', el('b', null, `${n}×`));
      count.classList.toggle('good', n === 0);
    };
    setCount(backtracks(DEMO_ITEMS));
    const sortBtn = el('button', 'demo-sort', 'Op volgorde zetten');
    sortBtn.type = 'button';
    sortBtn.addEventListener('click', () => {
      // FLIP: oude posities onthouden, nieuwe volgorde zetten, verschil terugschuiven.
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const before = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
      const sorted = [...rows].sort((a, b) => a.dataset.aisle - b.dataset.aisle); // stabiel: gelijke gangpaden houden hun volgorde
      list.append(...sorted);
      for (const r of sorted) {
        const dy = before.get(r) - r.getBoundingClientRect().top;
        if (!dy || still) continue;
        r.style.transition = 'none';
        r.style.transform = `translateY(${dy}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          r.style.transition = 'transform .6s ease';
          r.style.transform = '';
        }));
      }
      setCount(0);
      sortBtn.hidden = true;
      done.hidden = false;
      api.setPrimary(true);
    });
    const done = el('p', 'demo-done', 'Dit doet Padvinker met jouw winkel. Hij leert de volgorde van hoe jij afvinkt.');
    done.hidden = true;
    box.append(count, list, sortBtn, done);
    return box;
  };
}

// ---------- De pagina's ----------
const ADVICE = {
  goed: {
    title: 'Padvinker past goed bij je',
    lines: ['Je komt vaak in dezelfde winkel en hebt een flinke lijst. Daar haalt Padvinker het meeste uit: na een paar keer loop je je lijst in één keer af.'],
  },
  beetje: {
    title: 'Padvinker helpt je een beetje',
    lines: ['Hoe vaster je winkel en hoe langer je lijst, hoe meer je eraan hebt. Probeer het gerust: het kost je geen extra werk.'],
  },
  niet: {
    title: 'Een gewone lijst-app is voor jou waarschijnlijk net zo handig',
    lines: ['Padvinker is gemaakt voor een vaste winkel en een flinke lijst. Je mag hem gewoon als lijstje gebruiken, of een andere app nemen. Dat is helemaal prima.'],
  },
};

// ---------- Wij-versie: voor een uitgenodigd gezinslid (1.14.0) ----------
// Een gezinslid komt binnen in een lijst die al bestaat: winkel(s), producten en de
// geleerde route komen van het gezin. Dus geen zelftest en geen winkel kiezen, wel:
// het is jullie lijst, en wat jij afvinkt leert de route voor iedereen. Daarom is
// goed afvinken (op het moment dat je pakt, in de goede winkel) hier het belangrijkst.
//   welkom  → "Welkom bij jullie lijst", met opt-in demo (zelfde als bij runIntro)
//   [demo]
//   samen   → drie stappen; voetlink naar "Klopt de volgorde niet?"
// Vervangt de wizardstap "Klaar!" na het koppelen (onboarding.js).
// Geeft 'done' (Aan de slag), 'skip' (Overslaan ✕) of 'guide' (handleiding).
export async function runWijIntro() {
  let withDemo = false;
  const order = () => ['welkom', ...(withDemo ? ['demo'] : []), 'samen'];
  let page = 'welkom';
  for (;;) {
    const seq = order();
    const i = seq.indexOf(page);
    const dots = [i, seq.length];
    const back = i > 0;
    let c;
    if (page === 'welkom') {
      c = await showFullPage({
        dots, art: logo(),
        title: 'Welkom bij jullie lijst',
        lines: [
          'Je deelt de boodschappenlijst nu met je gezin. Wat de een toevoegt, ziet de ander meteen.',
          'Padvinker zet de lijst op de volgorde waarin je door de winkel loopt.',
        ],
        primary: 'Verder',
        secondary: 'Eerst in 20 seconden zien hoe het werkt',
      });
      if (c === 'secondary') { withDemo = true; page = 'demo'; continue; }
      if (c === 'primary') { withDemo = false; page = 'samen'; continue; }
    } else if (page === 'demo') {
      c = await showFullPage({
        dots, back,
        title: 'Zo werkt het',
        lines: ['Een lijst zoals je hem opschrijft: in de volgorde waarin het je te binnen schiet.'],
        content: demoContent(),
        primary: 'Verder', primaryDisabled: true,
      });
      if (c === 'primary') { page = 'samen'; continue; }
    } else if (page === 'samen') {
      c = await showFullPage({
        dots, back, art: BASKET,
        title: 'Samen leren jullie de route',
        list: [
          'Kies in Winkelen linksboven de winkel waar je bent.',
          'Vink af wat je in je mandje legt, op het moment dat je het pakt.',
          'Padvinker leert van iedereen die afvinkt. Hoe vaker jullie winkelen, hoe beter de volgorde.',
        ],
        ordered: true,
        primary: 'Aan de slag',
        footer: 'Klopt de volgorde niet? (handleiding)',
      });
      if (c === 'primary') return 'done';
      if (c === 'footer') return 'guide';
    }
    if (c === 'back') { page = seq[Math.max(0, i - 1)]; continue; }
    return 'skip';
  }
}

// again = true: opnieuw bekeken via ⚙ (laatste knop "Klaar" i.p.v. "Kies je winkel").
export async function runIntro({ again = false } = {}) {
  const answers = {};
  let withDemo = false;
  // Volgorde van de pagina's in dit pad; de demo telt alleen mee als hij gekozen is.
  const order = () => ['welkom', ...(withDemo ? ['demo'] : []), 'herken', 'zelftest', 'uitkomst', 'werk'];
  let page = 'welkom';
  for (;;) {
    const seq = order();
    const i = seq.indexOf(page);
    const dots = [i, seq.length];
    const back = i > 0;
    let c;
    if (page === 'welkom') {
      c = await showFullPage({
        dots, art: logo(),
        title: 'Welkom bij Padvinker',
        sub: 'van recept tot kassa',
        lines: ['Padvinker zet je boodschappenlijst op de volgorde waarin je door je eigen winkel loopt. Geen heen-en-weer meer, niets vergeten.'],
        primary: 'Begin',
        secondary: 'Eerst in 20 seconden zien hoe het werkt',
      });
      if (c === 'secondary') { withDemo = true; page = 'demo'; continue; }
      if (c === 'primary') { withDemo = false; page = 'herken'; continue; }
    } else if (page === 'demo') {
      c = await showFullPage({
        dots, back,
        title: 'Zo werkt het',
        lines: ['Een lijst zoals je hem opschrijft: in de volgorde waarin het je te binnen schiet.'],
        content: demoContent(),
        primary: 'Verder', primaryDisabled: true,
      });
      if (c === 'primary') { page = 'herken'; continue; }
    } else if (page === 'herken') {
      c = await showFullPage({
        dots, back, art: routeArt(false),
        title: 'Herken je dit?',
        lines: ['Je bent al bij de kassa en ziet dat je het brood bent vergeten. Of je loopt drie keer langs de zuivel.'],
        primary: 'Ja, herkenbaar',
        secondary: 'Nee, eigenlijk niet',
      });
      if (c === 'primary') { page = 'zelftest'; continue; }
      if (c === 'secondary') {
        // Zijpagina (zonder puntjes): eerlijk zeggen dat Padvinker misschien niets oplost.
        const n = await showFullPage({
          art: routeArt(true),
          title: 'Dan heb je Padvinker misschien niet nodig',
          lines: ['Loop je al handig door je winkel, dan voegt de volgorde weinig toe. Je mag Padvinker gewoon als lijstje gebruiken, of een andere app nemen. Dat is prima.'],
          primary: 'Toch proberen',
          secondary: 'Gewoon als lijstje gebruiken',
        });
        if (n === 'primary') { page = 'zelftest'; continue; }
        if (n === 'secondary') return 'list';
        return 'skip';
      }
    } else if (page === 'zelftest') {
      c = await showFullPage({
        dots, back,
        title: 'Past Padvinker bij jou?',
        lines: ['Drie vragen, even tikken.'],
        content: quizContent(answers),
        primary: 'Bekijk het advies', primaryDisabled: true,
      });
      if (c === 'primary') { page = 'uitkomst'; continue; }
    } else if (page === 'uitkomst') {
      const adv = fitAdvice(answers);
      const a = ADVICE[adv];
      c = await showFullPage({
        dots, back, art: logo(),
        title: a.title, lines: a.lines,
        primary: adv === 'niet' ? 'Toch proberen' : 'Verder',
        secondary: adv === 'niet' ? 'Gewoon als lijstje gebruiken' : null,
      });
      if (c === 'primary') { page = 'werk'; continue; }
      if (c === 'secondary') return 'list';
    } else if (page === 'werk') {
      c = await showFullPage({
        dots, back, art: BASKET,
        title: 'Zo weinig werk is het',
        list: [
          'Kies je winkel. Dat kost tien seconden.',
          'Doe boodschappen en vink af wat je in je mandje legt. Padvinker kijkt mee.',
          'Na twee à drie keer staat je lijst grotendeels op volgorde.',
        ],
        ordered: true,
        primary: again ? 'Klaar' : 'Kies je winkel',
        secondary: null,
        footer: 'Sneller? Leg onderweg plekken vast (handleiding)',
      });
      if (c === 'primary') return 'done';
      if (c === 'footer') return 'guide';
    }
    if (c === 'back') { page = seq[Math.max(0, i - 1)]; continue; }
    return 'skip';
  }
}
