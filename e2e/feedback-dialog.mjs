// "Report a problem" (A7): reachable from the help and the command palette, shows what is sent
// (version, system, AI, log on request) before anything leaves the app.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch({});
const bodyText = () => browser.$('[data-feedback-body]').getText();

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  // From the command palette.
  await browser.keys(['Control', 'k']);
  const search = await browser.$('input[aria-label="Befehle und Inhalte durchsuchen"]');
  await search.waitForDisplayed();
  await search.setValue('problem melden');
  await browser.keys('Enter');
  await browser.$('[data-feedback-dialog]').waitForDisplayed({ timeout: 10_000 });
  await browser.waitUntil(async () => /Version: \d+\.\d+\.\d+/.test(await bodyText()), { timeout: 10_000, timeoutMsg: 'Version fehlt im Bericht' });
  const body = await bodyText();
  assert.match(body, /System: \S+/, 'System fehlt');
  assert.match(body, /KI \/ AI: (local|cloud)/, 'KI fehlt');
  assert.ok(body.includes('Protokoll / Log'), 'Protokoll ist voreingestellt');
  assert.ok(!/[A-Za-z]:\\Users\\(?!<user>)/.test(body), 'Benutzerordner nicht geschwärzt');
  await browser.saveScreenshot(path.join(screenshotDir, '120-problem-melden.png'));

  // Without the log.
  await browser.$('#feedback-include-logs').click();
  await browser.waitUntil(async () => !(await bodyText()).includes('Protokoll / Log'), { timeout: 5000, timeoutMsg: 'Protokoll bleibt angehängt' });
  await browser.keys('Escape');
  await browser.$('[data-feedback-dialog]').waitForDisplayed({ reverse: true, timeout: 5000 });

  // From the help.
  await browser.$('button[aria-label="Hilfe & Glossar"]').click();
  await browser.$('[data-open-feedback]').waitForDisplayed({ timeout: 10_000 });
  await browser.$('[data-open-feedback]').click();
  await browser.$('[data-feedback-dialog]').waitForDisplayed({ timeout: 10_000 });
  console.log('Problem melden: Palette, Hilfe, Bericht mit und ohne Protokoll bestanden.');
} finally {
  await close();
}
