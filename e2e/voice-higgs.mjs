// Higgs Audio v3: the model is locked until non-commercial models are allowed; before the download the
// app shows its licence, and only the user's yes starts it. Nothing is downloaded here.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const jsClick = (element) => browser.execute((el) => el.click(), element);
const higgs = async () => (await invoke('list_tts_models')).find((m) => m.id === 'higgs-audio-v3');

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.setWindowSize(1400, 1000);
  assert.equal((await higgs()).allowed, false, 'Higgs ist ohne Freigabe nicht gesperrt');
  const settings = await invoke('get_tts_local_settings');
  await invoke('save_tts_local_settings', { settings: { ...settings, allow_noncommercial: true } });
  assert.equal((await higgs()).runtime, 'audiocpp');

  await jsClick(await browser.$('button=Einstellungen'));
  await browser.$('#settings-tab-voice').click();
  await browser.$('[aria-describedby="voice-engine-hint"]').selectByAttribute('value', 'local');
  const entry = await browser.$('[data-tts-model="higgs-audio-v3"]');
  await entry.waitForExist({ timeout: 10_000 });
  await entry.scrollIntoView({ block: 'center' });
  await jsClick(await entry.$('button*=Herunterladen'));
  const dialog = await browser.$('[role="alertdialog"], [role="dialog"]');
  await dialog.waitForDisplayed({ timeout: 5000 });
  const text = await dialog.getText();
  assert.match(text, /Passt die Lizenz von Higgs Audio v3/);
  assert.match(text, /https:\/\/huggingface\.co\//);
  await browser.saveScreenshot(path.join(screenshotDir, '140-higgs-lizenz.png'));
  await jsClick(await dialog.$('button=Abbrechen'));
  await dialog.waitForExist({ reverse: true, timeout: 5000 });
  assert.equal((await higgs()).installed, false);
  assert.equal((await entry.getText()).includes('%'), false, 'Download lief trotz Abbruch los');
  console.log('Higgs Audio: gesperrt bis zur Freigabe, Lizenzfrage vor dem Download, Abbruch lädt nichts.');
} finally {
  await close();
}
