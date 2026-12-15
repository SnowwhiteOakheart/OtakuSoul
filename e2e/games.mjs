// Mini-games (B17) in the real app: "Spielen" in the composer menu opens the picker above the
// messages. Connect Four: the character answers a move with its own piece and a fixed line, and
// with "Kommentare mit KI" its line comes from the model. Battleship: a shot is answered by the
// character's shot. Mäxchen: roll, call, the character reacts. None of it goes into the chat.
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

  const openGame = async (id) => {
    await pickMenuItem(browser, COMPOSER_MENU, 'game');
    const pick = await browser.$(`[data-game-pick="${id}"]`);
    await pick.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spielauswahl erscheint nicht' });
    await jsClick(pick);
  };
  await pickMenuItem(browser, COMPOSER_MENU, 'game');
  await browser.$('[data-game-picker]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spielauswahl erscheint nicht' });
  await browser.saveScreenshot(path.join(screenshotDir, '128-spielauswahl.png'));
  await jsClick(await browser.$('[data-game-pick="connectFour"]'));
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
  await browser.saveScreenshot(path.join(screenshotDir, '129-vier-gewinnt.png'));

  // With AI comments the greeting of a new game comes from the model.
  mock.stats.gameRemark = 'Na warte, gleich hab ich dich!';
  await jsClick(await card.$('input[type="checkbox"]'));
  await jsClick(await card.$('button[aria-label="Spiel schließen"]'));
  await card.waitForExist({ reverse: true, timeout: 5000 });
  await openGame('connectFour');
  await browser.$('[data-game="connectFour"]').waitForDisplayed({ timeout: 10_000 });
  await browser.waitUntil(async () => (await browser.$('[data-game-remark]').getText()).includes('Na warte, gleich hab ich dich!'), {
    timeout: 20_000,
    timeoutMsg: 'KI-Kommentar erscheint nicht',
  });
  const prompt = mock.stats.gameRemarks.at(-1);
  assert.ok(prompt.includes('playing Connect Four'), `Prompt ohne Spiel: ${prompt.slice(0, 300)}`);
  assert.ok(prompt.includes('Deutsch'), 'Antwortsprache fehlt im Prompt');

  // Battleship: AI comments off again (fixed lines), a shot is answered by the character's shot.
  const remarksBefore = mock.stats.gameRemarks.length;
  await jsClick(await browser.$('[data-game="connectFour"] input[type="checkbox"]'));
  await jsClick(await browser.$('button[aria-label="Spiel schließen"]'));
  await openGame('battleship');
  const sea = await browser.$('[data-game="battleship"]');
  await sea.waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Schiffe versenken erscheint nicht' });
  await jsClick(await browser.$('[data-game-reshuffle]'));
  const shotsAtMe = () => browser.execute(() => document.querySelectorAll('[data-own-cell="hit"], [data-own-cell="miss"]').length);
  for (const cell of [27, 36, 9]) {
    const before = await shotsAtMe();
    await jsClick(await browser.$(`[data-cell="${cell}"]`));
    await browser.waitUntil(async () => (await shotsAtMe()) === before + 1, { timeout: 10_000, timeoutMsg: 'Figur schießt nicht zurück' });
  }
  assert.equal(await browser.execute(() => document.querySelectorAll('[data-their-cell]:not([data-their-cell="unknown"])').length), 3);
  await sea.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '130-schiffe-versenken.png'));

  // Mäxchen: roll, call the truth, the character believes and calls on or doubts.
  await jsClick(await browser.$('button[aria-label="Spiel schließen"]'));
  await openGame('maexchen');
  await browser.$('[data-game="maexchen"]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Mäxchen erscheint nicht' });
  await jsClick(await browser.$('[data-maexchen-roll]'));
  await browser.$('[data-maexchen-dice]').waitForDisplayed({ timeout: 5000, timeoutMsg: 'keine Würfel' });
  await jsClick(await browser.$('[data-maexchen-announce]'));
  await browser.waitUntil(
    () => browser.execute(() => !!document.querySelector('[data-maexchen-doubt], [data-maexchen-roll]')),
    { timeout: 15_000, timeoutMsg: 'Figur reagiert nicht auf die Ansage' },
  );
  await browser.saveScreenshot(path.join(screenshotDir, '131-maexchen.png'));
  assert.equal(mock.stats.gameRemarks.length, remarksBefore, 'ohne KI-Kommentare wurde das Modell gefragt');

  // Nothing of the games went into the chat.
  const [session] = await invoke('list_chat_sessions', { characterId: settings.active_character_id });
  const stored = await invoke('get_chat_messages', { chatId: session.id });
  assert.equal(stored.length, before, `Spiel hat Nachrichten im Chat hinterlassen: ${JSON.stringify(stored.map((m) => [m.role, m.content.slice(0, 60)]))}`);
  console.log('Vier gewinnt: Spielfeld im Chat, Figur zieht und kommentiert (fest und per KI), Chat unberührt.');
} finally {
  await close();
}
