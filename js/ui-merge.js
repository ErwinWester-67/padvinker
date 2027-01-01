// Padvinker - venster "Samenvoegen met…" (v1.21.1): een ander eigen product kiezen.
// Bedoeld voor dubbele producten, zoals "Aardappels kruimig" en "Kruimige aardappelen".
// Het samenvoegen zelf doet model.js (mergeProducts); app.js vraagt welke naam blijft.
//
// Gebruik: const other = await pickProduct({ product, ideas, search });
//   product  het product dat je aan het wijzigen bent
//   ideas    producten die er het meest op lijken: staan er meteen als knopje
//   search   functie(tekst) → producten, voor het zoekveld
//   Geeft het gekozen product, of null (Annuleren, Esc of ernaast getikt).
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...children.flat().filter((c) => c != null));
  return e;
}

export function pickProduct({ product, ideas, search }) {
  return new Promise((resolve) => {
    // Meteen antwoorden en zichzelf opruimen, net als ask.js.
    const done = (p) => { if (dlg.open) dlg.close(); dlg.remove(); resolve(p); };
    const chip = (p) => el('button', { type: 'button', class: 'chip', onclick: () => done(p) }, p.name);
    const hits = el('div', { class: 'chips like-hits' });
    const input = el('input', { type: 'search', class: 'cat-q', placeholder: 'Zoek in jouw producten', autocomplete: 'off', 'aria-label': 'Zoek in jouw producten' });
    const fill = () => {
      const q = input.value.trim();
      const found = q ? search(q) : ideas;
      hits.replaceChildren(...(found.length ? found.map(chip) : q ? [el('span', { class: 'hint' }, 'Niets gevonden.')] : []));
    };
    input.addEventListener('input', fill);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }); // kiezen is altijd een tik
    const dlg = el('dialog', { class: 'sheet like-sheet', 'aria-label': `${product.name} samenvoegen` },
      el('div', { class: 'sheet-body' },
        el('h2', { class: 'sheet-title' }, `${product.name} samenvoegen met…`),
        el('p', { class: 'hint' }, 'Kies het product dat eigenlijk hetzelfde is. Daarna kies je welke naam blijft.'),
        input, hits,
        el('div', { class: 'like-more' }, el('button', { type: 'button', class: 'link-btn', onclick: () => done(null) }, 'Annuleren'))));
    // Ernaast tikken sluit; de tik moet er ook begonnen zijn.
    let downOutside = false;
    dlg.addEventListener('pointerdown', (e) => { downOutside = e.target === dlg; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg && downOutside) done(null); });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    document.body.append(dlg);
    fill();
    dlg.showModal();
    if (!ideas.length) input.focus();
  });
}
