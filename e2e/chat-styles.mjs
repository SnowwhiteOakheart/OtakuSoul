// Chat in Glow and Pop (roadmap B8): one slim bar with the values chip and a "…" menu instead of the
// toolbar and HUD, a "+" menu in the input field, bubbles in the style's look; the figure card in Pop.
import assert from 'node:assert/strict';
import path from 'node:path';
import { clickSend, launch, screenshotDir } from './harness.mjs';
import { REPLY_IDEAS } from './mock-llm.mjs';

const { browser, mock, close } = await launch({ ui_style: 'glow', color_mode: 'dark' });
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));
const jsClick = (element) => browser.execute((el) => el.click(), element);
/** Opens a menu by its trigger's label and clicks the item with the marker. */
const menuItem = async (trigger, id) => {
  await jsClick(await browser.$(`button[aria-label="${trigger}"]`));
  const item = await browser.$(`[role="menu"] [data-menu-item="${id}"]`);
  await item.waitForDisplayed({ timeout: 5000, timeoutMsg: `Menüpunkt ${id} fehlt` });
  await jsClick(item);
};
const send = async (text) => {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  await input.setValue(text);
  const before = mock.stats.chat;
  await clickSend(browser);
  await browser.waitUntil(() => mock.stats.chat > before, { timeout: 20_000, timeoutMsg: 'Nachricht nicht gesendet' });
  await browser.$('button[aria-label="Nachricht senden"]').waitForExist({ timeout: 20_000 });
};

try {
  await browser.setWindowSize(1440, 900);
  await browser.$('[data-chat-bar="glow"]').waitForDisplayed({ timeout: 30_000, timeoutMsg: 'Glow ohne eigene Chat-Leiste' });
  assert.equal(await browser.$('button[aria-label="Was könnte ich sagen?"]').isExisting(), false, 'Glow zeigt noch die alten Eingabeknöpfe');
  await send('Hallo, was liest du gerade?');
  await browser.waitUntil(async () => (await browser.$$('.chat-bubble[data-from="char"]')).length > 0, { timeout: 20_000, timeoutMsg: 'Keine Antwortblase' });
  await browser.$('.chat-bubble[data-from="user"]').waitForExist({ timeout: 20_000, timeoutMsg: 'Keine eigene Blase' });
  // The bubbles take the style's look (asymmetric corners), not the classic one.
  const radius = await browser.execute(() => getComputedStyle(document.querySelector('.chat-bubble[data-from="user"]')).borderBottomRightRadius);
  assert.equal(radius, '6px', 'Glow-Blase ohne Stil-Ecke');

  // "+" brings reply ideas; the chips sit above the field.
  await menuItem('Anhängen, Ideen und Regie', 'reply-ideas');
  await browser.waitUntil(async () => (await browser.$$('[data-reply-ideas] button.chat-idea')).length === REPLY_IDEAS.length, {
    timeout: 20_000,
    timeoutMsg: 'Keine Vorschläge über „+“',
  });
  // Direction mode is an on/off item of the same menu.
  const placeholder = () => browser.$('textarea[aria-label="Nachricht"]').getAttribute('placeholder');
  const normal = await placeholder();
  await menuItem('Anhängen, Ideen und Regie', 'direction');
  assert.notEqual(await placeholder(), normal, 'Regie über „+“ nicht an');
  await menuItem('Anhängen, Ideen und Regie', 'direction');
  assert.equal(await placeholder(), normal, 'Regie über „+“ nicht aus');
  await browser.pause(400);
  await shot('chat-glow');

  // The values chip opens the card with affection, mood and memory.
  await jsClick(await browser.$('[data-chat-values]'));
  await browser.$('[data-chat-values-card]').waitForDisplayed({ timeout: 5000, timeoutMsg: 'Werte-Feld öffnet nicht' });
  await shot('chat-glow-values');
  await browser.keys('Escape');
  await browser.$('[data-chat-values-card]').waitForExist({ reverse: true, timeout: 5000 });

  // "…" holds the old toolbar (here the compact view); the memory has its own button.
  await menuItem('Weitere Chat-Aktionen', 'compact');
  await browser.$('[data-density="compact"]').waitForExist({ timeout: 5000, timeoutMsg: 'Kompakt über „…“ wirkt nicht' });
  await menuItem('Weitere Chat-Aktionen', 'compact');
  await jsClick(await browser.$('button[aria-label="Kognitives Gedächtnis öffnen"]'));
  await browser.$('[role="dialog"]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Gedächtnis öffnet nicht' });
  await browser.keys('Escape');

  // Pop: figure card beside the chat card, name tags on the bubbles, light by default.
  await browser.keys(['Control', ',']);
  const pop = await browser.$('[data-ui-style-option="pop"]');
  await pop.waitForDisplayed({ timeout: 10_000 });
  await jsClick(pop);
  await jsClick(await browser.$('button=Hell'));
  await browser.keys(['Control', '2']);
  await browser.$('[data-chat-bar="pop"]').waitForDisplayed({ timeout: 10_000, timeoutMsg: 'Pop ohne eigene Chat-Leiste' });
  await browser.$('[data-avatar-panel] [data-figure-caption]').waitForExist({ timeout: 10_000, timeoutMsg: 'Pop ohne Figurenkarte' });
  await browser.waitUntil(() => browser.execute(() => !!document.querySelector('.chat-sender-name[data-from="char"]')), {
    timeout: 10_000,
    timeoutMsg: 'Pop zeigt keine Nachrichten',
  });
  const tag = await browser.execute(() => getComputedStyle(document.querySelector('.chat-sender-name[data-from="char"]')).borderTopLeftRadius);
  assert.equal(tag, '999px', 'Pop ohne Namensschild');
  await browser.pause(600);
  await shot('chat-pop');

  console.log('Chat in Glow und Pop: Leiste, Werte-Feld, „…“- und „+“-Menü, Blasen und Figurenkarte bestanden.');
} catch (error) {
  await shot('chat-styles-failure').catch(() => {});
  throw error;
} finally {
  await close();
}
