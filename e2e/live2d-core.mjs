// Live2D Cubism Core (A9): not shipped. The first Live2D model asks for agreement to Live2D's
// license, then loads the core (here from the mock), checks its SHA-256 and runs it under the
// release CSP, which allows exactly that script by hash. A changed file is refused with a clear
// message and nothing is stored.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { launch, live2dCoreBytes, screenshotDir } from './harness.mjs';

const core = await live2dCoreBytes();
const { browser, mock, home, close } = await launch({}, { live2dCore: false });
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));
const stored = path.join(home, 'data', 'runtimes', 'live2d', 'live2dcubismcore.min.js');

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.$('button=Avatare').click();
  const card = await browser.$('[data-avatar-card="live2d"][data-avatar-name="Hiyori"]');
  await card.waitForDisplayed({ timeout: 10_000 });
  await card.click();
  const prompt = await browser.$('[data-avatar-detail="live2d"] [data-live2d-core="missing"]');
  await prompt.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Keine Zustimmungskarte für die Live2D-Laufzeit' });
  assert.equal(await browser.$('[data-avatar-detail="live2d"] canvas').isExisting(), false, 'Live2D lief ohne Core');
  await shot('117-live2d-core-zustimmung');

  // 1. Live2D serves another file: refused, nothing stored.
  mock.stats.hubFiles = { 'live2dcubismcore.min.js': Buffer.from('var Live2DCubismCore = {};') };
  await browser.$('[data-live2d-core-install]').click();
  const alert = await prompt.$('[role="alert"]');
  await alert.waitForDisplayed({ timeout: 15_000, timeoutMsg: 'Keine Meldung bei falscher Datei' });
  assert.match(await alert.getText(), /andere Version der Cubism Core/);
  assert.equal(existsSync(stored), false, 'Falsche Datei gespeichert');

  // 2. The pinned file: stored, run under the CSP, the model shows.
  mock.stats.hubFiles = { 'live2dcubismcore.min.js': core };
  await browser.$('[data-live2d-core-install]').click();
  await browser.$('[data-avatar-detail="live2d"] canvas').waitForExist({ timeout: 30_000, timeoutMsg: 'Keine Live2D-Vorschau nach dem Laden' });
  assert.ok(existsSync(stored), 'Core nicht gespeichert');
  assert.equal(await browser.execute(() => typeof window.Live2DCubismCore), 'object', 'Core läuft nicht');
  console.log('Live2D-Laufzeit: Zustimmung, Ablehnung fremder Datei, Laden mit SHA-256 und CSP-Hash bestanden.');
} finally {
  await close();
}
