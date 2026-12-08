// Search across content (C9): the command palette finds a chat message and a diary entry and
// jumps there.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { clickSend, launch, screenshotDir } from './harness.mjs';

const { browser, mock, home, close } = await launch();
const sql = (statement) => execFileSync('sqlite3', [path.join(home, 'data', 'otakusoul.db'), statement], { encoding: 'utf8' }).trim();
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const search = async (query) => {
  await browser.keys(['Control', 'k']);
  const input = await browser.$('input[aria-label="Befehle und Inhalte durchsuchen"]');
  await input.waitForDisplayed();
  await input.setValue(query);
};

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  const before = mock.stats.chat;
  await input.setValue('Wir pflanzen heute einen Zitronenbaum im Garten.');
  await clickSend(browser);
  await browser.waitUntil(() => mock.stats.chat > before, { timeout: 20_000, timeoutMsg: 'keine Anfrage am LLM' });
  await browser.waitUntil(() => sql("SELECT COUNT(*) FROM chat_messages WHERE content LIKE '%Zitronenbaum%';") === '1', {
    timeout: 20_000, timeoutMsg: 'Nachricht nicht gespeichert',
  });
  const [messageId, charId] = sql("SELECT m.id || '|' || s.character_id FROM chat_messages m JOIN chat_sessions s ON s.id = m.chat_id WHERE m.content LIKE '%Zitronenbaum%';").split('|');
  await invoke('add_diary_entry', { charId, title: 'Gartentag', entryText: 'Heute haben wir den Zitronenbaum gegossen.', mood: 'Happy' });

  // Both hits, the word marked; the search ignores case.
  await search('zitronenBAUM');
  const chatHit = await browser.$('[id^="command-hit-chat-"]');
  await chatHit.waitForDisplayed({ timeout: 10_000 });
  const diaryHit = await browser.$('[id^="command-hit-diary-"]');
  await diaryHit.waitForDisplayed();
  assert.match(await chatHit.$('mark').getText(), /zitronenbaum/i);
  await browser.saveScreenshot(path.join(screenshotDir, '90-suche-inhalte.png'));

  // The chat hit: the message is shown and flashes.
  await chatHit.click();
  const message = await browser.$(`[data-message-id="${messageId}"]`);
  await message.waitForDisplayed({ timeout: 10_000 });
  await browser.waitUntil(async () => (await message.getAttribute('class') ?? '').includes('message-flash'), {
    timeout: 5000, timeoutMsg: 'Nachricht nicht hervorgehoben',
  });

  // The diary hit: the memory drawer opens on the diary with the entry on top.
  await search('gegossen');
  const onlyDiary = await browser.$('[id^="command-hit-diary-"]');
  await onlyDiary.waitForDisplayed({ timeout: 10_000 });
  await onlyDiary.click();
  const found = await browser.$('[data-testid="diary-found"]');
  await found.waitForDisplayed({ timeout: 10_000 });
  assert.match(await found.getText(), /Zitronenbaum gegossen/);
  await browser.saveScreenshot(path.join(screenshotDir, '91-suche-tagebuch.png'));
  console.log('Globale Suche: Chat- und Tagebuch-Treffer springen an die Stelle');
} finally {
  await close();
}
