// Live2D models and pictures as the desktop pet (P8), in the real pet window: 3D stays the default,
// the Desktop-Pet tab and the ring choose the kind for a character. Both take clicks only where
// they are drawn, change with the mood and move with the voice; without Live2D's core the pet says
// what is missing instead of breaking. Pictures under 131-*.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

async function open(options) {
  const app = await launch({}, options);
  const { browser } = app;
  // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
  const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const [main] = await browser.getWindowHandles();
  return {
    ...app,
    invoke,
    main,
    emit: (event, payload) => invoke('plugin:event|emit', { event, payload }),
    shot: (name) => browser.saveScreenshot(path.join(screenshotDir, `131-pet-${name}.png`)),
    /** The Desktop-Pet tab in the main window. */
    openTab: async () => {
      await browser.switchToWindow(main);
      await browser.execute((el) => el.click(), await browser.$('button=Companion'));
      await browser.waitUntil(async () => {
        if (await browser.$('[data-pet-figures]').isExisting()) return true;
        await browser.execute(() => [...document.querySelectorAll('button')].find((b) => /Desktop-Pet/.test(b.textContent ?? ''))?.click());
        return false;
      }, { timeout: 20_000, interval: 500, timeoutMsg: 'Wahl der Figur im Pet-Tab fehlt' });
    },
    openPet: async () => {
      await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
      await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
      const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
      await browser.switchToWindow(pet);
      return pet;
    },
  };
}

const live2dCanvas = '[data-avatar-format="live2d"] canvas';
// Not the one still fading out after the mood changed.
const pictureOf = '[data-avatar-format="picture"] img.pet-picture-in';

const app = await open();
try {
  const { browser, home, invoke, emit, shot, main } = app;
  // An accessory on the disk (never put on here, so the file itself does not matter), and a bond one pat short of the second level.
  const accessories = path.join(home, 'data', 'accessories');
  mkdirSync(accessories, { recursive: true });
  const [hat] = JSON.parse(readFileSync(new URL('../presets/accessories_registry.json', import.meta.url), 'utf8')).items;
  writeFileSync(path.join(accessories, hat.file), Buffer.alloc(hat.size_bytes));
  assert.ok((await invoke('get_accessories', { lang: 'de' })).some((item) => item.path), 'Zubehör nicht gefunden');
  const { active_character_id: charId } = await invoke('load_settings');
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  await invoke('save_pet_bond', { charId, bond: JSON.stringify({ points: 119, day, days: 5, lastMealAt: Date.now(), lastPlayAt: Date.now(), announced: 1 }) });
  const bond = async () => JSON.parse(await invoke('get_pet_bond', { charId }));
  await app.openTab();
  const pressed = (kind) => browser.$(`#pet-figure-${kind}`).getAttribute('aria-pressed');
  assert.equal(await pressed('3d'), 'true', '3D ist nicht mehr der Standard');
  const pet = await app.openPet();
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt das 3D-Modell nicht mehr' });

  // Chosen in the tab: preview and pet follow at once.
  const choose = async (kind) => {
    await browser.switchToWindow(main);
    await browser.$(`#pet-figure-${kind}`).waitForEnabled({ timeout: 20_000 });
    await browser.$(`#pet-figure-${kind}`).click();
    assert.equal(await pressed(kind), 'true');
  };
  await choose('picture');
  await browser.$(`[data-pet-preview] ${pictureOf}`).waitForExist({ timeout: 20_000, timeoutMsg: 'Bild-Vorschau fehlt' });
  await browser.switchToWindow(pet);
  await browser.$(pictureOf).waitForExist({ timeout: 20_000, timeoutMsg: 'Pet zeigt das Bild nicht' });
  await browser.pause(800);
  await shot('bild');

  const cursor = (x, y) => emit('pet:cursor', { x, y, inside: true, button: null, through: true, gx: x, gy: y, t: Date.now() });
  const clickThrough = () => browser.execute(() => document.documentElement.dataset.petClickThrough);
  const takesClicksOnlyOnFigure = async (kind) => {
    const size = await browser.execute(() => [window.innerWidth, window.innerHeight]);
    await browser.waitUntil(async () => {
      await cursor(size[0] / 2, size[1] * 0.6);
      return (await clickThrough()) === 'false';
    }, { timeout: 15_000, interval: 50, timeoutMsg: `${kind}: Klick kommt nicht an` });
    await browser.waitUntil(async () => {
      await cursor(3, size[1] * 0.12);
      return (await clickThrough()) === 'true';
    }, { timeout: 15_000, interval: 50, timeoutMsg: `${kind}: Klick daneben geht nicht durch` });
  };
  await takesClicksOnlyOnFigure('Bild');

  // Another mood brings its own picture (not joy: it may be smiling already, greeting).
  await emit('pet:pick-emotion', 'sadness');
  await browser.waitUntil(
    async () => {
      const shown = await browser.execute((selector) => [...document.querySelectorAll(selector)].map((img) => img.dataset.portrait), pictureOf);
      return shown.some((source) => /sad/.test(source));
    },
    { timeout: 15_000, interval: 200, timeoutMsg: 'Bild folgt der Stimmung nicht' },
  );
  await browser.pause(700);
  await shot('bild-traurig');
  await browser.$('.pet-picture-out').waitForExist({ reverse: true, timeout: 5000, timeoutMsg: 'Altes Bild bleibt nach dem Überblenden stehen' });

  await choose('live2d');
  await browser.$(`[data-pet-preview] ${live2dCanvas}`).waitForExist({ timeout: 40_000, timeoutMsg: 'Live2D-Vorschau fehlt' });
  await browser.pause(1500);
  await browser.$('[data-pet-figures]').scrollIntoView({ block: 'start' });
  await shot('live2d-tab');
  await browser.switchToWindow(pet);
  await browser.$(live2dCanvas).waitForExist({ timeout: 40_000, timeoutMsg: 'Pet zeigt Live2D nicht' });
  await browser.pause(3000);
  await shot('live2d');
  await takesClicksOnlyOnFigure('Live2D');
  await emit('pet:audio', { amplitude: 0.45, visemes: { aa: 0.45, ih: 0, ou: 0, ee: 0, oh: 0 } });
  await browser.pause(400);
  await shot('live2d-spricht');
  await emit('pet:audio', { amplitude: 0, visemes: null });

  // The bond reaches its second level: a blossom needs a 3D head, so nothing is announced or worn.
  const noBlossom = async (when) => assert.equal(await browser.execute(() => /Blüte im Haar/.test(document.body.textContent)), false, `Blüte ohne 3D-Figur angekündigt (${when})`);

  // The ring, entry by entry, for each kind: what a flat figure cannot do is not offered.
  const items = () => browser.execute(() => [...document.querySelectorAll('[data-pet-radial] [role^="menuitem"]')].map((el) => ({ id: el.id, label: el.getAttribute('aria-label'), group: el.hasAttribute('aria-haspopup') })));
  const click = (id) => browser.execute((item) => document.getElementById(item)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
  const openRing = async () => {
    await browser.waitUntil(async () => {
      if ((await items()).length) return true;
      await browser.execute(() => (document.querySelector('canvas') ?? document.querySelector('[data-avatar-format] img')).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 })));
      await browser.pause(500);
      return (await items()).length > 0;
    }, { timeout: 15_000, timeoutMsg: 'Ring öffnet nicht' });
  };
  const closeRing = async () => {
    // The first Escape closes only an open sub arc.
    await browser.waitUntil(async () => {
      await browser.execute(() => document.querySelector('[data-pet-radial]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await browser.pause(250);
      return (await items()).length === 0;
    }, { timeout: 10_000, interval: 100, timeoutMsg: 'Ring schließt nicht' });
    await browser.pause(300);
  };
  // The window in front (its title is in the menu) may change meanwhile, on a used desktop.
  const ring = async (attempt = 1) => {
    await openRing();
    const all = [];
    for (const item of await items()) {
      all.push(item.label);
      if (!item.group) continue;
      await click(item.id);
      await browser.pause(150);
      const subs = (await items()).filter((sub) => sub.id.startsWith('pet-radial-sub-'));
      // Closed from outside (another window took the focus): once more from the start.
      if (!subs.length && attempt < 4) return ring(attempt + 1);
      all.push(...subs.filter((sub) => !sub.label.startsWith('Fenster ansehen')).map((sub) => `${item.label} > ${sub.label}`));
    }
    await closeRing();
    return all;
  };
  await openRing();
  await click((await items()).find((item) => item.label === 'Kraulen').id);
  await browser.waitUntil(async () => (await bond()).points >= 120, { timeout: 15_000, timeoutMsg: 'Kraulen zählt nicht' });
  for (let i = 0; i < 8; i += 1) {
    await browser.pause(1000);
    await noBlossom(`nach ${i + 1} s`);
  }
  const flat = await ring();
  await choose('picture');
  await browser.switchToWindow(pet);
  await browser.$(pictureOf).waitForExist({ timeout: 20_000 });
  await browser.pause(1500);
  assert.deepEqual(await ring(), flat, 'Bild und Live2D bieten Verschiedenes an');
  await choose('3d');
  await browser.switchToWindow(pet);
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Zurück zum 3D-Modell geht nicht' });
  await browser.pause(2500);
  const solid = await ring();
  const only3d = solid.filter((label) => !flat.includes(label));
  console.log('Nur 3D:', only3d.join(' | '));
  console.log('Flach:', flat.join(' | '));
  assert.ok(only3d.some((label) => /Zubehör/.test(label)), 'Zubehör fehlt bei 3D oder steht auch bei flachen Figuren');

  // Every plain action once with each flat kind: no error, and the figure is still there.
  for (const [kind, figure] of [['live2d', live2dCanvas], ['picture', pictureOf]]) {
    await choose(kind);
    await browser.switchToWindow(pet);
    await browser.$(figure).waitForExist({ timeout: 40_000 });
    await browser.pause(1000);
    await browser.execute(() => {
      window.petErrors = [];
      window.addEventListener('error', (e) => window.petErrors.push(String(e.message)));
      window.addEventListener('unhandledrejection', (e) => window.petErrors.push(String(e.reason)));
    });
    for (const label of ['Füttern', 'Winken', 'Tanzen', 'Ball spielen', 'Schere, Stein, Papier', 'Hütchenspiel']) {
      const known = flat.find((entry) => entry === label || entry.endsWith(`> ${label}`));
      if (!known) continue;
      await openRing();
      const [top] = known.split(' > ');
      await click((await items()).find((item) => item.label === top)?.id);
      await browser.pause(200);
      const subs = (await items()).filter((sub) => sub.id.startsWith('pet-radial-sub-'));
      const sub = subs.find((item) => known.endsWith(`> ${item.label}`)) ?? subs[0];
      if (sub) await click(sub.id);
      await browser.pause(1200);
      await shot(`${kind}-${label.replace(/\W+/g, '-').toLowerCase()}`);
      assert.ok(await browser.$(figure).isExisting(), `${kind}: Figur weg nach „${label}“`);
      await browser.keys('Escape');
      await closeRing();
    }
    assert.deepEqual(await browser.execute(() => window.petErrors), [], `${kind}: Fehler im Pet`);
  }
  await browser.switchToWindow(main);
  await invoke('toggle_desktop_pet', { enable: false });
} finally {
  await app.close();
}

// Live2D's core was never agreed to: the pet says so (the card to agree is in the tab's preview).
const bare = await open({ live2dCore: false });
try {
  const { browser } = bare;
  await bare.openTab();
  // Off until the models on the disk are read.
  await browser.$('#pet-figure-live2d').waitForEnabled({ timeout: 20_000, timeoutMsg: 'Live2D-Modelle nicht gefunden' });
  await browser.$('#pet-figure-live2d').click();
  await browser.$('[data-pet-preview] [data-live2d-core="missing"]').waitForExist({ timeout: 20_000, timeoutMsg: 'Zustimmung fehlt in der Vorschau' });
  await browser.$('[data-pet-figures]').scrollIntoView({ block: 'start' });
  await bare.shot('ohne-core-tab');
  await bare.openPet();
  await browser.waitUntil(() => browser.execute(() => document.body.textContent.includes('fehlt noch Deine Zustimmung')), {
    timeout: 30_000, timeoutMsg: 'Pet sagt nicht, was fehlt',
  });
  await bare.shot('ohne-core');
  console.log('OK pet-flat-figures');
} finally {
  await bare.close();
}
