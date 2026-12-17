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

  // Open the ring (again, until it is there) and pick a game.
  const fromRing = (label) =>
    browser.waitUntil(
      () =>
        browser.execute((wanted) => {
          if (!document.querySelector('[data-pet-solid][aria-label]')) {
            document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
            return false;
          }
          const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === wanted);
          item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          return !!item;
        }, label),
      { timeout: 20_000, interval: 500, timeoutMsg: `„${label}“ fehlt im Ring` },
    );
  await fromRing('Schere, Stein, Papier');
  const panel = await browser.$('[data-pet-rps]');
  await panel.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spielfeld am Pet fehlt' });

  const score = () => browser.execute(() => document.querySelector('[data-pet-rps-score]')?.textContent ?? '');
  const phase = () => browser.execute(() => document.querySelector('[data-pet-rps]')?.getAttribute('data-pet-rps-phase'));
  for (const hand of ['rock', 'paper', 'rock']) {
    const before = await score();
    // Count down from three (a draw starts again by itself), then the hand within the time.
    await browser.execute(() => {
      const start = document.querySelector('[data-pet-rps-start]');
      if (start && !start.disabled) start.click();
    });
    await browser.waitUntil(async () => (await phase()) === 'pick', { timeout: 8000, timeoutMsg: 'Countdown endet nicht' });
    await browser.execute((h) => document.querySelector(`[data-pet-rps-hand="${h}"]`).click(), hand);
    await browser.waitUntil(async () => (await score()) !== before, { timeout: 5000, timeoutMsg: 'Runde zählt nicht' });
    // A match ends after two won rounds: a new one starts with the next round (unless it quit).
    if ((await phase()) === 'over') {
      const verdict = await browser.execute(() => document.querySelector('[data-pet-rps]')?.getAttribute('data-pet-rps-verdict'));
      assert.notEqual(verdict, 'quit', 'gibt schon nach einem Match auf');
    }
  }
  assert.ok(['reveal', 'over'].includes(await phase()), 'Hände nicht aufgedeckt');
  const final = await score();
  const numbers = final.match(/\d+/g).map(Number);
  assert.equal(numbers.reduce((a, b) => a + b, 0), 3, `Spielstand: ${final}`);
  const kept = await browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.rpsHistory') ?? '{}'));
  assert.deepEqual(Object.values(kept)[0], ['rock', 'paper', 'rock']);
  await browser.saveScreenshot(path.join(screenshotDir, '132-pet-schere-stein-papier.png'));

  // The shell game: close, open it from the ring, shuffle, guess.
  await browser.execute(() => document.querySelector('[data-pet-rps] button[aria-label]')?.click());
  await panel.waitForExist({ reverse: true, timeout: 5000 });
  await fromRing('Hütchenspiel');
  const shells = await browser.$('[data-pet-shells]');
  await shells.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Hütchenspiel fehlt' });
  // A figure that sits on the ground sets the cups down first: the start waits for it.
  await browser.waitUntil(() => browser.execute(() => document.querySelector('[data-pet-shells-start]')?.disabled === false), {
    timeout: 10_000,
    timeoutMsg: 'Becher werden nicht hingestellt',
  });
  await browser.execute(() => document.querySelector('[data-pet-shells-start]').click());
  await browser.waitUntil(() => browser.execute(() => document.querySelector('[data-pet-shells]')?.getAttribute('data-pet-shells-phase') === 'guess'), {
    timeout: 15_000,
    timeoutMsg: 'Becher werden nicht gemischt',
  });
  await browser.execute(() => document.querySelector('[data-pet-shells-cup="1"]').click());
  await browser.$('[data-pet-shells-ball]').waitForExist({ timeout: 5000, timeoutMsg: 'Kugel wird nicht gezeigt' });
  assert.match(await browser.$('[data-pet-shells-score]').getText(), /1/);
  await browser.saveScreenshot(path.join(screenshotDir, '139-pet-huetchenspiel.png'));

  // Hide and seek: "eyes shut", it slips away (behind a window or to the screen side), a click
  // on the figure finds it and it is on top again.
  await browser.execute(() => document.querySelector('[data-pet-shells] button[aria-label]')?.click());
  await shells.waitForExist({ reverse: true, timeout: 5000 });
  const before = await browser.getWindowRect();
  await fromRing('Verstecken');
  const hiding = () => browser.execute(() => document.querySelector('[data-desktop-pet]')?.getAttribute('data-pet-hiding') ?? 'off');
  await browser.waitUntil(async () => (await hiding()) === 'hidden', { timeout: 15_000, timeoutMsg: 'Pet versteckt sich nicht' });
  const hidden = await browser.getWindowRect();
  assert.ok(hidden.x !== before.x || hidden.y !== before.y, `Pet blieb stehen: ${JSON.stringify([before, hidden])}`);
  await browser.execute(() => {
    document.querySelector('canvas')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 150, clientY: 250 }));
  });
  await browser.waitUntil(async () => (await hiding()) === 'off', { timeout: 5000, timeoutMsg: 'Klick findet das Pet nicht' });
  const found = await browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.gameRecord') ?? '{}'));
  assert.ok(Object.keys(found).some((key) => key.startsWith('hide')), `kein Versteck-Ergebnis: ${JSON.stringify(found)}`);
  console.log('Pet: Schere, Stein, Papier, Hütchenspiel und Verstecken aus dem Ring, Spielstand und Gewohnheiten gespeichert.');
} finally {
  await close();
}
