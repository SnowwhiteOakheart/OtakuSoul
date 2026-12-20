// The desktop pet dances on request (P4): chosen from the ring or any, switched while it dances,
// stopped again; and to music by itself, where "stop" sits that music out.
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';
import { makeWaveVrma } from './tools/make-vrma.mjs';

const { browser, home, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const toPet = (event, payload) => invoke('plugin:event|emit_to', { target: { kind: 'AnyLabel', label: 'desktop_pet' }, event, payload });

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const files = ['Dance_Wave.vrma', 'Dance_Slow.vrma'];
  files.forEach((name, i) => writeFileSync(path.join(home, name), makeWaveVrma(2 + i * 2)));
  for (const name of files) assert.equal((await invoke('import_avatar_motion', { sourcePath: path.join(home, name) })).role, 'dance');
  // The real one from the hub, for the eye.
  const real = path.resolve('../otakusoul-data/avatars/motions/quaternius-ual/ual_dance.vrma');
  if (existsSync(real)) await invoke('import_avatar_motion', { sourcePath: real });
  // A fullscreen program on this computer must not send the pet away, its music not set it dancing.
  await browser.execute(() => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ hideInFullscreen: false, reactToDesktop: false, batterySaver: false })));
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  await browser.switchToWindow((await browser.getWindowHandles()).find((handle) => handle !== main));
  await browser.waitUntil(() => browser.execute(() => Number(document.querySelector('[data-motions]')?.getAttribute('data-motions')) >= 2), {
    timeout: 60_000,
    timeoutMsg: 'Pet lädt die Tänze nicht',
  });

  const loop = () => browser.execute(() => document.documentElement.dataset.petLoop ?? '');
  const onRing = (label) =>
    browser.execute((text) => {
      const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === text);
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return !!item;
    }, label);
  // A real click anywhere closes the ring (someone working here): then it is opened again.
  const choose = async (label, shot) => {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await browser.waitUntil(
        async () => {
          if (await onRing('Tanzen')) return true;
          await browser.execute(() => {
            if (!document.querySelector('[data-pet-radial]')) {
              document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
            }
          });
          return false;
        },
        { timeout: 20_000, interval: 500, timeoutMsg: '„Tanzen“ fehlt im Ring' },
      );
      await browser.pause(500);
      if (shot) await browser.saveScreenshot(path.join(screenshotDir, shot));
      if (await onRing(label)) {
        await browser.waitUntil(() => browser.execute(() => !document.querySelector('[data-pet-radial]')), { timeout: 5000, timeoutMsg: 'Ring bleibt offen' });
        return;
      }
      const labels = await browser.execute(() => [...document.querySelectorAll('[data-pet-radial] [aria-label]')].map((el) => el.getAttribute('aria-label')));
      assert.equal(labels.length, 0, `„${label}“ fehlt im offenen Ring: ${labels.join(', ')}`);
      console.log(`Ring von außen geschlossen (Versuch ${attempt})`);
    }
    assert.fail('Ring bleibt nicht offen');
  };
  const dances = (wanted, why) => browser.waitUntil(async () => wanted(await loop()), { timeout: 10_000, interval: 200, timeoutMsg: why });

  await choose('Dance Wave');
  await dances((name) => name === 'Dance_Wave.vrma', 'Gewählter Tanz beginnt nicht');
  await choose('Dance Slow', '147-pet-tanz-ring.png');
  await dances((name) => name === 'Dance_Slow.vrma', 'Anderer Tanz folgt nicht');
  await choose('Zufällig, mit Wechsel');
  await dances((name) => name !== '' && name !== 'Dance_Slow.vrma', 'Zufall wechselt den Tanz nicht');
  await choose('Aufhören zu tanzen');
  await dances((name) => !/dance/i.test(name), 'Tanz endet nicht');
  if (existsSync(real)) {
    await choose('Dance');
    await dances((name) => name === 'ual_dance.vrma', 'Tanz aus dem Hub beginnt nicht');
    await browser.pause(1200);
    await browser.saveScreenshot(path.join(screenshotDir, '148-pet-tanz.png'));
    await choose('Aufhören zu tanzen');
    await dances((name) => !/dance/i.test(name), 'Tanz endet nicht');
  }

  // To music by itself; told to stop, it sits this music out.
  await toPet('pet:prefs', { reactToDesktop: true });
  await browser.pause(300);
  const music = setInterval(() => void toPet('pet:music', true).catch(() => {}), 500);
  try {
    await dances((name) => /dance/i.test(name), 'Tanzt nicht zur Musik');
    // Another dance follows by itself while the music goes on.
    const first = await loop();
    await browser.waitUntil(async () => /dance/i.test(await loop()) && (await loop()) !== first, { timeout: 40_000, interval: 300, timeoutMsg: 'Tanz wechselt während der Musik nicht' });
    await choose('Aufhören zu tanzen');
    await dances((name) => !/dance/i.test(name), 'Hört bei Musik nicht auf');
    await browser.pause(2500);
    assert.ok(!/dance/i.test(await loop()), 'Tanzt trotz „Aufhören“ zur selben Musik weiter');
  } finally {
    clearInterval(music);
  }
  console.log('Pet-Tanzen: gewählt, gewechselt, zufällig, beendet; zur Musik von selbst und auf Wunsch nicht.');
} finally {
  await close();
}
