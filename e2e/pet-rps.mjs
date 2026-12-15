// Rock-paper-scissors with the desktop pet (B17): from the ring menu, a hand picked by the user is
// answered by the pet's hand beside its head, the score counts and the user's hands are kept.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });

  await browser.execute(() => {
    document.querySelector('canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
  });
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === 'Schere, Stein, Papier');
        item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return !!item;
      }),
    { timeout: 10_000, timeoutMsg: '„Schere, Stein, Papier“ fehlt im Ring' },
  );
  const panel = await browser.$('[data-pet-rps]');
  await panel.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spielfeld am Pet fehlt' });

  for (const hand of ['rock', 'paper', 'rock']) {
    await browser.execute((h) => document.querySelector(`[data-pet-rps-hand="${h}"]`).click(), hand);
    await browser.pause(400);
  }
  assert.doesNotMatch(await browser.$('[data-pet-rps-line]').getText(), /was nimmst du/, 'Pet antwortet nicht');
  const score = await browser.$('[data-pet-rps-score]').getText();
  const numbers = score.match(/\d+/g).map(Number);
  assert.equal(numbers.reduce((a, b) => a + b, 0), 3, `Spielstand: ${score}`);
  const kept = await browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.rpsHistory') ?? '{}'));
  assert.deepEqual(Object.values(kept)[0], ['rock', 'paper', 'rock']);
  await browser.saveScreenshot(path.join(screenshotDir, '132-pet-schere-stein-papier.png'));
  console.log('Pet: Schere, Stein, Papier aus dem Ring, Hand neben dem Kopf, Spielstand und Gewohnheiten gespeichert.');
} finally {
  await close();
}
