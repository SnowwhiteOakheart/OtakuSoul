// Local check of the toy ball with real windows on the real desktop: the pet opens, the ball is put
// down to its left as if thrown, the pet fetches it and brings it back.
// Not part of `npm run e2e`; run with `node e2e/local-pet-ball.mjs` after `npm run e2e:build`.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launch } from './harness.mjs';

const out = path.resolve(process.env.OTAKUSOUL_SHOTS ?? 'e2e/screenshots/ball');
mkdirSync(out, { recursive: true });
const { browser, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const handles = () => browser.getWindowHandles();
try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const main = (await handles())[0];
  const model = await invoke('import_vrm_model', { sourcePath: path.resolve('assets/vrm/Seed-san.vrm') });
  const state = { characterName: 'Test', modelPath: model.path, emotion: 'neutral', expression: 'neutral', motions: [], gesture: null, appLanguage: 'de', theme: 'obsidian', colorMode: 'dark', thinking: false };
  await browser.execute(() => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ batterySaver: false, liveliness: 'calm', breakReminder: false, knocks: false, hideInFullscreen: false })));
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await handles()).length === 2, { timeout: 20_000 });
  const pet = (await handles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000 });
  await browser.waitUntil(async () => {
    await browser.switchToWindow(main);
    await invoke('plugin:event|emit_to', { target: { kind: 'AnyLabel', label: 'desktop_pet' }, event: 'pet:state', payload: state });
    await browser.switchToWindow(pet);
    return browser.$('[data-motions]').isExisting();
  }, { timeout: 60_000, interval: 1000, timeoutMsg: 'Figur lädt nicht' });
  await browser.pause(4000);
  await browser.switchToWindow(main);
  assert.equal(await invoke('toggle_pet_ball', { enable: true, placement: { x: 900, y: 300, width: 56, height: 56 } }), true);
  await browser.waitUntil(async () => (await handles()).length === 3, { timeout: 20_000 });
  const ball = (await handles()).find((handle) => handle !== main && handle !== pet);
  await browser.switchToWindow(ball);
  await browser.$('[data-pet-ball] button').waitForExist({ timeout: 20_000 });
  await browser.pause(2500);
  await browser.saveScreenshot(path.join(out, 'ball.png'));
  const where = (label) => browser.execute((l) => window.__TAURI_INTERNALS__.invoke('plugin:window|outer_position', { label: l }), label);
  console.log('Ball liegt', JSON.stringify(await where('pet_ball')));
  // Rolls where the script wants it (a real throw would start at the user's mouse pointer).
  const send = (label, event, payload) => invoke('plugin:event|emit_to', { target: { kind: 'AnyLabel', label }, event, payload });
  const from = await where('desktop_pet');
  await send('pet_ball', 'pet:ball-order', { do: 'give', x: from.x - 500, y: from.y + 400, side: -1 });
  await browser.pause(800);
  const lies = await where('pet_ball');
  await send('desktop_pet', 'pet:ball', { do: 'thrown', from: from.x, to: lies.x + 28 });
  const seen = [];
  let shots = 0;
  for (let i = 0; i < 160; i++) {
    await browser.switchToWindow(ball);
    const is = await browser.execute(() => document.querySelector('[data-pet-ball]')?.dataset.petBall);
    const [b, p] = [await where('pet_ball'), await where('desktop_pet')];
    await browser.switchToWindow(pet);
    const mode = await browser.execute(() => document.querySelector('[data-desktop-pet]').dataset.petMode);
    if (seen.at(-1) !== is || i % 20 === 0) console.log(i, is, mode, 'Ball', JSON.stringify(b), 'Pet', JSON.stringify(p));
    if (seen.at(-1) !== is) seen.push(is);
    if (is === 'carried' && shots < 4 && i % 2 === 0) {
      shots += 1;
      await browser.switchToWindow(pet);
      await browser.saveScreenshot(path.join(out, `traegt-${shots}.png`));
    }
    if (seen.includes('carried') && is === 'free') break;
    await browser.pause(300);
  }
  await browser.switchToWindow(pet);
  console.log('Pet', await browser.execute(() => JSON.stringify({ ...document.querySelector('[data-desktop-pet]').dataset })));
  await browser.pause(300);
  await browser.saveScreenshot(path.join(out, 'zurueck.png'));
  assert.deepEqual(seen.slice(-2), ['carried', 'free'], `Pet holt den Ball nicht: ${seen.join(' → ')}`);
  console.log('Ball: geholt und zurückgebracht.');
} finally {
  await close();
}
