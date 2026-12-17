// Local check of the shell game on the ground: the pet window with its VRM figure opens the game
// from the ring, sits down, sets the cups down and shuffles them with its hands. Screenshots of
// every stage go to `OTAKUSOUL_SHOTS` (default `target/pet-shells-shots`), a few frames per swap.
// Not part of `npm run e2e` (it only looks); run with `node e2e/local-pet-shells.mjs` after
// `npm run e2e:build`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launch } from './harness.mjs';

const out = path.resolve(process.env.OTAKUSOUL_SHOTS ?? 'target/pet-shells-shots');
mkdirSync(out, { recursive: true });

const { browser, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const shot = (name) => browser.saveScreenshot(path.join(out, `${name}.png`));

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
  await browser.pause(4000);

  await browser.waitUntil(
    () =>
      browser.execute(() => {
        if (!document.querySelector('[data-pet-solid][aria-label]')) {
          document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
          return false;
        }
        const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === 'Hütchenspiel');
        item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return !!item;
      }),
    { timeout: 20_000, interval: 500, timeoutMsg: 'Hütchenspiel fehlt im Ring' },
  );
  await browser.$('[data-pet-shells]').waitForDisplayed({ timeout: 10_000 });
  const floor = await browser.execute(() => document.querySelector('[data-pet-shells]')?.hasAttribute('data-pet-shells-floor'));
  console.log(`Am Boden: ${floor}`);
  for (const ms of [300, 800, 1600, 2600]) {
    await browser.pause(ms === 300 ? 300 : ms - [300, 800, 1600, 2600][[300, 800, 1600, 2600].indexOf(ms) - 1]);
    await shot(`1-hinsetzen-${ms}`);
  }
  // Waiting seated with the ball in hand: the body may sway, but must not float (`warten-*`).
  for (let i = 0; i < 6; i++) {
    await browser.pause(500);
    await shot(`1-warten-${i}`);
  }
  await browser.execute(() => document.querySelector('[data-pet-shells-start]')?.click());
  // The ball goes under its cup by hand.
  for (let i = 0; i < 14; i++) {
    await shot(`1-kugel-${String(i).padStart(2, '0')}`);
    await browser.pause(120);
  }
  // A few frames per swap until it is done.
  for (let i = 0; i < 40; i++) {
    const phase = await browser.execute(() => document.querySelector('[data-pet-shells]')?.getAttribute('data-pet-shells-phase'));
    if (phase !== 'shuffle') break;
    await shot(`2-mischen-${String(i).padStart(2, '0')}`);
    await browser.pause(90);
  }
  await browser.pause(400);
  await shot('3-raten');
  await browser.execute(() => document.querySelector('[data-pet-shells-cup="1"]')?.click());
  await browser.pause(400);
  await shot('4-spannung');
  await browser.pause(1800);
  await shot('5-aufgedeckt');
} finally {
  await close();
}
process.exit(0);
