// Mini-games (B17) in the real app: "Spielen" in the composer menu opens Connect Four above the
// messages, the character answers a move with its own piece and a fixed line, the game stays out
// of the chat, and with "Kommentare mit KI" the character's line comes from the model.
import assert from 'node:assert/strict';
import path from 'node:path';
import { COMPOSER_MENU, launch, pickMenuItem, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const jsClick = (element) => browser.execute((el) => el.click(), element);
const count = (who) => browser.execute((w) => document.querySelectorAll(`[data-game-cell="${w}"]`).length, who);

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  const settings = await invoke('load_settings');
  const messagesNow = async () => {
    const [session] = await invoke('list_chat_sessions', { characterId: settings.active_character_id });
    return session ? (await invoke('get_chat_messages', { chatId: session.id })).length : 0;
  };
  // The chat lays down its greeting on start; count only once that is there.
  await browser.waitUntil(async () => (await messagesNow()) > 0, { timeout: 20_000, timeoutMsg: 'Chat ohne Begrüßung' });
  const before = await messagesNow();

  await pickMenuItem(browser, COMPOSER_MENU, 'game');
  const card = await browser.$('[data-game="connectFour"]');
  await card.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spielfeld erscheint nicht' });
  const remark = await browser.$('[data-game-remark]');
  await remark.waitForDisplayed({ timeout: 5000, timeoutMsg: 'keine Begrüßung der Figur' });

  // The user drops a piece, the character answers with its own.
  await jsClick(await browser.$('[data-game-column="3"]'));
  assert.equal(await count('you'), 1);
  await browser.waitUntil(async () => (await count('character')) === 1, { timeout: 10_000, timeoutMsg: 'Figur setzt keinen Stein' });
  for (const column of [3, 2]) {
    await jsClick(await browser.$(`[data-game-column="${column}"]`));
    await browser.waitUntil(async () => (await count('character')) === (await count('you')), { timeout: 10_000 });
  }
  assert.equal((mock.stats.gameRemarks ?? []).length, 0, 'ohne KI-Kommentare wurde das Modell gefragt');
  await card.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '128-vier-gewinnt.png'));

  // With AI comments the greeting of a new game comes from the model.
  mock.stats.gameRemark = 'Na warte, gleich hab ich dich!';
  await jsClick(await card.$('input[type="checkbox"]'));
  await jsClick(await card.$('button[aria-label="Spiel schließen"]'));
  await card.waitForExist({ reverse: true, timeout: 5000 });
  await pickMenuItem(browser, COMPOSER_MENU, 'game');
  await browser.$('[data-game="connectFour"]').waitForDisplayed({ timeout: 10_000 });
  await browser.waitUntil(async () => (await browser.$('[data-game-remark]').getText()).includes('Na warte, gleich hab ich dich!'), {
    timeout: 20_000,
    timeoutMsg: 'KI-Kommentar erscheint nicht',
  });
  const prompt = mock.stats.gameRemarks.at(-1);
  assert.ok(prompt.includes('playing Connect Four'), `Prompt ohne Spiel: ${prompt.slice(0, 300)}`);
  assert.ok(prompt.includes('Deutsch'), 'Antwortsprache fehlt im Prompt');

  // Nothing of the game went into the chat.
  const [session] = await invoke('list_chat_sessions', { characterId: settings.active_character_id });
  const stored = await invoke('get_chat_messages', { chatId: session.id });
  assert.equal(stored.length, before, `Spiel hat Nachrichten im Chat hinterlassen: ${JSON.stringify(stored.map((m) => [m.role, m.content.slice(0, 60)]))}`);
  console.log('Vier gewinnt: Spielfeld im Chat, Figur zieht und kommentiert (fest und per KI), Chat unberührt.');
} finally {
  await close();
}
