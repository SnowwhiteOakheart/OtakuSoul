// Interface styles (roadmap B8): Glow brings the icon rail, Pop the tab bar in the header. The choice in the settings applies at once and is saved; navigation and shortcuts
// work in every style.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch({ ui_style: 'glow', color_mode: 'dark', start_tab: 'home' });
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));
const jsClick = (element) => browser.execute((el) => el.click(), element);
const style = () => browser.execute(() => document.documentElement.dataset.uiStyle);
const navVariant = () => browser.execute(() => document.querySelector('nav[aria-label="Hauptnavigation"]')?.dataset.navVariant ?? 'sidebar');
const activeTab = () => browser.execute(() => document.querySelector('nav[aria-label="Hauptnavigation"] [aria-current="page"]')?.textContent?.trim());
/** Clicks a navigation entry by its name, which icon-only entries keep as hidden text. */
const openTab = (name) =>
  browser.execute((label) => {
    const button = [...document.querySelectorAll('nav[aria-label="Hauptnavigation"] button')].find((b) => b.textContent?.trim() === label);
    if (!button) throw new Error(`Navigation ohne „${label}“`);
    button.click();
  }, name);

try {
  await browser.waitUntil(async () => (await style()) === 'glow', { timeout: 20_000, timeoutMsg: 'Glow wird nicht angewendet' });
  await browser.$('nav[data-nav-variant="rail"]').waitForExist({ timeout: 10_000 });
  assert.equal(await browser.execute(() => getComputedStyle(document.body).backgroundImage.includes('gradient')), true, 'Glow ohne Hintergrundlicht');
  await openTab('Charaktere');
  await browser.waitUntil(async () => (await activeTab()) === 'Charaktere', { timeout: 5000, timeoutMsg: 'Leiste wechselt die Ansicht nicht' });
  await openTab('Start');
  await browser.pause(400);
  await shot('ui-style-glow-start');

  // Ctrl+, opens the settings in every style; there the style changes to Pop at once.
  await browser.keys(['Control', ',']);
  await browser.$('#settings-tab-general').waitForExist({ timeout: 10_000 });
  await browser.execute((el) => el.click(), await browser.$('#settings-tab-general'));
  const pop = await browser.$('[data-ui-style-option="pop"]');
  await pop.waitForDisplayed({ timeout: 10_000 });
  await jsClick(pop);
  await browser.waitUntil(async () => (await navVariant()) === 'tabs', { timeout: 5000, timeoutMsg: 'Pop zeigt keine Reiterleiste' });
  assert.equal(await style(), 'pop');
  await browser.waitUntil(async () => (await invoke('load_settings')).ui_style === 'pop', { timeout: 5000, timeoutMsg: 'Stil wird nicht gespeichert' });
  await jsClick(await browser.$('button=Hell'));
  await openTab('Start');
  await browser.pause(400);
  await shot('ui-style-pop-start');
  await browser.keys(['Control', '2']);
  await browser.waitUntil(async () => (await activeTab()) === 'Chat', { timeout: 5000, timeoutMsg: 'Strg+2 öffnet den Chat nicht' });

  // Back to Glow; the retired Classic look is no longer offered.
  await openTab('Einstellungen');
  await browser.$('#settings-tab-general').waitForExist({ timeout: 10_000 });
  await browser.execute((el) => el.click(), await browser.$('#settings-tab-general'));
  const glow = await browser.$('[data-ui-style-option="glow"]');
  await glow.waitForDisplayed({ timeout: 10_000 });
  assert.equal(await browser.$('[data-ui-style-option="classic"]').isExisting(), false, 'Klassisch wird noch angeboten');
  await jsClick(glow);
  await browser.waitUntil(async () => (await navVariant()) === 'rail', { timeout: 5000, timeoutMsg: 'Glow zeigt die Symbolleiste nicht' });
  assert.equal(await style(), 'glow');

  console.log('Oberflächenstile: Glow-Leiste, Pop-Reiter, Rückweg zu Glow, Speichern und Tastenkürzel bestanden.');
} finally {
  await close();
}
