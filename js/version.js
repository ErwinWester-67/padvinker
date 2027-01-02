// Versie van de app. Bij elke release samen met CACHE in sw.js ophogen.
export const VERSION = '1.24.0';

// "Nieuw in Padvinker": wat een gebruiker na een update één keer te zien krijgt
// (app.js, maybeShowNews), en later bij ⚙ → "Wat is er nieuw?". Nieuwste versie bovenaan.
// Alleen kleine reparaties in een versie? Dan geen regels hier, en dus ook geen pagina.
//   version: versie waarin het nieuw was
//   points:  korte regels in gewone taal, belangrijkste eerst (hooguit 5)
//   guide:   plek in handleiding.html met de uitleg per versie ("Meer over wat er nieuw is")
// Oudere versies blijven te lezen via "Vorige versie" onderaan de pagina (olderNews).
// De tekst komt uit WIJZIGINGEN.md; die is uitgebreider.
export const NEWS = [
  {
    version: '1.24.0',
    points: [
      'Noem een product zoals jij wilt. Noemt een recept het anders, dan vraagt Padvinker één keer of het hetzelfde is.',
      'Product dubbel? Na samenvoegen herkent Padvinker ook de oude naam.',
      'Andere namen bekijken of toevoegen: Wijzigen → Meer → Ook bekend als.',
    ],
    guide: '#v1-24-0',
  },
  {
    version: '1.23.0',
    points: [
      'Recept: kocht je iets kortgeleden, dan vraagt Padvinker of je het nog in huis hebt.',
      'Suggesties: recepten met wat je kortgeleden kocht. Allemaal zien? Tik links op Recepten.',
      'Hoelang Padvinker suggesties doet, kies je per product bij Wijzigen → Meer.',
    ],
    guide: '#v1-23-0',
  },
  {
    version: '1.22.0',
    points: [
      'Winkelen: een boekje bij de hoeveelheid? Dan hoort het bij een recept. Tik erop om te zien welk.',
    ],
    guide: '#v1-22-0',
  },
  {
    version: '1.21.1',
    points: [
      'Product dubbel? Voeg ze samen bij Wijzigen → Meer.',
      'Recepten herkennen je eigen producten beter. Hetzelfde product staat op één regel.',
      'Het venster Hoeveel blijft bovenaan in beeld.',
    ],
    guide: '#v1-21-1',
  },
  {
    version: '1.21.0',
    points: [
      'Recepten: plak een recept en zet de ingrediënten op je lijst.',
      'Belangrijk: laat je hele gezin updaten. Anders loopt hun lijst niet meer mee.',
      'Hoeveelheden uit recepten tellen op bij je lijst.',
      'Altijd in huis, zoals zout? Dat komt niet vanzelf op je lijst.',
      'Hieronder kun je nu terugbladeren naar vorige versies.',
    ],
    guide: '#v1-21-0',
  },
  {
    version: '1.20.1',
    points: [
      'Winkelen: je scherm blijft aan. Uitzetten kan bij ⚙ → Winkels en plekken.',
      'Lijst maken is rustiger: nog één karretje per tegel. Goud koop je het vaakst.',
      'Namen van plekken zijn beter te lezen.',
    ],
    guide: '#v1-20-1',
  },
  {
    version: '1.20.0',
    points: [
      'Wat op je lijst staat, valt beter op. De hoeveelheid staat rechtsonder.',
      'Karretjes laten zien wat je vaak koopt. Goud koop je het vaakst.',
      'Winkelen: de tegels lopen door, met de plek erboven.',
      'Winkelen: de plek waar je nu bent, is groen.',
      'Padvinker onthoudt op welke dagen je iets kocht, voor latere suggesties.',
    ],
    guide: '#v1-20-0',
  },
];
export const NEWS_MAX = 5; // zoveel punten passen rustig op één scherm

// Versies vergelijken als getallen: 1.9.0 is ouder dan 1.20.0 (als tekst zou dat andersom zijn).
// Geeft < 0 (a ouder), 0 (gelijk) of > 0 (a nieuwer). Leeg telt als de oudste versie.
export function compareVersions(a, b) {
  const A = String(a || '0').split('.').map(Number), B = String(b || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) - (B[i] || 0);
  return 0;
}

// Het nieuws van na versie `seen` (leeg = alles): de punten van alle gemiste versies
// samen, nieuwste eerst, hooguit NEWS_MAX. Geeft { version, points, guide } van de
// nieuwste versie met nieuws, of null als er niets nieuws is.
export function newsSince(seen, news = NEWS) {
  const missed = news.filter((n) => n.points.length && compareVersions(n.version, seen) > 0);
  if (!missed.length) return null;
  return { version: missed[0].version, points: missed.flatMap((n) => n.points).slice(0, NEWS_MAX), guide: missed[0].guide };
}

// Het nieuws van de versie vóór `version`, of null bij de oudste. Voor "Vorige versie".
export function olderNews(version, news = NEWS) {
  return news.find((n) => n.points.length && compareVersions(n.version, version) < 0) || null;
}
