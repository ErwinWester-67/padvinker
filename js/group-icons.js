// Padvinker - plaatjes voor de strook links op de Zoeken-pagina (één per kleurgroep).
//
// Stijl (Erwins keuze): cartoonachtig, donkere omlijning met ronde lijnen en vlakken
// in natuurlijke kleuren (wortel oranje met groen loof), niet in de groepskleur.
// Elk plaatje is een SVG op een raster van 48×48; app.js zet het in de knop.
// Zelf getekend: geen licenties of downloads. Bijstellen = hier de paden aanpassen.

const INK = '#3b2f3a';                 // omlijning
const O = `stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
const svg = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;

export const GROUP_ICONS = {
  // Alles: boodschappenmandje met hengsel.
  all: svg(`
    <path d="M14 21 C14 9 34 9 34 21" fill="none" ${O} stroke-width="2.5"/>
    <path d="M7 21 h34 l-4 19 c-.3 1.5-1.4 2-2.6 2 H13.6 c-1.2 0-2.3-.5-2.6-2 Z" fill="#f2c26b" ${O}/>
    <path d="M17 27 v10 M24 27 v10 M31 27 v10" fill="none" ${O} stroke="#b9823a"/>`),

  // Recepten: opengeslagen kookboek (crème, rode kaft) met een lepel erop.
  recepten: svg(`
    <path d="M4 12 C11 8 19 9 24 13 C29 9 37 8 44 12 V39 C37 35.5 29 36 24 40 C19 36 11 35.5 4 39 Z" fill="#c9473d" ${O}/>
    <path d="M7 11.5 C13 8.5 20 9.5 24 13 V37 C19 33.5 13 33 7 35 Z" fill="#fffaf0" ${O}/>
    <path d="M41 11.5 C35 8.5 28 9.5 24 13 V37 C29 33.5 35 33 41 35 Z" fill="#fffaf0" ${O}/>
    <path d="M11 17 h8 M11 22 h8 M11 27 h6" fill="none" stroke="#b9823a" stroke-width="2" stroke-linecap="round"/>
    <path d="M33 22 V30" fill="none" stroke="#8a8f87" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="33" cy="18.5" rx="3" ry="4" fill="#c6cbd2" ${O} stroke-width="1.6"/>`),

  // Vers: slablad (groen, nerf donkergroen) met een wortel (oranje, groen loof) ervoor.
  vers: svg(`
    <path d="M5 32 C3 19 11 7 23 6 C26 18 20 29 5 32 Z" fill="#8fd16a" ${O}/>
    <path d="M7 30 C12 23 16 16 21 9 M12 24 l-3-3 M16 18 l-4-2" fill="none" stroke="#3f8f2f" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M31 13 C37 11 41 15 39 21 L19 41 C17 43 13.5 40 15.5 38 Z" fill="#f28a24" ${O}/>
    <path d="M27 22 l3 3 M22 28 l3 2.5 M33 18 l2 2" fill="none" stroke="#b85e10" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M34 13 C31 7 33 3 36 2 C38 6 37 10 34 13 Z" fill="#5bb547" ${O}/>
    <path d="M37 16 C42 12 46 13 47 15 C43 19 40 18 37 16 Z" fill="#5bb547" ${O}/>`),

  // Vlees en vis: kippenpoot (lichtbruin, wit botje) en een visje (blauwgrijs).
  'vlees-vis': svg(`
    <path d="M29 9 C33 5 41 5 45 9.5 C41 14 33 14 29 9.5 Z" fill="#9cbfd9" ${O}/>
    <path d="M29 9.5 L24 5.5 L24 13.5 Z" fill="#9cbfd9" ${O}/>
    <circle cx="40.5" cy="8.8" r="1.1" fill="${INK}"/>
    <path d="M27 28 L37 38" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
    <path d="M27 28 L37 38" stroke="#fffaf0" stroke-width="3.6" stroke-linecap="round"/>
    <circle cx="39.5" cy="36" r="3" fill="#fffaf0" ${O}/>
    <circle cx="36" cy="40.5" r="3" fill="#fffaf0" ${O}/>
    <path d="M14 33 C6 29 7 17 16 14 C25 11 33 18 30 26 C28.5 31 21 34 14 33 Z" fill="#d08a4b" ${O}/>
    <path d="M13 21 C15 18 19 17 21 18" fill="none" stroke="#f3c08c" stroke-width="2.2" stroke-linecap="round"/>`),

  // Koeling: melkpak (wit met blauwe band) en een punt kaas met gaatjes (geel).
  koeling: svg(`
    <path d="M6 17 L10 8 h9 L22 17" fill="#e6effb" ${O}/>
    <path d="M6 17 h16 v25 h-16 Z" fill="#ffffff" ${O}/>
    <path d="M7 25 h14 v8 h-14 Z" fill="#4a86d6"/>
    <path d="M6 17 h16 v25 h-16 Z" fill="none" ${O}/>
    <path d="M11 4 h7 v4 h-7 Z" fill="#4a86d6" ${O}/>
    <path d="M20 30 L40 22 L45 30 Z" fill="#ffe28f" ${O}/>
    <path d="M20 30 h25 v11 h-25 Z" fill="#fcc93a" ${O}/>
    <circle cx="26" cy="35.5" r="2" fill="#e0a21a"/><circle cx="35" cy="34.5" r="1.6" fill="#e0a21a"/>
    <circle cx="40.5" cy="38" r="1.3" fill="#e0a21a"/><circle cx="34" cy="26.5" r="1.2" fill="#e0a21a"/>`),

  // Brood en ontbijt: brood met ingesneden bovenkant (goudbruin).
  'brood-ontbijt': svg(`
    <path d="M5 31 C5 19 13 13 24 13 C35 13 43 19 43 31 V38 c0 2.2-1.8 4-4 4 H9 c-2.2 0-4-1.8-4-4 Z" fill="#dc9a50" ${O}/>
    <path d="M7 31 C8 23 14 17 24 17 C34 17 40 23 41 31" fill="none" stroke="#f0c287" stroke-width="2" stroke-linecap="round"/>
    <path d="M15 20 l4 6 M22.5 18 l4 6 M30 19 l4 6" fill="none" stroke="#8a5a2b" stroke-width="2" stroke-linecap="round"/>`),

  // Houdbaar: blik (grijs) met rood etiket.
  houdbaar: svg(`
    <path d="M11 12 V37 c0 2.8 5.8 5 13 5 s13-2.2 13-5 V12" fill="#c6cbd2" ${O}/>
    <path d="M11 18 c0 2.8 5.8 5 13 5 s13-2.2 13-5 v14 c0 2.8-5.8 5-13 5 s-13-2.2-13-5 Z" fill="#e04b3c"/>
    <path d="M11 12 V37 c0 2.8 5.8 5 13 5 s13-2.2 13-5 V12" fill="none" ${O}/>
    <ellipse cx="24" cy="12" rx="13" ry="5" fill="#e9ebee" ${O}/>
    <ellipse cx="24" cy="12" rx="9" ry="3" fill="none" stroke="#9aa1ab" stroke-width="1.5"/>
    <circle cx="24" cy="29" r="4" fill="#fff4d6" ${O} stroke-width="1.5"/>`),

  // Snoep en chips: snoepje met draaiuiteinden (roze met witte strepen).
  snoep: svg(`
    <path d="M14 24 L4 16 L7 24 L4 32 Z" fill="#ffc2dc" ${O}/>
    <path d="M34 24 L44 16 L41 24 L44 32 Z" fill="#ffc2dc" ${O}/>
    <circle cx="24" cy="24" r="10.5" fill="#ff7fb5"/>
    <path d="M19 15.5 C23 21 23 27 19 32.5 M26 13.8 C30 20 30 28 26 34.2" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="10.5" fill="none" ${O}/>`),

  // Drank: flesje (groen glas, wit etiket) met een rood-wit rietje.
  drank: svg(`
    <path d="M27 9 L35 1.5" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    <path d="M27 9 L35 1.5" stroke="#ff6b6b" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M20 5 h8 v6 c0 4 5 6 5 11 V41 c0 2-1 3-3 3 H18 c-2 0-3-1-3-3 V22 c0-5 5-7 5-11 Z" fill="#6cc17c" ${O}/>
    <path d="M15.5 27 h17 v9 h-17 Z" fill="#ffffff" ${O} stroke-width="1.6"/>
    <path d="M19 15 C18 18 17 20 17 23" fill="none" stroke="#b8ecc3" stroke-width="2" stroke-linecap="round"/>`),

  // Diepvries: sneeuwvlok (ijsblauw).
  diepvries: svg(`
    <g stroke="${INK}" stroke-width="5.2" stroke-linecap="round" fill="none">
      <path d="M24 5 V43 M7.5 14.5 L40.5 33.5 M7.5 33.5 L40.5 14.5"/>
      <path d="M19 9 L24 13 L29 9 M19 39 L24 35 L29 39 M8 21 L14 18 L12 12 M40 27 L34 30 L36 36 M8 27 L14 30 L12 36 M40 21 L34 18 L36 12"/>
    </g>
    <g stroke="#7cc4f0" stroke-width="2.8" stroke-linecap="round" fill="none">
      <path d="M24 5 V43 M7.5 14.5 L40.5 33.5 M7.5 33.5 L40.5 14.5"/>
      <path d="M19 9 L24 13 L29 9 M19 39 L24 35 L29 39 M8 21 L14 18 L12 12 M40 27 L34 30 L36 36 M8 27 L14 30 L12 36 M40 21 L34 18 L36 12"/>
    </g>`),

  // Overig (non-food): spuitflesje (paars, wit etiket) met druppeltjes.
  'non-food': svg(`
    <path d="M15 8 h15 l-2 7 h-12 Z" fill="#ffffff" ${O}/>
    <path d="M30 9 h6 v3.5 h-6" fill="#ffffff" ${O}/>
    <path d="M22 15 l-5 7" fill="none" ${O}/>
    <path d="M18 15 h8 v6 h-8 Z" fill="#ffffff" ${O}/>
    <path d="M13 21 h18 v18 c0 2.5-1.5 4-4 4 h-10 c-2.5 0-4-1.5-4-4 Z" fill="#9a6bd1" ${O}/>
    <path d="M16.5 27 h11 v9 h-11 Z" fill="#ffffff" ${O} stroke-width="1.5"/>
    <circle cx="41" cy="7" r="1.6" fill="#7cc4f0"/><circle cx="43.5" cy="12" r="1.3" fill="#7cc4f0"/><circle cx="40" cy="14.5" r="1" fill="#7cc4f0"/>`),
};
