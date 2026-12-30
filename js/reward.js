// Padvinker - beloningspagina's (1.13.0).
//
// Doel (Erwin): na de intro laten voelen dat afvinken iets oplevert, zonder dat de
// gebruiker iets extra hoeft te doen. Twee schermvullende pagina's (fullpage.js),
// elk met "Sluiten ✕", een hoofdknop "Fijn" en onderaan "Deze meldingen niet meer tonen":
//   1e keer "Klaar met boodschappen" in een winkel:
//      "Padvinker heeft 14 producten op volgorde gezet."
//   3e keer: "Je route in Jumbo is voor 80 % bekend." (routeShare)
// Alleen in winkels waar Padvinker nog aan het leren is: een bestaande gebruiker
// (al veel geleerd vóór deze versie) krijgt ze niet ineens (zie rewardStep).
//
// Bijgehouden per apparaat in localStorage (geen sync; het is alleen een melding):
//   padvinker.rewardDone.<storeId>  aantal keer "Klaar" met iets in je mandje
//   padvinker.noRewards             '1' = gebruiker wil deze meldingen niet meer

import { showFullPage } from './fullpage.js';
import { knownPlaces } from './model.js';

// ---------- Pure functies (getest in tests/reward.test.js) ----------

// Hoeveel procent van je producten heeft in deze winkel een bekende plaats (geleerd
// uit afvinken of een eigen plek)? "Je producten" = alle niet-verwijderde producten:
// een product ontstaat pas als je het op je lijst zet. Niet alleen wat je kocht
// (useCount): kopen = afvinken = leren, dan kwam het bijna altijd op 100 % uit.
// Wat in een andere winkel is gekocht of nog op de lijst staat, telt als nog niet
// bekend. Geeft 0..100 (afgerond), of null zonder producten.
export function routeShare(state, storeId) {
  const all = Object.values(state.products || {}).filter((p) => !p.deleted);
  if (!all.length) return null;
  const known = new Set(knownPlaces(state, storeId).map((k) => k.productId));
  const n = all.filter((p) => known.has(p.id)).length;
  return Math.round((100 * n) / all.length);
}

// Welke beloning hoort bij deze keer "Klaar"? Geeft { step, count } met
//   step   1 (eerste keer), 3 (derde keer) of null (niets tonen)
//   count  nieuwe stand van de teller (opslaan in localStorage)
// prev        teller tot nu toe, of null als hij nog niet bestaat
// checked     aantal producten in je mandje bij deze keer "Klaar"
// learnedNow  m.learnedCount van deze winkel (ná het afvinken)
// off         true = gebruiker koos "Deze meldingen niet meer tonen"
// Een lege keer (niets in je mandje) telt niet. Bestaat de teller nog niet maar heeft
// de winkel meer geleerde producten dan je nu afvinkte, dan was je al eerder aan het
// winkelen (vóór 1.13.0): teller op 3 zonder melding.
export function rewardStep(prev, checked, learnedNow, off = false) {
  if (!checked) return { step: null, count: prev };
  if (prev == null && learnedNow > checked) return { step: null, count: 3 };
  const count = (prev || 0) + 1;
  if (off) return { step: null, count };
  return { step: count === 1 ? 1 : count === 3 ? 3 : null, count };
}

// ---------- Plaatjes (eigen SVG) ----------
const INK = 'currentColor';
// Lijstje dat op volgorde valt: drie regels met vinkjes en een pijl.
const LIST_ART = `<svg viewBox="0 0 120 84" aria-hidden="true">${[14, 38, 62].map((y, i) =>
  `<path d="M10 ${y} l5 5 l9-10" fill="none" stroke="var(--brand-text)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect x="32" y="${y - 3}" width="${70 - i * 12}" height="8" rx="4" fill="${INK}" opacity=".2"/>`).join('')}<path d="M110 10 V72 M104 66 l6 6 l6-6" fill="none" stroke="${INK}" stroke-opacity=".45" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// Voortgangsring met het percentage erin (pct 0..100).
function ringArt(pct) {
  const r = 34, c = 2 * Math.PI * r, on = (c * pct) / 100;
  return `<svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${r}" fill="none" stroke="${INK}" stroke-opacity=".15" stroke-width="8"/><circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--brand-text)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${on} ${c}" transform="rotate(-90 42 42)"/><text x="42" y="48" text-anchor="middle" font-size="18" font-weight="700" fill="${INK}">${pct}%</text></svg>`;
}

// ---------- Tonen ----------
const doneKey = (KEY, storeId) => `${KEY}rewardDone.${storeId}`;
const offKey = (KEY) => `${KEY}noRewards`;

// Aanroepen bij "Klaar met boodschappen", ná het verwerken van het mandje (m.finishShopping).
// ctx = { KEY, state, storeId, storeName, checked, learnedNow, openGuide(hash) }
// Wacht tot de gebruiker de pagina sluit (of doet niets).
export async function maybeShowReward(ctx) {
  const { KEY, state, storeId } = ctx;
  if (!storeId) return;
  const raw = localStorage.getItem(doneKey(KEY, storeId));
  const prev = raw == null ? null : Number(raw) || 0;
  const off = localStorage.getItem(offKey(KEY)) === '1';
  const { step, count } = rewardStep(prev, ctx.checked, ctx.learnedNow, off);
  if (count !== prev) localStorage.setItem(doneKey(KEY, storeId), String(count));
  if (!step) return;

  let choice;
  if (step === 1) {
    const n = ctx.checked;
    choice = await showFullPage({
      art: LIST_ART,
      title: `Padvinker heeft ${n} ${n === 1 ? 'product' : 'producten'} op volgorde gezet`,
      lines: ['Volgende keer staat je lijst al beter.', 'Je hoeft niets te doen: vink gewoon weer af wat je in je mandje legt.'],
      primary: 'Fijn',
      secondary: 'Hoe leert Padvinker?',
      skipLabel: 'Sluiten',
      footer: 'Deze meldingen niet meer tonen',
    });
    if (choice === 'secondary') ctx.openGuide('#zo-werkt');
  } else {
    const pct = routeShare(state, storeId);
    if (pct == null) return;
    choice = await showFullPage({
      art: ringArt(pct),
      title: `Je route in ${ctx.storeName} is voor ${pct}\u00a0% bekend`, // harde spatie: "75 %" niet over twee regels
      lines: pct >= 100
        ? ['Alles wat je koopt, staat op volgorde.']
        : ['Wat nog niet bekend is, leert Padvinker vanzelf bij het afvinken.', 'Wil je het sneller? Leg onderweg plekken vast.'],
      primary: 'Fijn',
      secondary: pct >= 100 ? null : 'Plekken vastleggen voor de rest',
      skipLabel: 'Sluiten',
      footer: 'Deze meldingen niet meer tonen',
    });
    if (choice === 'secondary') ctx.openGuide('#plekken');
  }
  if (choice === 'footer') localStorage.setItem(offKey(KEY), '1');
}
