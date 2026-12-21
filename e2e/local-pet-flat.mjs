// Pictures of the flat pet figures (P8), to look at: every bundled Live2D model and a cut-out
// picture in the pet interface, tea and food with both kinds, and a walk in the real pet window.
// Not part of the suite: `node e2e/local-pet-flat.mjs`, pictures under e2e/screenshots/flat-*.
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const emit = (event, payload) => invoke('plugin:event|emit', { event, payload });
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `flat-${name}.png`));

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const { active_character_id: charId } = await invoke('load_settings');
  const choose = (figure) =>
    browser.execute((id, kind) => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ figures: { [id]: kind, flat: kind }, idleActions: false, quietAtNight: false })), charId, figure);

  // A walk, for real: called to the pointer again and again from alternating sides.
  await choose('live2d');
  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440, x: 200, y: 300 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  await browser.switchToWindow((await browser.getWindowHandles()).find((handle) => handle !== main));
  await browser.$('[data-avatar-format="live2d"] canvas').waitForExist({ timeout: 40_000 });
  await browser.pause(3500);
  await emit('pet:come', { x: 1700, y: 900 });
  for (let i = 1; i <= 3; i += 1) {
    await browser.pause(350);
    await shot(`walk-${i}`);
    console.log('Fenster', await browser.execute(() => window.screenX), await browser.execute(() => document.querySelector('[data-desktop-pet]').getAttribute('data-pet-mode')));
  }
  await browser.switchToWindow(main);
  await invoke('toggle_desktop_pet', { enable: false });

  const models = await invoke('scan_live2d_models');
  await browser.setWindowSize(300, 440);
  const state = (extra) => ({
    characterName: 'Testfigur', characterId: 'flat', modelPath: '', live2dPath: '', pictures: null, emotion: 'neutral', expression: 'neutral',
    motions: [], gesture: null, appLanguage: 'de', theme: 'obsidian', colorMode: 'dark', thinking: false, ...extra,
  });
  const show = async (kind, extra, selector) => {
    await choose(kind);
    await browser.execute((figure) => window.location.assign(`${window.location.pathname}?pet=true&n=${figure}${Date.now()}`), kind);
    await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000 });
    await browser.waitUntil(async () => {
      await emit('pet:state', state(extra));
      return browser.$(selector).isExisting();
    }, { timeout: 40_000, interval: 700 });
    await browser.pause(1800);
  };
  const tea = async (name) => {
    // Refused while it is busy greeting.
    await browser.waitUntil(async () => {
      await emit('pet:test-hang', { treat: 'tea' });
      await browser.pause(400);
      return browser.$('[data-pet-cup="user"]').isExisting();
    }, { timeout: 25_000, interval: 600, timeoutMsg: `${name}: kein Tee` });
    await browser.pause(900);
    await shot(`${name}-tee`);
  };
  for (const model of models) {
    const name = path.basename(model.model_path).replace(/\.model3?\.json$/, '');
    await show('live2d', { live2dPath: model.model_path }, '[data-avatar-format="live2d"] canvas');
    await shot(`live2d-${name}`);
    if (/hiyori/i.test(name)) await tea('live2d');
  }
  // A cut-out figure: drawn here, transparent around it.
  const cutout = await browser.execute(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [600, 1000];
    const c = canvas.getContext('2d');
    c.fillStyle = '#f2c9a8';
    c.beginPath();
    c.arc(300, 190, 90, 0, 7);
    c.fill();
    c.fillStyle = '#7c5cff';
    c.beginPath();
    c.moveTo(300, 260);
    c.lineTo(450, 700);
    c.lineTo(150, 700);
    c.fill();
    c.fillStyle = '#333';
    c.fillRect(225, 700, 50, 220);
    c.fillRect(325, 700, 50, 220);
    return canvas.toDataURL();
  });
  await show('picture', { pictures: { base: cutout, moods: {} } }, '[data-avatar-format="picture"] img');
  await shot('bild-frei');
  await tea('bild');
} finally {
  await close();
}
