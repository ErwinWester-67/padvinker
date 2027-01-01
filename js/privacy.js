// Padvinker - uitleg "Wie kan dit zien?" bij de Padvinker-opslag (een gedeeld
// Supabase-project met meerdere gezinnen). Eén tekst voor Instellingen
// (statuskaart) en de welkomstwizard; de handleiding heeft dezelfde tekst
// (hoofdstuk "Meedoen via de Padvinker-opslag"): wijzig ze samen.
// Bij eigen opslag wordt deze uitleg niet getoond.

// Geeft de alinea's als tekst. beheerder = naam uit de database (opslag.beheerder),
// of leeg: dan alleen de rol.
export function privacyParagraphs(beheerder) {
  const wie = beheerder ? `De beheerder van Padvinker (${beheerder})` : 'De beheerder van Padvinker';
  return [
    'Alleen jullie gezin ziet jullie lijst. Hij is niet openbaar: andere gezinnen en mensen zonder account kunnen er niet bij.',
    'In de Padvinker-opslag, een beveiligde online database bij Supabase, staan jullie lijst, producten, recepten, winkels en foto\'s. Ook staat erin hoe vaak en op welke dagen jullie iets kochten (de laatste 20 dagen per product).',
    `${wie} kan technisch wel alles inzien, ook jullie e-mailadressen. In de app ziet de beheerder alleen jullie gezinsnaam, het gezinshoofd, het aantal leden en het aantal foto's. Supabase beheert de computers waar alles op staat en kan er technisch ook bij.`,
    'Liever dat de beheerder niet kan meekijken? Kies dan voor eigen opslag: een eigen gratis Supabase-project (zie de handleiding). Overstappen kan later met een kopie.',
  ];
}

// Kort opschrift voor de statuskaart.
// info = getHousehold() uit sync.js (of null zolang dat nog niet bekend is).
// Geeft { main, detail }.
export function storageLabel(info, host) {
  const gezin = info?.name ? ` · ${info.name}` : '';
  if (info?.shared) return { main: `☁️ Padvinker-opslag${gezin}`, detail: 'Gedeeld met je gezin.' };
  if (info) return { main: `☁️ Eigen opslag${gezin}`, detail: `Gedeeld met je gezin (${host}).` };
  return { main: '☁️ Gedeeld met je gezin', detail: `Online (${host}).` };
}
