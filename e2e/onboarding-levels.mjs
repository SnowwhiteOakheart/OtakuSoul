// First-run wizard with levels (roadmap B8): the welcome page chooses the style (Glow dark, Pop
// light), the level page three illustrated cards. Beginners get one way to the model, pros the whole
// connection on one page with expert mode on, normal users the familiar steps.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch({ onboarding_completed: false, ui_style: 'glow', color_mode: 'dark' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));
const jsClick = (element) => browser.execute((el) => el.click(), element);
const dialog = () => browser.$('[role="dialog"]');
const next = async () => jsClick(await dialog().$('button=Weiter'));
const back = async () => jsClick(await dialog().$('button=Zurück'));
const level = async (id) => jsClick(await dialog().$(`[data-experience-level="${id}"]`));
const LEVEL_TITLE = 'h2=Wie viel möchtest du selbst einstellen?';

try {
  await browser.setWindowSize(1280, 860);
  await browser.$('h2=Willkommen bei OtakuSoul').waitForDisplayed({ timeout: 30_000 });
  await browser.pause(500);
  await shot('onboarding-welcome-glow');

  // Pop brings the light mode with it.
  await jsClick(await dialog().$('[data-ui-style-option="pop"]'));
  await browser.waitUntil(() => browser.execute(() => document.documentElement.dataset.uiStyle === 'pop'), { timeout: 5000, timeoutMsg: 'Pop wird nicht angewendet' });
  assert.equal((await invoke('load_settings')).color_mode, 'light');
  await browser.pause(400);
  await shot('onboarding-welcome-pop');
  await next();
  await browser.$(LEVEL_TITLE).waitForDisplayed();
  await browser.waitUntil(() => browser.execute(() => [...document.querySelectorAll('[role="dialog"] img')].every((img) => img.complete)), { timeout: 10_000 });
  await shot('onboarding-level-pop');

  // Pro: provider, endpoint, context and tools on one page, then straight to the end.
  await level('pro');
  await browser.waitUntil(async () => (await invoke('load_settings')).expert_mode === true, { timeout: 5000, timeoutMsg: 'Profi schaltet den Expertenmodus nicht ein' });
  await next();
  await browser.$('[data-pro-tools]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Profi-Seite ohne Werkzeuge' });
  await jsClick(await dialog().$('button*=Cloud'));
  await browser.$('#onboarding-endpoint').waitForDisplayed();
  await browser.pause(300);
  await shot('onboarding-pro-pop');
  await back();

  // Back in Glow: the level page in the dark style.
  await back();
  await jsClick(await dialog().$('[data-ui-style-option="glow"]'));
  await browser.waitUntil(async () => (await invoke('load_settings')).color_mode === 'dark', { timeout: 5000, timeoutMsg: 'Glow schaltet nicht auf dunkel' });
  await next();
  await browser.$(LEVEL_TITLE).waitForDisplayed();

  // Beginner: one way only, no providers or keys; "choose myself" leads to the normal step.
  await level('beginner');
  await browser.waitUntil(async () => {
    const saved = await invoke('load_settings');
    return saved.experience_level === 'beginner' && saved.expert_mode === false;
  }, { timeout: 5000, timeoutMsg: 'Einsteiger wird nicht gespeichert' });
  await browser.pause(400);
  await shot('onboarding-level-glow');
  await next();
  await browser.$('[data-beginner-model]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Kein Einsteiger-Modellschritt' });
  assert.equal(await dialog().$('#onboarding-api-key').isExisting(), false, 'Einsteiger sieht ein Schlüsselfeld');
  // No technical terms on the beginner's way, also once the recommended model has loaded.
  await browser.pause(1500);
  const text = await dialog().getText();
  for (const word of ['llama', 'PATH', 'GGUF', 'Tokens', 'Builds']) assert.ok(!text.includes(word), `Einsteiger sieht Fachbegriff „${word}“`);
  await browser.pause(400);
  await shot('onboarding-beginner-glow');
  await jsClick(await dialog().$('[data-beginner-choose-myself]'));
  await browser.$('h2=Womit soll gechattet werden?').waitForDisplayed({ timeout: 5000, timeoutMsg: '„Lieber selbst wählen“ führt nicht zum Modellschritt' });
  assert.equal((await invoke('load_settings')).experience_level, 'normal');

  console.log('Ersteinrichtung mit Stufen: Stilwahl, Stufenkarten, Einsteiger-, Normal- und Profi-Weg bestanden.');
} catch (error) {
  await shot('onboarding-levels-failure').catch(() => {});
  console.error(await browser.execute(() => document.querySelector('[role="dialog"]')?.innerText?.slice(0, 600)).catch(() => ''));
  throw error;
} finally {
  await close();
}
