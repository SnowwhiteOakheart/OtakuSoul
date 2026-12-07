// "Show last prompt": after a message the chat menu shows what the model really got.
import assert from 'node:assert/strict';
import path from 'node:path';
import { clickSend, launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch({ expert_mode: true });
const jsClick = (element) => browser.execute((el) => el.click(), element);
const textOf = (element) => browser.execute((el) => el.textContent ?? '', element);

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  const before = mock.stats.chat;
  await input.setValue('Wie heißt das Café?');
  await clickSend(browser);
  await browser.waitUntil(() => mock.stats.chat > before, { timeout: 20_000 });
  await browser.$('button[aria-label="Nachricht senden"]').waitForExist({ timeout: 20_000 });

  // Context insight: the meter opens how the context split up.
  const meter = await browser.$('[data-context-meter]');
  await meter.waitForDisplayed({ timeout: 10_000 });
  await meter.click();
  const panel = await browser.$('#context-breakdown-panel');
  await panel.waitForDisplayed({ timeout: 5000 });
  for (const part of ['instructions', 'history']) {
    assert.ok(await panel.$(`[data-context-part="${part}"]`).isExisting(), `Teil ${part} fehlt im Kontext-Einblick`);
  }
  assert.ok((await textOf(panel)).includes('Gesprächsverlauf'), 'Legende fehlt');
  await browser.saveScreenshot(path.join(screenshotDir, '54-kontext-einblick.png'));
  await browser.keys('Escape');
  await panel.waitForExist({ reverse: true, timeout: 5000 });

  await jsClick(await browser.$('button[aria-label="Weitere Chat-Aktionen"]'));
  await jsClick(await browser.$('button*=Letzten Prompt anzeigen'));
  const dialog = await browser.$('[aria-labelledby="prompt-log-title"]');
  await dialog.waitForDisplayed({ timeout: 5000 });
  await browser.waitUntil(async () => (await textOf(dialog)).includes('Wie heißt das Café?'), { timeout: 5000, timeoutMsg: 'Nachricht fehlt im Prompt' });
  const text = await textOf(dialog);
  assert.ok(text.includes('# Role & Identity'), 'System-Prompt fehlt');
  assert.ok(!text.includes('sk-'), 'API-Schlüssel im Prompt-Log');
  assert.ok(await dialog.$('[data-context-breakdown]').isExisting(), 'Kontext-Aufteilung fehlt im Prompt-Log');
  await browser.saveScreenshot(path.join(screenshotDir, '53-letzter-prompt.png'));
  await browser.keys('Escape');
  await dialog.waitForExist({ reverse: true, timeout: 5000 });
  console.log('Prompt-Log: Kontext-Einblick, System-Prompt und Nachricht sichtbar, kein Schlüssel, Schließen per Escape bestanden.');
} finally {
  await close();
}
