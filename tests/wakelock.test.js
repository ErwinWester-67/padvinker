// Scherm aan houden in Winkelen (js/wakelock.js, v1.20.1), met een nagemaakte browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDLE, shouldStayOn, createWakeLock } from '../js/wakelock.js';

const tick = () => new Promise((r) => setImmediate(r));

// Nagemaakte browser: telt aanvragen en of er nu een lock is. fail = het toestel weigert.
function setup(t, { fail = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  const doc = new EventTarget();
  doc.hidden = false;
  const s = { enabled: true, shopping: true, left: 3 };
  const log = { asked: 0, on: 0, last: null };
  const nav = { wakeLock: { request: async () => {
    log.asked += 1;
    if (fail) throw new Error('NotAllowedError');
    const lock = new EventTarget();
    let held = true;
    log.on += 1;
    lock.release = async () => { if (held) { held = false; log.on -= 1; lock.dispatchEvent(new Event('release')); } };
    log.last = lock;
    return lock;
  } } };
  const wake = createWakeLock({ getState: () => s, nav, doc });
  const fire = async (type) => { doc.dispatchEvent(new Event(type)); await tick(); };
  const update = async () => { wake.update(); await tick(); };
  const wait = async (ms) => { t.mock.timers.tick(ms); await tick(); };
  return { s, log, doc, wake, fire, update, wait };
}

test('shouldStayOn: alleen in Winkelen, met iets te halen, in beeld en kort na een aanraking', () => {
  const ok = { enabled: true, shopping: true, left: 1, visible: true, idle: 0 };
  assert.equal(shouldStayOn(ok), true);
  for (const change of [{ enabled: false }, { shopping: false }, { left: 0 }, { visible: false }, { idle: IDLE }]) {
    assert.equal(shouldStayOn({ ...ok, ...change }), false, JSON.stringify(change));
  }
});

test('Aan in Winkelen, uit bij een ander scherm, lege lijst of schakelaar uit', async (t) => {
  const x = setup(t);
  for (const [key, off, on] of [['shopping', false, true], ['left', 0, 2], ['enabled', false, true]]) {
    await x.update();
    assert.equal(x.log.on, 1);
    x.s[key] = off;
    await x.update();
    assert.equal(x.log.on, 0, key);
    x.s[key] = on;
  }
});

test('Steeds opnieuw tekenen vraagt niet steeds een nieuwe lock', async (t) => {
  const x = setup(t);
  for (let i = 0; i < 5; i++) await x.update();
  assert.equal(x.log.asked, 1);
});

test('Na 10 minuten niets aanraken uit, na een aanraking weer aan', async (t) => {
  const x = setup(t);
  await x.update();
  await x.wait(IDLE - 1000);
  assert.equal(x.log.on, 1);
  await x.wait(1000);
  assert.equal(x.log.on, 0);
  await x.fire('pointerdown');
  assert.equal(x.log.on, 1);
});

test('Elke aanraking begint de 10 minuten opnieuw', async (t) => {
  const x = setup(t);
  await x.update();
  await x.wait(IDLE - 1000);
  await x.fire('pointerdown');
  await x.wait(IDLE - 1000);
  assert.equal(x.log.on, 1);
  await x.wait(1000);
  assert.equal(x.log.on, 0);
});

test('Een vinkje van een gezinslid (alleen update) telt niet als aanraking', async (t) => {
  const x = setup(t);
  await x.update();
  await x.wait(IDLE - 1000);
  await x.update();
  await x.wait(1000);
  assert.equal(x.log.on, 0);
});

test('Andere app en terug: loslaten en een verse lock vragen', async (t) => {
  const x = setup(t);
  await x.update();
  x.doc.hidden = true;
  await x.fire('visibilitychange');
  assert.equal(x.log.on, 0);
  await x.wait(2 * IDLE);
  x.doc.hidden = false;
  await x.fire('visibilitychange');
  assert.equal(x.log.on, 1);
  assert.equal(x.log.asked, 2);
});

test('Laat het toestel hem zelf los, dan opnieuw bij de volgende aanraking', async (t) => {
  const x = setup(t);
  await x.update();
  await x.log.last.release();
  assert.equal(x.log.on, 0);
  await x.fire('pointerdown');
  assert.equal(x.log.on, 1);
});

test('Winkelen verlaten terwijl de aanvraag nog loopt: toch los', async (t) => {
  const x = setup(t);
  x.wake.update();
  x.s.shopping = false;
  await tick();
  assert.equal(x.log.on, 0);
});

test('Geweigerd of niet ondersteund: geen fout', async (t) => {
  const x = setup(t, { fail: true });
  await x.update();
  await x.fire('pointerdown');
  assert.equal(x.log.on, 0);
  assert.equal(x.log.asked, 2);
  const none = createWakeLock({ getState: () => x.s, nav: {}, doc: new EventTarget() });
  assert.equal(none.supported, false);
  await none.update();
});

test('wakelock.js staat in de lijst van de service worker (werkt zonder internet)', () => {
  assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /'js\/wakelock\.js'/);
});
