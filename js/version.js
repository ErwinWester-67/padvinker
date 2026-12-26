// Versie van de app. Bij elke release samen met CACHE in sw.js ophogen.
export const VERSION = '1.11.0';

// Grote UI-wijziging (Erwins keuze: alleen dan, niet bij kleine fixes).
// Terugkerende gebruikers zien één keer de pagina "Padvinker ziet er wat anders uit"
// (app.js, maybeShowUiChange) zolang localStorage padvinker.uiSeen niet gelijk is aan id.
// Bij een volgende grote wijziging: nieuw id + nieuwe regels; anders laten staan.
//   id:    versie waarin de UI veranderde
//   where: korte regels "wat is waar nu"
//   guide: hoofdstuk in handleiding.html voor "Wat is er veranderd?"
export const UI_CHANGE = {
  id: '1.11.0',
  where: [
    'Alles is in één kleur: paars. Winkelen is niet meer groen, Instellingen niet meer blauw.',
    'De categorieën onder het zoekveld verschijnen pas als je iets typt of een groep kiest.',
    'De plaatjes links zijn grijs; de groep die je kiest krijgt kleur.',
  ],
  guide: '#zo-werkt',
};
