// Mini-games (B17) in the real app: "Spielen" in the composer menu opens the picker above the
// messages. Four in a row: the character answers a move with its own piece and a fixed line, and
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
  assert.ok(prompt.includes('playing Four in a Row'), `Prompt ohne Spiel: ${prompt.slice(0, 300)}`);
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

  // The board games: a move of the user, the character's answer, a screenshot each.
  const domCount = (selector) => browser.execute((sel) => document.querySelectorAll(sel).length, selector);
  const clickFirst = (selector) =>
    browser.execute((sel) => {
      const button = [...document.querySelectorAll(sel)].find((b) => !b.disabled);
      button?.click();
      return !!button;
    }, selector);
  const board = async (id, shot, move, answered, what) => {
    await jsClick(await browser.$('button[aria-label="Spiel schließen"]'));
    await openGame(id);
    const card = await browser.$(`[data-game="${id}"]`);
    await card.waitForDisplayed({ timeout: 10_000, timeoutMsg: `${what} erscheint nicht` });
    await move();
    await browser.waitUntil(answered, { timeout: 15_000, timeoutMsg: `${what}: Figur antwortet nicht` });
    await card.scrollIntoView();
    await browser.saveScreenshot(path.join(screenshotDir, shot));
  };
  await board('reversi', '133-reversi.png', () => clickFirst('[data-reversi-cell="allowed"]'), async () => (await domCount('[data-reversi-cell="character"]')) >= 2 && (await domCount('[data-reversi-cell="allowed"]')) > 0, 'Reversi');
  await board('gomoku', '134-gomoku.png', () => clickFirst('[data-cell="112"]'), async () => (await domCount('[data-gomoku-cell="character"]')) === 1, 'Gomoku');
  await board('muehle', '135-muehle.png', () => clickFirst('[data-muehle-point="4"]'), async () => (await domCount('[data-muehle-owner="character"]')) === 1, 'Mühle');
  await board(
    'dame',
    '136-dame.png',
    async () => {
      await clickFirst('[data-dame-piece="you"]');
      await clickFirst('[data-dame-piece="empty"]');
    },
    async () => (await domCount('[data-dame-piece="you"]:not(:disabled)')) > 0,
    'Dame',
  );
  await board(
    'dice',
    '137-fuenf-wuerfel.png',
    async () => {
      await clickFirst('[data-dice-roll]');
      await clickFirst('[data-dice-box="chance"]');
    },
    async () => (await domCount('[data-dice-roll]:not(:disabled)')) === 1,
    'Fünf Würfel',
  );
  await board(
    'race',
    '138-wettlauf.png',
    async () => {
      for (let i = 0; i < 20 && (await domCount('[data-race-roll-button]')); i++) {
        await clickFirst('[data-race-roll-button]');
        if (!(await clickFirst('[data-race-piece]'))) await clickFirst('[data-race-pass]');
      }
    },
    async () => (await domCount('[data-race-roll-button]')) === 1,
    'Wettlauf',
  );
  // The word games: questions answered by the code, a country chain, a categories round.
  const wordGame = async (id, what) => {
    await jsClick(await browser.$('button[aria-label="Spiel schließen"]'));
    await openGame(id);
    const shown = await browser.$(`[data-game="${id}"]`);
    await shown.waitForDisplayed({ timeout: 10_000, timeoutMsg: `${what} erscheint nicht` });
    return shown;
  };
  let wordCard = await wordGame('whoAmI', 'Wer bin ich');
  await jsClick(await browser.$('[data-whoami-mode="youGuess"]'));
  await jsClick(await browser.$('[data-whoami-question="animal"]'));
  await browser.$('[data-whoami-reply]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Wer bin ich: keine Antwort der Figur' });
  await jsClick(await browser.$('[data-whoami-question="fur"]'));
  await browser.waitUntil(() => browser.execute(() => document.querySelectorAll('[data-whoami-log] li').length === 2), { timeout: 10_000 });
  await wordCard.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '141-wer-bin-ich.png'));

  wordCard = await wordGame('wordChain', 'Länderkette');
  const chainInput = await browser.$('[data-chain-input]');
  await browser.waitUntil(() => chainInput.isEnabled(), { timeout: 15_000, timeoutMsg: 'Länderkette: nie am Zug' }).catch(async (error) => {
    const state = await browser.execute(() => ({
      words: [...document.querySelectorAll('[data-chain-words] li')].map((li) => li.textContent),
      status: document.querySelector('[data-game-status]')?.textContent,
      regions: (() => {
        try {
          return new Intl.DisplayNames(['de'], { type: 'region' }).of('DE');
        } catch (e) {
          return String(e);
        }
      })(),
    }));
    throw new Error(`${error.message}: ${JSON.stringify(state)}`);
  });
  const need = await browser.execute(() => document.querySelector('[data-chain-words] li:last-child')?.textContent ?? '');
  // A country that fits the letter the character left (a few common ones; otherwise any to see the check).
  const byLetter = { A: 'Argentinien', B: 'Brasilien', C: 'Chile', D: 'Dänemark', E: 'Estland', F: 'Frankreich', G: 'Griechenland', I: 'Italien', J: 'Japan', K: 'Kanada', L: 'Lettland', M: 'Mexiko', N: 'Norwegen', O: 'Oman', P: 'Polen', R: 'Rumänien', S: 'Spanien', T: 'Tschad', U: 'Uganda', V: 'Vietnam', Z: 'Zypern' };
  const last = need.trim().slice(-1).toUpperCase();
  await chainInput.setValue(byLetter[last] ?? 'Kanada');
  await browser.execute(() => document.querySelector('[data-chain-input]').form.requestSubmit());
  await browser.waitUntil(
    () => browser.execute(() => (document.querySelectorAll('[data-chain-by="character"]').length >= 1 && !!document.querySelector('[data-chain-by="you"]')) || !!document.querySelector('[data-chain-problem]') || !!document.querySelector('[data-game-again]')),
    { timeout: 15_000, timeoutMsg: 'Länderkette: weder Antwort noch Prüfung' },
  ).catch(async (error) => {
    const state = await browser.execute(() => ({
      value: document.querySelector('[data-chain-input]')?.value,
      words: [...document.querySelectorAll('[data-chain-words] li')].map((li) => li.textContent),
      status: document.querySelector('[data-game-status]')?.textContent,
      page: document.body.innerText.slice(0, 600),
    }));
    throw new Error(`${error.message}: ${JSON.stringify(state)}`);
  });
  await wordCard.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '142-laenderkette.png'));

  wordCard = await wordGame('categories', 'Stadt, Land, Fluss');
  const letter = (await browser.execute(() => document.querySelector('[data-categories-letter]').textContent)).trim();
  for (const [category, word] of [['country', 'land'], ['animal', 'tier'], ['food', 'essen']])
    await (await browser.$(`[data-categories-input="${category}"]`)).setValue(`${letter}${word}`);
  await jsClick(await browser.$('[data-categories-stop]'));
  await browser.$('[data-categories-result]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Stadt, Land, Fluss: keine Auswertung' });
  await jsClick(await browser.$('[data-categories-accept="animal"]'));
  await wordCard.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '143-stadt-land-fluss.png'));

  // An own game in the sandbox: the shipped example.
  wordCard = await wordGame('script:tic-tac-toe', 'Drei in einer Reihe');
  await browser.waitUntil(() => browser.execute(() => !!document.querySelector('[data-script-cell="4"]:not(:disabled)')), { timeout: 20_000, timeoutMsg: 'Skriptspiel lädt nicht' });
  await jsClick(await browser.$('[data-script-cell="4"]'));
  await browser.waitUntil(async () => (await count('character')) === 1, { timeout: 15_000, timeoutMsg: 'Skriptspiel: Figur zieht nicht' });
  await wordCard.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '144-eigenes-spiel.png'));

  // The side bar's „Spiele“: the overview opens a game in the chat.
  await jsClick(await browser.$('button[aria-label="Spiel schließen"]'));
  await browser.execute(() => [...document.querySelectorAll('nav button')].find((b) => b.textContent.trim() === 'Spiele')?.click());
  await browser.$('[data-testid="games-view"]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spiele-Ansicht fehlt' });
  await browser.saveScreenshot(path.join(screenshotDir, '140-spiele-ansicht.png'));
  await jsClick(await browser.$('[data-testid="games-view"] [data-game-pick="reversi"]'));
  await browser.$('[data-game="reversi"]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Spiel aus der Übersicht öffnet nicht im Chat' });

  assert.equal(mock.stats.gameRemarks.length, remarksBefore, 'ohne KI-Kommentare wurde das Modell gefragt');

  // Nothing of the games went into the chat.
  const [session] = await invoke('list_chat_sessions', { characterId: settings.active_character_id });
  const stored = await invoke('get_chat_messages', { chatId: session.id });
  assert.equal(stored.length, before, `Spiel hat Nachrichten im Chat hinterlassen: ${JSON.stringify(stored.map((m) => [m.role, m.content.slice(0, 60)]))}`);
  console.log('Minispiele: Auswahl, Vier gewinnt (feste und KI-Kommentare), Schiffe versenken, Mäxchen, Reversi, Gomoku, Mühle, Dame, Fünf Würfel, Wettlauf, Wer bin ich, Länderkette, Stadt-Land-Fluss und ein Skriptspiel im Chat; Chat unberührt.');
} finally {
  await close();
}
