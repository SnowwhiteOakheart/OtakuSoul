// The desktop pet's fixed lines out loud (P1): the timer rings and speaks, a stroke is answered
// in the character's voice, the same line comes from disk the second time, and nothing is said
// over something being read aloud.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, home, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const line = (text) => invoke('plugin:event|emit', { event: 'pet:line', payload: { text, kind: 'touch' } });
const spoken = () => mock.stats.ttsInputs ?? [];

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const { active_character_id: charId } = await invoke('load_settings');
  const config = await invoke('get_character_voice_config', { charId });
  await invoke('save_character_voice_config', {
    charId,
    config: { ...config, engine: 'openai', openai_endpoint: mock.url.replace('/chat/completions', '/audio/speech'), openai_model: 'figur' },
  });
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.waitUntil(async () => (await browser.$$('button[aria-label="Vorlesen"]').length) > 0, { timeout: 15_000, timeoutMsg: 'Stimme nicht geladen' });

  const [main] = await browser.getWindowHandles();
  // A timer of an older version that runs out while the pet opens.
  await browser.execute(() => localStorage.setItem('otakusoul.desktopPetTimer', JSON.stringify({ phase: 'timer', endsAt: Date.now() + 3000, pomodoro: false })));
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.waitUntil(() => browser.execute(() => !!document.documentElement.dataset.petSound?.startsWith('chime')), {
    timeout: 60_000,
    interval: 100,
    timeoutMsg: 'Timer läutet nicht',
  });
  await browser.waitUntil(() => spoken().includes('Die Zeit ist um!'), { timeout: 10_000, timeoutMsg: 'Timer spricht nicht' });
  // The bubble outlasts the short clip: the user may not be looking.
  await browser.pause(4000);
  assert.ok((await browser.execute(() => document.body.innerText)).includes('Die Zeit ist um!'), 'Blase des Timers zu früh weg');
  await browser.saveScreenshot(path.join(screenshotDir, '140-pet-timer-spruch.png'));

  // Stroked from the ring menu.
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
  const before = spoken().length;
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        if (!document.querySelector('[data-pet-solid][aria-label]')) {
          document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
          return false;
        }
        const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === 'Kraulen');
        item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return !!item;
      }),
    { timeout: 20_000, interval: 500, timeoutMsg: '„Kraulen“ fehlt im Ring' },
  );
  await browser.waitUntil(() => spoken().length > before, { timeout: 10_000, timeoutMsg: 'Streicheln bleibt stumm' });
  assert.ok(!/[*[]/.test(spoken().at(-1)), `Handlung oder Tag vorgelesen: ${spoken().at(-1)}`);

  // The same line again: from disk.
  await browser.switchToWindow(main);
  await browser.pause(2000);
  await line('*gähn* Probe eins. [emotion: relaxed]');
  await browser.waitUntil(() => spoken().includes('Probe eins.'), { timeout: 10_000, timeoutMsg: 'Spruch nicht vorgelesen' });
  await browser.pause(2000);
  const once = spoken().length;
  await line('*gähn* Probe eins. [emotion: relaxed]');
  await browser.pause(2000);
  assert.equal(spoken().length, once, 'Zweites Mal neu erzeugt');
  const clips = readdirSync(path.join(home, 'data', 'cache', 'pet_lines'));
  assert.ok(clips.length >= 3 && clips.every((name) => /^[0-9a-f]{64}\.txt$/.test(name)), `Zwischenspeicher: ${clips}`);

  // While a message is read aloud a touch stays silent.
  mock.stats.ttsToneSeconds = 6;
  const reading = spoken().length;
  await browser.execute(() => document.querySelector('button[aria-label="Vorlesen"]').click());
  await browser.waitUntil(() => spoken().length > reading, { timeout: 10_000, timeoutMsg: 'Nachricht nicht vorgelesen' });
  await browser.pause(1500);
  const during = spoken().length;
  await line('Probe zwei. [emotion: angry]');
  await browser.pause(1500);
  assert.equal(spoken().length, during, `Spruch ins Vorlesen gesprochen: ${spoken().at(-1)}`);
  console.log('Pet-Sprüche: Timer läutet und spricht, Streicheln mit Stimme, zweites Mal aus dem Zwischenspeicher, still beim Vorlesen.');
} finally {
  await close();
}
