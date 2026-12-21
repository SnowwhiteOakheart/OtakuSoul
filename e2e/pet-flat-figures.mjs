// Live2D models and pictures as the desktop pet (P8), in the real pet window: 3D stays the default,
// the Desktop-Pet tab and the ring choose the kind for a character. Both take clicks only where
// they are drawn, change with the mood and move with the voice; without Live2D's core the pet says
// what is missing instead of breaking. Pictures under 131-*.
import assert from 'node:assert/strict';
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
const pictureOf = '[data-avatar-format="picture"] img';

const app = await open();
try {
  const { browser, invoke, emit, shot, main } = app;
  await app.openTab();
  const pressed = (kind) => browser.$(`#pet-figure-${kind}`).getAttribute('aria-pressed');
  assert.equal(await pressed('3d'), 'true', '3D ist nicht mehr der Standard');
  const pet = await app.openPet();
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt das 3D-Modell nicht mehr' });

  // Chosen in the tab: preview and pet follow at once.
  const choose = async (kind) => {
    await browser.switchToWindow(main);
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

  // Another mood brings its own picture.
  const usual = await browser.$(pictureOf).getAttribute('data-portrait');
  await emit('pet:pick-emotion', 'joy');
  await browser.waitUntil(
    async () => {
      const shown = await browser.execute((selector) => [...document.querySelectorAll(selector)].map((img) => img.dataset.portrait), pictureOf);
      return shown.some((source) => source !== usual);
    },
    { timeout: 15_000, interval: 200, timeoutMsg: 'Bild folgt der Stimmung nicht' },
  );
  await browser.pause(700);
  await shot('bild-freude');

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

  // The ring offers the kinds too, and nothing a flat figure cannot do.
  await browser.execute(() => document.querySelector('canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 })));
  const onRing = (label) =>
    browser.waitUntil(
      () =>
        browser.execute((name) => {
          const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === name);
          item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          return !!item;
        }, label),
      { timeout: 10_000, timeoutMsg: `„${label}“ fehlt im Ring` },
    );
  await onRing('Figur & Größe');
  await browser.pause(700);
  await shot('live2d-ring');
  const labels = await browser.execute(() => [...document.querySelectorAll('[data-pet-solid][aria-label]')].map((el) => el.getAttribute('aria-label')));
  assert.ok(!labels.includes('Zubehör') && !labels.some((label) => /Bewegungen/.test(label)), `Ring bietet Live2D zu viel an: ${labels.join(', ')}`);
  await onRing('3D-Modell');
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Zurück zum 3D-Modell geht nicht' });
  assert.equal(Object.values(await browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.desktopPetPrefs')).figures))[0], '3d');
  await invoke('toggle_desktop_pet', { enable: false });
} finally {
  await app.close();
}

// Live2D's core was never agreed to: the pet says so (the card to agree is in the tab's preview).
const bare = await open({ live2dCore: false });
try {
  const { browser } = bare;
  await bare.openTab();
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
