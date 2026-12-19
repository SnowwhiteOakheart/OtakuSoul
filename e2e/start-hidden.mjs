// Started at login (`--hidden`): the main window stays in the tray, the page still runs and knows
// that it is not on the screen; the tray brings the window back.
import assert from 'node:assert/strict';
import { launch } from './harness.mjs';

const { browser, close } = await launch(
  {},
  {
    args: ['--hidden'],
    // The last exit left the window open: restoring that must not bring it up.
    homeFiles: {
      'config/window-state.json': JSON.stringify({
        main: { width: 1200, height: 800, x: 60, y: 60, prev_x: 60, prev_y: 60, maximized: false, visible: true, decorated: true, fullscreen: false },
      }),
    },
  },
);
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const visible = () => invoke('plugin:window|is_visible', { label: 'main' });
const shown = () => invoke('main_window_shown');

try {
  // The interface builds up without ever having been on the screen.
  await browser.$('textarea[aria-label="Nachricht"]').waitForExist({ timeout: 30_000 });
  assert.equal(await visible(), false, 'Hauptfenster ist trotz --hidden sichtbar');
  assert.equal(await shown(), false, 'Oberfläche hält sich für sichtbar');
  // Timers go on (proactive messages, the pet).
  await browser.execute(() => {
    window.e2eTicks = 0;
    setInterval(() => {
      window.e2eTicks += 1;
    }, 100);
  });
  await browser.pause(2000);
  const ticks = await browser.execute(() => window.e2eTicks);
  assert.ok(ticks > 10, `Seite läuft im Tray nicht weiter (${ticks} Takte)`);
  // The pet opens although the main window was never shown.
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length > 1, { timeout: 20_000, timeoutMsg: 'Pet-Fenster fehlt' });
  assert.equal(await visible(), false, 'Pet holt das Hauptfenster hervor');

  await invoke('show_main_window');
  await browser.waitUntil(visible, { timeout: 10_000, timeoutMsg: 'Hauptfenster kommt nicht zurück' });
  assert.equal(await shown(), true);
  console.log('Start im Tray: Fenster bleibt verborgen, Seite und Pet laufen, Zurückholen klappt.');
} finally {
  await close();
}
