// Padvinker - eigen vraagvenster (1.19.0), in plaats van confirm/prompt/alert van de browser.
// Staat midden in het scherm, met op de knoppen wat er gebeurt in plaats van OK en Annuleren.
//
// ask(opts) geeft een promise met het antwoord:
//   true            de bovenste knop (yes); met een invoerveld: de getypte tekst
//   false           de tweede knop (no)
//   null            Esc, ernaast getikt of de derde knop (back): er verandert niets
// Let op bij twee knoppen: ook Annuleren geeft false, dus `if (!(await ask(…))) return;` klopt.
// Alleen waar "nee" zelf iets doet (Niet bewaren) moet je false en null uit elkaar houden.
//
// opts: title    korte vraag, bijv. "Nog te halen wissen?"
//       text     uitleg; een lege regel (\n\n) begint een nieuwe alinea
//       yes, no  teksten op de knoppen (no: null = geen tweede knop)
//       back     tekst van een derde, rustige knop: terug zonder iets te doen
//       danger   true = iets weghalen of wissen: rode knop, en de focus op de veilige knop
//       input    { label, value, placeholder }: invoerveld, voor het typen van een naam

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter(Boolean));
  return e;
}

let nr = 0; // voor unieke id's (titel en uitleg koppelen voor schermlezers)

export function ask({ title, text = '', yes = 'Ja', no = 'Annuleren', back = null, danger = false, input = null }) {
  // Elke vraag krijgt een eigen dialog en ruimt zichzelf op. Zo kan er ook een vraag bovenop
  // een open venster staan (Wijzigen), en zitten twee vragen elkaar nooit in de weg.
  return new Promise((resolve) => {
    const id = `ask-${++nr}`;
    // Sluiten en meteen antwoorden. Niet wachten op het close-bericht van de browser: dat komt
    // soms laat of niet, en dan zou er na een tik niets gebeuren. Dubbel aanroepen kan geen kwaad.
    const close = (value) => { if (dlg.open) dlg.close(); dlg.remove(); resolve(value); };
    const field = input && el('input', { type: 'text', value: input.value || '', placeholder: input.placeholder || '', autocomplete: 'off' });
    const yesBtn = el('button', { type: 'submit', className: danger ? 'danger-fill' : 'primary' }, yes);
    const noBtn = no && el('button', { type: 'button', onclick: () => close(false) }, no);
    const paras = text.split('\n\n').filter(Boolean).map((t) => el('p', { className: 'finish-line' }, t));
    const form = el('form', { className: 'sheet-body', noValidate: true },
      el('h2', { id, className: 'sheet-title' }, title),
      el('div', { id: `${id}-text`, className: 'ask-text' }, ...paras),
      field && el('label', { className: 'ask-field' }, input.label, field),
      el('div', { className: 'finish-actions' }, yesBtn, noBtn,
        back && el('button', { type: 'button', className: 'link-btn', onclick: () => close(null) }, back)));
    const dlg = el('dialog', { className: 'ask' }, form);
    dlg.setAttribute('aria-labelledby', id);
    dlg.setAttribute('aria-describedby', `${id}-text`);
    form.addEventListener('submit', (e) => { e.preventDefault(); close(field ? field.value : true); });
    // Ernaast tikken: de tik moet er ook begonnen zijn (tekst selecteren en doorslepen telt niet).
    let downOutside = false;
    dlg.addEventListener('pointerdown', (e) => { downOutside = e.target === dlg; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg && downOutside) close(null); });
    // Esc en het teruggebaar van Android: niets veranderen. close is het vangnet als de
    // browser het venster zelf sluit; was er al een antwoord, dan doet dit niets meer.
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
    dlg.addEventListener('close', () => close(null));
    document.body.append(dlg);
    dlg.showModal();
    (field || (danger && noBtn) || yesBtn).focus();
    if (field) field.setSelectionRange(field.value.length, field.value.length); // cursor achteraan
  });
}

// Alleen een melding, met één knop.
export const tell = (title, text = '') => ask({ title, text, yes: 'Begrepen', no: null });

// "Wijzigingen bewaren?" bij het verlaten van een venster met wijzigingen:
// true = bewaren, false = niet bewaren, null = terug naar het bewerken.
export const askSave = () => ask({
  title: 'Wijzigingen bewaren?', yes: 'Bewaren', no: 'Niet bewaren', back: 'Verder bewerken',
});
