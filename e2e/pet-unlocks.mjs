// What the bond brings the desktop pet: reaching a level names the new thing once and shows it, the
// menu offers it, the blossom is worn and comes off again, tea for two sits down with two cups,
// and the Desktop-Pet tab lists every level from the start. All of it stays with the bond.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const { active_character_id: charId } = await invoke('load_settings');
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  // One pat short of the second level; the first one was told long ago.
  await invoke('save_pet_bond', { charId, bond: JSON.stringify({ points: 119, day, days: 5, lastMealAt: Date.now(), lastPlayAt: Date.now(), announced: 1 }) });
  const bond = async () => JSON.parse(await invoke('get_pet_bond', { charId }));

  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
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
  const menu = async (...labels) => {
    await browser.execute(() => document.querySelector('canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 })));
    for (const label of labels) await onRing(label);
  };
  const worn = () => browser.execute(() => (document.querySelector('[data-accessories]')?.getAttribute('data-accessories') ?? '').split(' ').filter(Boolean));
  const seesText = (text, timeoutMsg, timeout = 15_000) => browser.waitUntil(() => browser.execute((wanted) => document.body.textContent.includes(wanted), text), { timeout, interval: 100, timeoutMsg });

  assert.deepEqual(await worn(), []);
  await browser.pause(3000);
  await menu('Schauen & Status', 'Status anzeigen');
  await browser.$('[data-pet-unlocked="bow"]').waitForExist({ timeout: 10_000, timeoutMsg: 'Status zeigt die Verbeugung nicht' });
  await seesText('Als Nächstes: Blüte im Haar', 'Status nennt die nächste Freischaltung nicht');

  // A pat reaches the level: named once, and the blossom is on.
  await browser.$('button=Kraulen').click();
  await browser.$('[data-pet-unlocked="bow blossom"]').waitForExist({ timeout: 10_000, timeoutMsg: 'Stufe 2 schaltet nichts frei' });
  await seesText('das ist neu: Blüte im Haar', 'Ankündigung fehlt', 40_000);
  await browser.waitUntil(async () => (await worn()).includes('pet-blossom'), { timeout: 15_000, timeoutMsg: 'Blüte wird nicht getragen' });
  await browser.pause(700);
  await browser.saveScreenshot(path.join(screenshotDir, '130-pet-freischaltung.png'));
  // Told once it could be read.
  await browser.waitUntil(async () => (await bond()).announced === 2, { timeout: 60_000, timeoutMsg: 'Ankündigung nicht vermerkt' });
  await browser.$('button[aria-label="Status ausblenden"]').click();

  // Off and on again by the menu; the bond remembers it.
  await browser.pause(1500);
  await menu('Nur für Dich');
  await browser.pause(500);
  await browser.saveScreenshot(path.join(screenshotDir, '130-pet-freischaltung-menue.png'));
  await onRing('Blüte im Haar');
  await browser.waitUntil(async () => (await worn()).length === 0, { timeout: 15_000, timeoutMsg: 'Blüte geht nicht ab' });
  assert.equal((await bond()).blossom, false);
  await browser.pause(1000);
  await menu('Nur für Dich', 'Verbeugung');
  await browser.waitUntil(async () => (await browser.$('[data-desktop-pet]').getAttribute('data-pet-mode')) === 'reacting', { timeout: 10_000, interval: 100, timeoutMsg: 'Keine Verbeugung' });

  // The main window lists every level, the reached ones as unlocked.
  await browser.switchToWindow(main);
  await browser.execute((el) => el.click(), await browser.$('button=Companion'));
  await browser.waitUntil(async () => {
    if (await browser.$('[data-pet-unlocks]').isExisting()) return true;
    await browser.execute(() => [...document.querySelectorAll('button')].find((b) => /Desktop-Pet/.test(b.textContent ?? ''))?.click());
    return false;
  }, { timeout: 20_000, interval: 500, timeoutMsg: 'Übersicht im Pet-Tab fehlt' });
  const rows = () => browser.execute(() => [...document.querySelectorAll('[data-pet-unlocks] [data-pet-unlock]')].map((row) => [row.dataset.petUnlock, row.dataset.has]));
  await browser.waitUntil(async () => (await rows()).filter(([, has]) => has === 'true').length === 2, { timeout: 10_000, timeoutMsg: 'Übersicht kennt die Bindung nicht' });
  assert.deepEqual((await rows()).map(([id]) => id), ['bow', 'blossom', 'tea', 'heart', 'ourDance']);
  await browser.$('[data-pet-unlocks]').scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '130-pet-freischaltungen-tab.png'));

  // Long friends (after an update): everything in one line, tea for two with a cup for the user.
  await invoke('toggle_desktop_pet', { enable: false });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 1, { timeout: 20_000 });
  await invoke('save_pet_bond', { charId, bond: JSON.stringify({ ...(await bond()), points: 1000, announced: 0 }) });
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  await browser.switchToWindow((await browser.getWindowHandles()).find((handle) => handle !== main));
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
  await browser.pause(3000);
  await menu('Nur für Dich', 'Tee zu zweit');
  await browser.$('[data-pet-cup="user"]').waitForExist({ timeout: 10_000, timeoutMsg: 'Keine Tasse für den Nutzer' });
  await browser.pause(2500);
  await browser.saveScreenshot(path.join(screenshotDir, '130-pet-tee.png'));
  console.log('OK pet-unlocks');
} finally {
  await close();
}
