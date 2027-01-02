// Padvinker - schermvullende pagina (1.11.0).
//
// Eén vaste opbouw voor uitleg, intro en beloningen (Erwins wens: rustig, één ding
// per scherm, altijd een uitweg):
//
//   ● ● ○ ○                Overslaan ✕     ← voortgangspuntjes (optioneel) + uitweg
//   [plaatje]
//   Kop
//   Tekst (een paar korte regels)
//   [ Hoofdknop ]                          ← volle breedte, onderaan (duimbereik)
//   tweede keuze (tekstlink)
//
// Gebruik: const keuze = await showFullPage({ ... });
//   keuze = 'primary' | 'secondary' | 'skip' (✕, Esc of Overslaan) | 'back' (‹).
// Velden van het object:
//   dots:      [huidige index, aantal] of null (geen puntjes)
//   art:       SVG-tekst of DOM-node voor het plaatje, of null
//   title:     kop (tekst)
//   sub:       ondertitel in grijs, vlak onder de kop, of weglaten
//   lines:     array met regels tekst (elk een eigen alinea)
//   list:      array met korte punten (wordt een lijstje), of null
//   ordered:   true = genummerd lijstje (1. 2. 3.) in plaats van bolletjes
//   primary:   tekst op de hoofdknop
//   secondary: tekst van de tekstlink eronder, of null
//   skipLabel: tekst bij ✕ (standaard "Overslaan")
//   back:      true = ‹ linksboven tonen
//   footer:    kleine tekstlink helemaal onderaan (bijv. "Niet meer tonen"), of null;
//              geeft keuze 'footer'
//   content:   functie (api) => Node: eigen inhoud onder de tekst (zelftest, demo).
//              api.setPrimary(enabled, label?) zet de hoofdknop aan/uit of verandert
//              zijn tekst; api.finish(keuze) sluit de pagina met een eigen keuze.
//   primaryDisabled: true = hoofdknop begint uitgeschakeld (content zet hem aan)
// Alle tekst gaat via textContent (nooit innerHTML met tekst van buiten).

let dlg = null;

// Het <dialog> één keer maken en daarna hergebruiken.
function ensureDialog() {
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.className = 'fullpage';
  dlg.setAttribute('aria-labelledby', 'fp-title');
  document.body.append(dlg);
  return dlg;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function showFullPage(opts) {
  const d = ensureDialog();
  return new Promise((resolve) => {
    let done = false;
    const finish = (choice) => {
      if (done) return;
      done = true;
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close();
      resolve(choice);
    };
    const onCancel = (e) => { e.preventDefault(); finish('skip'); }; // Esc = overslaan

    // Bovenrand: ‹ terug, puntjes, Overslaan ✕
    const top = el('div', 'fp-top');
    const back = el('button', 'fp-back', '‹');
    back.type = 'button'; back.setAttribute('aria-label', 'Vorige');
    back.style.visibility = opts.back ? 'visible' : 'hidden';
    back.addEventListener('click', () => finish('back'));
    const dots = el('div', 'fp-dots');
    if (opts.dots) {
      const [i, n] = opts.dots;
      dots.setAttribute('aria-label', `Stap ${i + 1} van ${n}`);
      for (let k = 0; k < n; k++) dots.append(el('span', k === i ? 'on' : k < i ? 'done' : ''));
    }
    const skip = el('button', 'fp-skip', `${opts.skipLabel || 'Overslaan'} ✕`);
    skip.type = 'button';
    skip.addEventListener('click', () => finish('skip'));
    top.append(back, dots, skip);

    // Midden: plaatje, kop, tekst
    const body = el('div', 'fp-body');
    if (opts.art) {
      const art = el('div', 'fp-art');
      if (typeof opts.art === 'string') art.innerHTML = opts.art; // alleen eigen SVG uit de code
      else art.append(opts.art);
      body.append(art);
    }
    const h = el('h1', 'fp-title', opts.title);
    h.id = 'fp-title';
    h.tabIndex = -1; // focus komt op de kop (schermlezer leest hem voor; geen focusrand op een knop)
    body.append(h);
    if (opts.sub) body.append(el('p', 'fp-sub', opts.sub));
    for (const line of opts.lines || []) body.append(el('p', 'fp-line', line));
    if (opts.list?.length) {
      const ul = el(opts.ordered ? 'ol' : 'ul', 'fp-list');
      for (const item of opts.list) ul.append(el('li', null, item));
      body.append(ul);
    }

    // Onderkant: hoofdknop, tweede keuze, voetlink
    const foot = el('div', 'fp-foot');
    const main = el('button', 'primary fp-primary', opts.primary || 'Verder');
    main.type = 'button';
    main.disabled = !!opts.primaryDisabled;
    // Eigen inhoud (na de tekst), met toegang tot de hoofdknop en tot sluiten.
    if (opts.content) {
      const api = {
        setPrimary: (enabled, label) => { main.disabled = !enabled; if (label) main.textContent = label; },
        finish,
      };
      body.append(opts.content(api));
    }
    main.addEventListener('click', () => finish('primary'));
    foot.append(main);
    if (opts.secondary) {
      const sec = el('button', 'link-btn fp-secondary', opts.secondary);
      sec.type = 'button';
      sec.addEventListener('click', () => finish('secondary'));
      foot.append(sec);
    }
    if (opts.footer) {
      const f = el('button', 'link-btn fp-footer', opts.footer);
      f.type = 'button';
      f.addEventListener('click', () => finish('footer'));
      foot.append(f);
    }

    d.replaceChildren(top, body, foot);
    d.addEventListener('cancel', onCancel);
    if (!d.open) d.showModal();
    h.focus({ preventScroll: true });
  });
}
