// Desktop pet with a 3D figure (Live2D and pictures: `pet-flat-figures.mjs`): the pet interface (loaded in the test window with
// `?pet=true`) gets its state and pointer as events. A 2D file from an older version is refused (a note
// instead of the figure); a GLB model shows, and clicks go through outside the figure only (hit
// test on the drawn pixels).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';
import { makeGlb } from './tools/make-glb.mjs';

const { browser, home, close } = await launch({ avatar_mode: 'inochi2d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const emit = (event, payload) => invoke('plugin:event|emit', { event, payload });
const clickThrough = () => browser.execute(() => document.documentElement.dataset.petClickThrough);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  // The Inochi2D view is gone since 0.8: the saved choice becomes the picture, with a word about it.
  await browser.waitUntil(async () => (await invoke('load_settings')).avatar_mode === '2d', { timeout: 10_000, timeoutMsg: 'Alter Avatar-Modus bleibt gespeichert' });
  assert.match(await browser.$('body').getText(), /Inochi2D-Puppen werden nicht mehr unterstützt/);
  const glbFile = path.join(home, 'Testrig.glb');
  writeFileSync(glbFile, await makeGlb());
  const glb = await invoke('import_vrm_model', { sourcePath: glbFile });

  // The pet interface in this window; the main window would send the same events.
  await browser.setWindowSize(300, 440);
  await browser.execute(() => window.location.assign(`${window.location.pathname}?pet=true`));
  await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000, timeoutMsg: 'Pet-Oberfläche fehlt' });
  const state = (modelPath) => ({
    characterName: 'Testfigur', modelPath, emotion: 'joy', expression: 'happy', motions: [], gesture: null,
    appLanguage: 'de', theme: 'obsidian', colorMode: 'dark', thinking: false,
  });

  // A 2D file is no pet: the note shows.
  await browser.waitUntil(async () => {
    await emit('pet:state', state('C:/alt/Testpuppe.inp'));
    return browser.$('[data-pet-solid]').isExisting();
  }, { timeout: 30_000, interval: 1000, timeoutMsg: 'Pet zeigt keinen Hinweis für die 2D-Puppe' });

  // A real 3D model shows as the figure.
  await browser.waitUntil(async () => {
    await emit('pet:state', state(glb.path));
    return browser.$('[data-avatar-format="gltf"]').isExisting();
  }, { timeout: 60_000, interval: 1000, timeoutMsg: 'GLB im Pet lädt nicht' });
  assert.equal(await browser.$('[data-pet-solid]').isExisting(), false, 'Hinweis bleibt trotz 3D-Modell');

  await browser.saveScreenshot(path.join(screenshotDir, '113-pet-only-3d.png'));
  const size = await browser.execute(() => [window.innerWidth, window.innerHeight]);
  const cursor = (x, y) => emit('pet:cursor', { x, y, inside: true, button: null, through: true, gx: x, gy: y, t: Date.now() });
  // On the figure (middle, lower half) the pet takes the click …
  // (several points down the middle: the test rig is slim)
  await browser.waitUntil(async () => {
    for (const share of [0.35, 0.5, 0.6, 0.7, 0.8, 0.9]) {
      await cursor(size[0] / 2, size[1] * share);
      await browser.pause(150);
      if ((await clickThrough()) === 'false') return true;
    }
    return false;
  }, { timeout: 20_000, interval: 300, timeoutMsg: 'Figur fängt den Klick nicht' });
  // The pointer there is the user's hand: open over the body, closed while pressed.
  const hand = (type, buttons) =>
    browser.execute((kind, pressed) => {
      const target = document.querySelector('canvas');
      const { innerWidth: w, innerHeight: h } = window;
      target.dispatchEvent(new PointerEvent(kind, { bubbles: true, button: kind === 'pointermove' ? -1 : 0, buttons: pressed, clientX: w / 2, clientY: h * 0.7 }));
      const figure = target.closest('[data-pet-hand]');
      return figure ? [figure.dataset.petHand, getComputedStyle(target).cursor] : [null, ''];
    }, type, buttons);
  const over = await hand('pointermove', 0);
  assert.equal(over[0], 'open', 'Keine offene Hand über der Figur');
  assert.match(over[1], /^url\(.+\) 16 17, grab$/, 'Zeigerbild fehlt');
  const pressed = await hand('pointerdown', 1);
  assert.equal(pressed[0], 'closed', 'Hand greift nicht zu');
  assert.match(pressed[1], /^url\(.+\) 16 17, grabbing$/, 'Zeigerbild beim Greifen fehlt');
  await hand('pointerup', 0);
  // … beside it the click goes through to the desktop.
  await browser.waitUntil(async () => {
    await cursor(4, size[1] * 0.5);
    return (await clickThrough()) === 'true';
  }, { timeout: 10_000, interval: 300, timeoutMsg: 'Klick neben der Figur geht nicht durch' });
  // Wayland session (through: false): the pointer is not seen outside, so the window stays clickable.
  await browser.waitUntil(async () => {
    await emit('pet:cursor', { x: 4, y: size[1] * 0.5, inside: true, button: null, through: false, gx: 4, gy: size[1] * 0.5, t: Date.now() });
    return (await clickThrough()) === 'false';
  }, { timeout: 10_000, interval: 300, timeoutMsg: 'Pet unter Wayland nicht greifbar' });
  await browser.saveScreenshot(path.join(screenshotDir, '113-pet-only-3d.png'));
  console.log('Pet nur mit 3D: 2D-Puppe abgelehnt, GLB angezeigt, Hand-Zeiger, Treffertest und Klick-Durchlass bestanden.');
} finally {
  await close();
}
