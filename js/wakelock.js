// Padvinker - scherm aan houden tijdens het winkelen (v1.20.1, wens Erwin).
//
// Met de Screen Wake Lock API van de browser: zolang de app een "lock" vasthoudt, gaat het
// scherm niet vanzelf uit. Op een iPhone met Padvinker op het beginscherm werkt dat volgens
// WebKit-melding 303885 vanaf iOS 18.4. Kan of wil het toestel het niet (bijvoorbeeld in de
// energiebesparingsstand), dan gebeurt er niets en geldt de gewone instelling van het toestel.

// Zo lang na de laatste aanraking blijft het scherm aan. Daarna mag het uit: dat spaart de
// accu als je de telefoon weglegt, en voorkomt tikken in je broekzak.
export const IDLE = 10 * 60 * 1000;

// Moet het scherm nu aan blijven?
//   enabled  = de schakelaar bij ⚙ staat aan
//   shopping = Winkelen staat open
//   left     = aantal producten dat je nog moet halen
//   visible  = de app is in beeld
//   idle     = ms sinds de laatste aanraking
export function shouldStayOn({ enabled, shopping, left, visible, idle }) {
  return !!enabled && !!shopping && left > 0 && !!visible && idle < IDLE;
}

// Houdt de lock bij. Geeft { supported, update }.
//   update()   aanroepen na elke verandering (scherm, lijst, schakelaar)
//   getState() geeft { enabled, shopping, left }
//   nav, doc, now: alleen voor de tests anders dan de browser zelf
export function createWakeLock({ getState, nav = navigator, doc = document, now = Date.now }) {
  const supported = !!nav.wakeLock?.request;
  let lock = null;        // de lock die we vasthouden, of null
  let asking = false;     // er loopt een aanvraag
  let last = now();       // laatste aanraking
  let timer = null;       // gaat af als de 10 minuten voorbij zijn

  const wanted = () => shouldStayOn({ ...getState(), visible: !doc.hidden, idle: now() - last });

  function drop() {
    const old = lock;
    lock = null;
    old?.release?.().catch(() => {}); // al losgelaten door het toestel: goed
  }

  async function update() {
    if (!supported) return;
    clearTimeout(timer);
    if (!wanted()) { drop(); return; }
    timer = setTimeout(update, last + IDLE - now());
    if (lock || asking) return;
    asking = true;
    try {
      const got = await nav.wakeLock.request('screen');
      lock = got;
      // Het toestel kan hem zelf loslaten (andere app, bijna lege accu): dan opnieuw vragen
      // bij de volgende aanraking of als de app weer in beeld komt.
      got.addEventListener('release', () => { if (lock === got) lock = null; });
    } catch { /* geweigerd: het scherm gaat dan gewoon uit zoals altijd */ }
    asking = false;
    if (!wanted()) drop(); // intussen Winkelen verlaten
  }

  function touched() {
    last = now();
    update();
  }

  if (supported) {
    for (const type of ['pointerdown', 'keydown', 'wheel']) doc.addEventListener(type, touched, { passive: true, capture: true });
    // Terug in beeld telt als aanraking: je pakt de telefoon weer op. Uit beeld: loslaten,
    // zodat we daarna altijd een verse lock vragen.
    doc.addEventListener('visibilitychange', () => (doc.hidden ? update() : touched()));
  }
  return { supported, update };
}
