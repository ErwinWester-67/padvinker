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
    'Jullie lijst en foto\'s staan in de Padvinker-opslag: een beveiligde online database bij Supabase. Andere gezinnen kunnen jullie lijst niet zien: dat regelt de database zelf.',
    `${wie} kan technisch wel alles inzien: jullie lijst, foto's en e-mailadressen. In de app ziet de beheerder alleen jullie gezinsnaam, het gezinshoofd, het aantal leden en het aantal foto's.`,
    'Liever dat niemand kan meekijken? Kies dan voor eigen opslag: een eigen gratis Supabase-project (zie de handleiding). Overstappen kan later met een kopie.',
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
