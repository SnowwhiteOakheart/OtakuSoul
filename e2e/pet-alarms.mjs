// The pet's alarms (P5): set on the card from the ring with words of one's own, several due at
// once ring one after the other, a daily one moves on to tomorrow, and with the pet closed the main
// window takes over.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const stored = () => browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.desktopPetAlarms') ?? '[]'));
const bubble = () => browser.execute(() => document.querySelector('[data-pet-bubble]')?.textContent ?? '');
const spoken = () => mock.stats.ttsInputs ?? [];

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const { active_character_id: charId } = await invoke('load_settings');
  const config = await invoke('get_character_voice_config', { charId });
  await invoke('save_character_voice_config', {
    charId,
    config: { ...config, engine: 'openai', openai_endpoint: mock.url.replace('/chat/completions', '/audio/speech'), openai_model: 'figur' },
  });
  await browser.execute(() => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ hideInFullscreen: false, reactToDesktop: false, batterySaver: false })));
  await browser.refresh();
  await browser.waitUntil(async () => (await browser.$$('button[aria-label="Vorlesen"]').length) > 0, { timeout: 30_000, timeoutMsg: 'Stimme nicht geladen' });

  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  await browser.switchToWindow((await browser.getWindowHandles()).find((handle) => handle !== main));
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });

  const onRing = (label) =>
    browser.execute((text) => {
      const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label')?.startsWith(text));
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return !!item;
    }, label);
  const card = () => browser.$('[role="dialog"][aria-label="Timer & Wecker"]');
  // A real click anywhere closes the menu (someone working here): then it is opened again.
  const openCard = () =>
    browser.waitUntil(
      async () => {
        if (await card().isExisting()) return true;
        await browser.execute(() => {
          if (!document.querySelector('[data-pet-radial]')) {
            document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
          }
        });
        await browser.pause(400);
        if (!(await onRing('Timer & Wecker')) && !(await onRing('Wecker:'))) return false;
        await browser.pause(400);
        await onRing('Wecker stellen …');
        await browser.pause(400);
        return card().isExisting();
      },
      { timeout: 25_000, interval: 300, timeoutMsg: 'Wecker-Karte nicht erreichbar' },
    );
  const fill = (index, value) =>
    browser.execute(
      (i, text) => {
        const input = document.querySelectorAll('[role="dialog"] form input')[i];
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      },
      index,
      value,
    );
  const press = (text) =>
    browser.execute((label) => [...document.querySelectorAll('[role="dialog"] button')].find((el) => el.textContent.trim() === label)?.click(), text);
  const cardText = () => browser.execute(() => document.querySelector('[role="dialog"]')?.innerText ?? '');

  // On the card: nonsense is not taken, a daily time with words is.
  await openCard();
  await press('Täglich um …');
  await fill(0, '25:99');
  await browser.pause(200);
  assert.ok(await browser.execute(() => document.querySelector('[role="dialog"] form button[type="submit"]').disabled), 'Unsinn lässt sich stellen');
  await fill(0, '7:30');
  await fill(1, 'Zeit für [Kaffee]!');
  await browser.pause(200);
  assert.match(await cardText(), /Klingelt (heute|morgen) 07:30/, 'Vorschau fehlt');
  await press('Stellen');
  await press('In … Minuten');
  await fill(0, '45');
  await browser.pause(100);
  await press('Stellen');
  await browser.pause(300);
  const shown = await cardText();
  assert.ok(shown.includes('Täglich 07:30') && shown.includes('Zeit für Kaffee!'), `Liste: ${shown}`);
  await browser.saveScreenshot(path.join(screenshotDir, '150-pet-wecker.png'));
  const timer = (await stored()).find((alarm) => !alarm.clock);
  assert.ok(Math.abs(timer.at - Date.now() - 45 * 60_000) < 10_000, 'Dauer falsch');
  // Deleted one by one.
  await browser.execute((id) => document.querySelector(`[data-pet-alarm="${id}"] button`).click(), timer.id);
  assert.deepEqual((await stored()).map((alarm) => alarm.daily), [true]);

  // Two due at the same moment, beside the daily one, which is made due as well. They wait for the
  // open card, then ring one after the other.
  await browser.execute(() => {
    const now = Date.now();
    const [daily] = JSON.parse(localStorage.getItem('otakusoul.desktopPetAlarms'));
    localStorage.setItem(
      'otakusoul.desktopPetAlarms',
      JSON.stringify([
        { id: 'a', at: now - 2, clock: null, daily: false, text: 'Die Pizza ist fertig.' },
        { id: 'b', at: now - 1, clock: null, daily: false, text: 'Ruf bei Oma an.' },
        { ...daily, at: now },
      ]),
    );
  });
  await browser.pause(2500);
  assert.equal((await stored()).length, 3, 'Wecker klingelt hinter der offenen Karte');
  await browser.execute(() => document.querySelector('[role="dialog"] button[aria-label="Menü schließen"]').click());
  const before = spoken().length;
  for (const words of ['Die Pizza ist fertig.', 'Ruf bei Oma an.', 'Zeit für Kaffee!']) {
    await browser.waitUntil(async () => (await bubble()) === words, { timeout: 20_000, interval: 200, timeoutMsg: `„${words}“ fehlt als Blase` });
    await browser.waitUntil(() => spoken().includes(words), { timeout: 10_000, timeoutMsg: `„${words}“ nicht gesprochen: ${spoken()}` });
    if (words.startsWith('Die')) await browser.saveScreenshot(path.join(screenshotDir, '150-pet-wecker-klingelt.png'));
  }
  assert.equal(spoken().length - before, 3, `Zu viel gesprochen: ${spoken()}`);
  const left = await stored();
  assert.equal(left.length, 1, 'Einmalige Wecker noch da');
  const next = new Date(left[0].at);
  assert.ok(left[0].daily && left[0].at > Date.now() && next.getHours() === 7 && next.getMinutes() === 30, `Täglicher Wecker falsch: ${next}`);

  // The pet is closed: the main window takes the next one (as a notification, not checked here).
  await browser.switchToWindow(main);
  await invoke('toggle_desktop_pet', { enable: false, placement: null });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 1, { timeout: 10_000 });
  await browser.execute(() => {
    const list = JSON.parse(localStorage.getItem('otakusoul.desktopPetAlarms'));
    localStorage.setItem('otakusoul.desktopPetAlarms', JSON.stringify([{ id: 'zu', at: Date.now(), clock: null, daily: false, text: 'Testwecker' }, ...list]));
  });
  await browser.waitUntil(async () => !(await stored()).some((alarm) => alarm.id === 'zu'), { timeout: 20_000, timeoutMsg: 'Wecker bei geschlossenem Pet bleibt liegen' });
  assert.equal((await stored()).length, 1);
  console.log('Pet-Wecker: auf der Karte gestellt, drei zugleich fällige klingeln nacheinander mit eigenem Text, der tägliche bleibt.');
} finally {
  await close();
}
