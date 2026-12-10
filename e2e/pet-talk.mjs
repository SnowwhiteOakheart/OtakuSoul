// Talking with the desktop pet: what is said to it goes into the chat as a spoken exchange –
// the talk instruction comes last, the reply is short and needs no thinking step.
import assert from 'node:assert/strict';
import { clickSend, launch } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const emit = (event, payload) => browser.execute((name, data) => window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: name, payload: data }), event, payload);

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  // A chat to talk in (a fresh profile has none yet): one typed message first.
  await input.setValue('Hallo!');
  const typed = mock.stats.chat ?? 0;
  await clickSend(browser);
  await browser.waitUntil(() => (mock.stats.chat ?? 0) > typed, { timeout: 20_000, timeoutMsg: 'Nachricht nicht gesendet' });
  await browser.$('button[aria-label="Nachricht senden"]').waitForExist({ timeout: 20_000 });
  const typedRequest = mock.stats.lastChatRequest;
  assert.doesNotMatch(JSON.stringify(typedRequest.messages), /Spoken conversation/, 'Getippt: kein Gesprächsmodus');
  const before = mock.stats.chatRequests?.length ?? 0;
  await emit('pet:send', { text: 'Na, wie geht es dir?' });
  await browser.waitUntil(() => (mock.stats.chatRequests?.length ?? 0) > before, { timeout: 30_000, interval: 200 });
  const request = mock.stats.lastChatRequest;
  // Last in the prompt (local/custom servers append trailing system text to the last user turn).
  const last = String(request.messages.at(-1).content);
  assert.match(last, /Spoken conversation/, 'Gesprächsanweisung zuletzt');
  assert.match(last, /no actions, no asterisks/);
  assert.ok((request.max_tokens ?? Infinity) <= 160, `kurze Antwort (max_tokens ${request.max_tokens})`);
  // The message itself lands in the chat like a typed one.
  await browser.$('//*[contains(text(), "Na, wie geht es dir?")]').waitForExist({ timeout: 15_000 });
  console.log('Pet-Gespräch: Sprechanweisung zuletzt, kurze Antwort, Nachricht im Chat.');
} finally {
  await close();
}
