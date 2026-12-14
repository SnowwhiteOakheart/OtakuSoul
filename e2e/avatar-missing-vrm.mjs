// A character card names a 3D model the hub has but that is not here: the chat offers to load it,
// and once the file is there (saved under the hub's folder, not the card's) the figure shows it.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, home, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const activeId = (await invoke('load_settings')).active_character_id;
  const card = (await invoke('scan_characters')).find((c) => c.id === activeId);
  card.card.data.extensions = { ...card.card.data.extensions, custom_vrm: 'vrm/Finn Flinkfuß.vrm' };
  await invoke('save_character_card', { profile: card });
  await browser.refresh();
  const hint = browser.$('[data-missing-vrm="vrm-finn-flinkfuss"]');
  await hint.waitForDisplayed({ timeout: 30_000, timeoutMsg: 'Hinweis auf fehlendes 3D-Modell fehlt' });
  assert.match(await hint.getText(), /Finn/);
  await browser.pause(3000);
  await browser.saveScreenshot(path.join(screenshotDir, '121-vrm-fehlt.png'));
  // The download itself needs the network; another model under its name stands in for it.
  const avatars = path.join(home, 'data', 'avatars');
  mkdirSync(avatars, { recursive: true });
  copyFileSync(path.resolve('assets/vrm/Seed-san.vrm'), path.join(avatars, 'Finn Flinkfuß.vrm'));
  await browser.refresh();
  await browser.$('[data-avatar-panel] [data-motions] canvas').waitForExist({ timeout: 60_000 });
  await browser.pause(2000);
  assert.equal(await browser.$('[data-missing-vrm]').isExisting(), false, 'Hinweis bleibt trotz vorhandenem Modell');
  console.log('Fehlendes 3D-Modell: Hinweis erscheint und verschwindet mit der Datei.');
} finally {
  await close();
}
