// The pet's figure drawn by Godot (roadmap G2, only where `tools/fetch_godot.mjs` was run): the
// real pet window opens with the switch on, Godot draws the figure where the webview would, the
// pointer still finds her, hidden parts go, and without Godot the pet draws herself again.
// Not part of `npm run e2e` (needs the Godot download); `OTAKUSOUL_FIGURE_SHOTS=<folder>` keeps pictures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const shots = path.resolve(process.env.OTAKUSOUL_FIGURE_SHOTS ?? screenshotDir);
mkdirSync(shots, { recursive: true });
const models = (process.env.OTAKUSOUL_AVATAR ?? 'Shiori Amane.vrm,Seed-san.vrm').split(',');

const { browser, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const prefs = (change) =>
  browser.execute((next) => {
    const key = 'otakusoul.desktopPetPrefs';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), ...next }));
  }, change);
/** Ends the Godot that the app under test started (its parent is the test build), no other. */
const STOP_GODOT = `Get-CimInstance Win32_Process -Filter "Name LIKE 'Godot%'" |
  Where-Object { (Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue).Path -like '*\\target\\e2e\\*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`;
const handles = () => browser.getWindowHandles();
const renderer = () => browser.execute(() => document.querySelector('[data-pet-renderer]')?.getAttribute('data-pet-renderer'));
/** A picture of the whole figure window, and of what the webview shows over it. */
const shoot = async (name) => {
  const file = path.join(shots, `${name}.png`);
  rmSync(file, { force: true });
  await browser.execute(
    (target) =>
      new Promise((resolve) => {
        // oxlint-disable-next-line no-underscore-dangle -- as above
        const { invoke: call } = window.__TAURI_INTERNALS__;
        call('change_pet_figure', { message: { type: 'shot', path: target } }).then(resolve, resolve);
      }),
    file,
  );
  await browser.saveScreenshot(path.join(shots, `${name}-webview.png`));
  await browser.pause(1500);
  assert.ok(existsSync(file), `${name}: Godot hat kein Bild geliefert`);
  return file;
};
const petHandle = async (main) => {
  let pet = null;
  await browser.waitUntil(async () => {
    for (const handle of await handles()) {
      if (handle === main) continue;
      await browser.switchToWindow(handle);
      if ((await browser.getUrl()).includes('pet=true')) pet = handle;
    }
    return pet !== null;
  }, { timeout: 30_000, interval: 500, timeoutMsg: 'Pet-Oberfläche lädt nicht' });
  return pet;
};

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const main = (await handles())[0];
  assert.equal(await invoke('pet_figure_available'), true, 'Godot fehlt: node tools/fetch_godot.mjs');
  await prefs({ godotFigure: true, idleActions: false, physics: false, pose: 'stand' });
  for (const file of models) {
    const name = path.basename(file).replace(/\.[^.]+$/, '');
    const source = path.resolve('assets/vrm', file);
    const model = await invoke('import_vrm_model', { sourcePath: source });
    const settings = await invoke('load_settings');
    const characters = await invoke('scan_characters');
    const profile = characters.find((c) => c.id === settings.active_character_id) ?? characters[0];
    profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
    await invoke('save_character_card', { profile });
    // The cartoon look of plain glTF figures, as chosen in the chat.
    if (process.env.OTAKUSOUL_TOON) await browser.execute((key) => localStorage.setItem(key, 'true'), `avatarToon:${model.path}`);
    await browser.refresh();
    await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

    const geometry = { x: 700, y: 300, width: 300, height: 440 };
    await invoke('toggle_desktop_pet', { enable: true, placement: geometry });
    await petHandle(main);
    await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
    await browser.pause(8000);
    const lost = await browser.execute(() => document.querySelector('[data-pet-renderer-lost]')?.getAttribute('data-pet-renderer-lost'));
    assert.equal(await renderer(), 'godot', `${name}: Godot zeichnet nicht (${lost})`);
    assert.equal(await browser.execute(() => document.querySelectorAll('[data-pet-renderer] canvas').length), 0, 'Das Pet-Fenster zeichnet mit');
    await shoot(`godot-${name}-stand`);

    // The same picture from the webview, to compare.
    if (process.env.OTAKUSOUL_FIGURE_SHOTS) {
      await browser.switchToWindow(main);
      await invoke('toggle_desktop_pet', { enable: false });
      await browser.waitUntil(async () => (await handles()).length === 1, { timeout: 20_000 });
      await prefs({ godotFigure: false });
      await invoke('toggle_desktop_pet', { enable: true, placement: geometry });
      await petHandle(main);
      await browser.$('[data-pet-renderer="webview"] canvas').waitForExist({ timeout: 60_000 });
      await browser.pause(5000);
      await browser.saveScreenshot(path.join(shots, `webview-${name}-stand.png`));
      await browser.switchToWindow(main);
      await prefs({ godotFigure: true });
    } else if (file === models.at(-1)) {
      // Godot gone: the pet draws herself.
      execFileSync('powershell', ['-NoProfile', '-Command', STOP_GODOT]);
      await browser.$('[data-pet-renderer="webview"] canvas').waitForExist({ timeout: 60_000, timeoutMsg: 'Kein Rückfall auf die bisherige Darstellung' });
      await browser.switchToWindow(main);
    } else {
      await browser.switchToWindow(main);
    }
    await invoke('toggle_desktop_pet', { enable: false });
    await browser.waitUntil(async () => (await handles()).length === 1, { timeout: 20_000 });
  }
  console.log('Godot-Figur: alles in Ordnung');
} finally {
  await close();
}
