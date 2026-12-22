// The 3D figure stops drawing while the main window is in the tray and goes on when it is back.
// Hiding a window does not make its webview `document.hidden`, so the backend has to report it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch } from './harness.mjs';

const { browser, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const frameCount = () => browser.execute(() => window.e2eFrames);
/** Display frames the page asks for within a second. */
const framesPerSecond = async () => {
  const before = await frameCount();
  await browser.pause(1000);
  return (await frameCount()) - before;
};

try {
  const input = () => browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await input();
  const model = await invoke('import_vrm_model', { sourcePath: path.resolve('assets/vrm/Seed-san.vrm') });
  const settings = await invoke('load_settings');
  const characters = await invoke('scan_characters');
  const profile = characters.find((c) => c.id === settings.active_character_id) ?? characters[0];
  profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
  await invoke('save_character_card', { profile });
  await browser.refresh();
  await input();
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: '3D-Figur lädt nicht' });
  await browser.execute(() => {
    window.e2eFrames = 0;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      window.e2eFrames += 1;
      return request(callback);
    };
  });
  await browser.waitUntil(async () => (await framesPerSecond()) > 10, { timeout: 15_000, timeoutMsg: 'Figur zeichnet im Fenster nicht' });

  await invoke('hide_main_window');
  await browser.waitUntil(async () => (await framesPerSecond()) === 0, { timeout: 15_000, timeoutMsg: 'Figur zeichnet im Tray weiter' });

  await invoke('show_main_window');
  await browser.waitUntil(async () => (await framesPerSecond()) > 10, { timeout: 15_000, timeoutMsg: 'Figur steht nach dem Zurückholen still' });
  assert.ok(await browser.$('[data-motions]').isExisting());

  // Longer in the tray (TRAY_RELEASE_MS, 30 s) the figure gives its memory back; it returns with the window.
  await invoke('hide_main_window');
  await browser.waitUntil(async () => !(await browser.$('[data-motions]').isExisting()), { timeout: 60_000, interval: 1000, timeoutMsg: 'Figur bleibt im Tray geladen' });
  await invoke('show_main_window');
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Figur kommt nach dem Tray nicht zurück' });
  await browser.waitUntil(async () => (await framesPerSecond()) > 10, { timeout: 15_000, timeoutMsg: 'Neu geladene Figur steht still' });
  console.log('Tray: 3D-Figur pausiert, gibt nach einer Weile ihren Speicher frei und kommt mit dem Fenster zurück.');
} finally {
  await close();
}
