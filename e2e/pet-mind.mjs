// The pet's inner life without a model: its needs show in the status card, petting eases them and
// is remembered with the bond, the talk with the pet knows its day, and switching it off forgets.
import assert from 'node:assert/strict';
import path from 'node:path';
import { clickSend, launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  // A chat to talk in.
  await input.setValue('Hallo!');
  await clickSend(browser);
  await browser.waitUntil(() => (mock.stats.chat ?? 0) > 0, { timeout: 20_000 });
  await browser.$('button[aria-label="Nachricht senden"]').waitForExist({ timeout: 20_000 });

  const { active_character_id: charId } = await invoke('load_settings');
  const now = Date.now();
  const day = new Date();
  const today = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const habits = { spots: Array(10).fill(0), arrivals: [510, 515, 500, 520], done: {} };
  const mind = {
    drives: { rest: 0.9, curiosity: 0.2, closeness: 0.8, play: 0.3 },
    at: now,
    moments: [{ kind: 'fell', at: now - 60_000, times: 1, spot: 8 }],
  };
  await invoke('save_pet_bond', { charId, bond: JSON.stringify({ points: 60, day: today, days: 3, dayPoints: 0, lastMealAt: now, lastPlayAt: now, meals: {}, recent: [], habits, mind }) });

  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });

  // Ring menu: "Schauen & Status" → "Status anzeigen".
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
  await browser.execute(() => {
    document.querySelector('canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
  });
  await onRing('Schauen & Status');
  await onRing('Status anzeigen');

  const level = (name) => browser.execute((label) => Number(document.querySelector(`[role="meter"][aria-label="${label}"]`)?.getAttribute('aria-valuenow') ?? -1), name);
  await browser.waitUntil(async () => (await level('Müdigkeit')) >= 0, { timeout: 40_000, timeoutMsg: 'Statuskarte zeigt keine Bedürfnisse' });
  assert.ok((await level('Müdigkeit')) > 60, `Müdigkeit ${await level('Müdigkeit')}`);
  const longing = await level('Nähe');
  // By itself it may have come over to the pointer meanwhile, which eases it by 15.
  assert.ok(longing > 60, `Nähe ${longing}`);
  assert.match(await browser.$('[data-pet-moment]').getText(), /hingefallen/);
  assert.match(await browser.$('[data-pet-habits]').getText(), /gegen \d\d:\d\d/);
  await browser.saveScreenshot(path.join(screenshotDir, '122-pet-innenleben.png'));

  // Petted: less longing, and it remembers.
  await browser.$('button=Kraulen').click();
  await browser.waitUntil(async () => (await level('Nähe')) < longing - 25, { timeout: 10_000, timeoutMsg: 'Streicheln stillt die Nähe nicht' });
  assert.equal(await browser.$('[data-pet-moment]').getAttribute('data-pet-moment'), 'petted');
  const kept = JSON.parse(await invoke('get_pet_bond', { charId })).mind.moments.map((m) => m.kind);
  assert.deepEqual(kept, ['fell', 'petted']);

  // The talk knows its day; a typed message does not.
  const asked = () => JSON.stringify(mock.stats.lastChatRequest.messages);
  assert.doesNotMatch(asked(), /small figure on/);
  await browser.switchToWindow(main);
  const before = mock.stats.chatRequests?.length ?? 0;
  await invoke('plugin:event|emit', { event: 'pet:send', payload: { text: 'Wie war dein Tag?' } });
  await browser.waitUntil(() => (mock.stats.chatRequests?.length ?? 0) > before, { timeout: 30_000 });
  assert.match(asked(), /small figure on/);
  assert.match(asked(), /fell down, was petted/);

  // Switched off: forgotten.
  await browser.execute(() => {
    const prefs = JSON.parse(localStorage.getItem('otakusoul.desktopPetPrefs') ?? '{}');
    // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
    return window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to', { target: { kind: 'AnyLabel', label: 'desktop_pet' }, event: 'pet:prefs', payload: { ...prefs, innerLife: false } });
  });
  await browser.waitUntil(async () => JSON.parse(await invoke('get_pet_bond', { charId })).mind.moments.length === 0, {
    timeout: 40_000,
    timeoutMsg: 'Ausgeschaltet vergisst es nichts',
  });
  assert.ok(JSON.parse(await invoke('get_pet_bond', { charId })).points >= 60, 'Bindung ging mit verloren');
  console.log('Pet-Innenleben: Bedürfnisse, Erlebtes, Gespräch und Vergessen.');
} finally {
  await close();
}
