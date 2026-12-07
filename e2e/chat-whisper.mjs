// Gruppen-Chat: Privates Flüstern an einen Gast und Beziehungsnotizen. Der Lecktest prüft, dass das
// Geflüsterte und die leise Antwort nur im Prompt des Ziels stehen – nicht bei der anderen Figur, nicht
// in der Zusammenfassung und nicht im Gedächtnis der anderen Figur.
import assert from 'node:assert/strict';
import path from 'node:path';
import { clickSend, launch, screenshotDir } from './harness.mjs';

const SECRET = 'GEHEIM_MONDLICHT';
const QUIET = 'LEISE_ANTWORT_SILBER';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const jsClick = (element) => browser.execute((el) => el.click(), element);
const idle = () => browser.$('button[aria-label="Nachricht senden"]').waitForExist({ timeout: 30_000 });

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
  const host = (await invoke('load_settings')).active_character_id;
  const characters = await invoke('scan_characters');
  const hostName = characters.find((c) => c.id === host).card.data.name;
  const lirwen = characters.find((c) => c.card.data.name === 'Lirwen');
  const session = async () => (await invoke('list_chat_sessions', { characterId: host }))[0];

  // Invite Lirwen and note how the two stand to each other.
  await browser.$('button[title^="Gespräche, Author"]').click();
  await jsClick(await browser.$('button[role="tab"]=Gruppe'));
  const invite = await browser.$('button=Charakter einladen');
  await invite.waitForDisplayed({ timeout: 15_000 });
  await jsClick(invite);
  const picker = await browser.$('[data-guest-picker]');
  await picker.waitForDisplayed({ timeout: 5000 });
  await picker.$('input[type="search"]').setValue('Lirw');
  await jsClick(await picker.$('button*=Lirwen'));
  const relation = await browser.$(`[data-relation="${host}|${lirwen.id}"]`);
  await relation.waitForDisplayed({ timeout: 5000 });
  await relation.setValue('Alte Rivalinnen, heimlich befreundet');
  await browser.$('[data-chat-relations] h3').click();
  await browser.waitUntil(async () => ((await session()).relations ?? []).some((r) => r.note.includes('Rivalinnen')), {
    timeout: 5000,
    timeoutMsg: 'Beziehungsnotiz nicht gespeichert',
  });
  await browser.saveScreenshot(path.join(screenshotDir, '105-gruppen-beziehungen.png'));
  await jsClick(await browser.$('aside button[aria-label="Schließen"]'));

  // 1. Whisper to Lirwen: only she answers, quietly, and both messages are marked.
  await browser.$('[data-chat-whisper]').selectByAttribute('value', lirwen.id);
  mock.stats.chatReply = QUIET;
  let before = mock.stats.chat;
  await input.setValue(`Das Passwort ist ${SECRET}.`);
  await clickSend(browser);
  await browser.waitUntil(() => mock.stats.chat > before, { timeout: 30_000, timeoutMsg: 'Keine Antwort auf das Flüstern' });
  await idle();
  await browser.pause(500);
  assert.equal(mock.stats.chat, before + 1, 'Auf ein Flüstern antwortet mehr als eine Figur');
  const lirwenPrompt = mock.stats.chatRequests.at(-1);
  assert.ok(lirwenPrompt.includes(SECRET), 'Lirwen kennt das Geflüsterte nicht');
  assert.ok(lirwenPrompt.includes('whispered this to Lirwen alone'), 'Lirwen soll leise antworten');
  assert.ok(lirwenPrompt.includes('Rivalinnen'), 'Beziehungsnotiz fehlt in Lirwens Prompt');
  let stored = await invoke('get_chat_messages', { chatId: (await session()).id });
  const [whisper, reply] = stored.slice(-2);
  assert.equal(whisper.whisper_to, lirwen.id);
  assert.deepEqual([reply.speaker_id, reply.whisper_to], [lirwen.id, lirwen.id], 'Leise Antwort nicht privat gespeichert');
  await browser.$(`[data-message-id="${whisper.id}"] [data-whisper]`).waitForDisplayed({ timeout: 5000 });
  await browser.$(`[data-message-id="${reply.id}"] [data-whisper]`).waitForDisplayed({ timeout: 5000 });
  await browser.saveScreenshot(path.join(screenshotDir, '106-gruppen-fluestern.png'));

  // 2. Out loud again, to the host: she learns that something was whispered, never what.
  await browser.$('[data-chat-whisper]').selectByAttribute('value', '-');
  mock.stats.chatReply = 'Ich habe nichts gehört.';
  mock.stats.chatRoutes = ['PLAYER'];
  before = mock.stats.chat;
  await input.setValue(`${hostName}, was meinst du?`);
  await clickSend(browser);
  await browser.waitUntil(() => mock.stats.chat > before, { timeout: 30_000, timeoutMsg: 'Keine Antwort der Gastgeberin' });
  await idle();
  const hostPrompt = mock.stats.chatRequests.slice(before - mock.stats.chat).find((r) => r.includes(`${hostName}, was meinst du?`));
  assert.ok(hostPrompt, 'Prompt der Gastgeberin nicht gefunden');
  assert.ok(!hostPrompt.includes(SECRET), 'Gastgeberin kennt das Geflüsterte');
  assert.ok(!hostPrompt.includes(QUIET), 'Gastgeberin kennt die leise Antwort');
  assert.ok(hostPrompt.includes('whispers something to Lirwen'), 'Gastgeberin erfährt nicht, dass geflüstert wurde');
  assert.ok(hostPrompt.includes('Rivalinnen'), 'Beziehungsnotiz fehlt im Prompt der Gastgeberin');

  // 3. The shared summary leaves the whisper out.
  const chatId = (await session()).id;
  stored = await invoke('get_chat_messages', { chatId });
  const target = { endpoint_url: mock.url, api_key: null, model: 'mock', provider: 'custom' };
  await invoke('summarize_chat', {
    request: { chat_id: chatId, up_to_index: stored.at(-1).order_index, char_name: hostName, user_name: 'Du', reply_language: 'Deutsch', context_tokens: 8192, ...target },
  });
  const summaries = (mock.stats.summaryRequests ?? []).join('\n');
  assert.ok(summaries.includes('was meinst du'), 'Zusammenfassung bekam den Verlauf nicht');
  assert.ok(!summaries.includes(SECRET) && !summaries.includes(QUIET), 'Geflüstertes landet in der Zusammenfassung');

  // 4. Memory: the host does not remember the whisper, Lirwen does.
  mock.stats.memoryRouterResult = { no_significant_change: true };
  // The app may still run its own memory pass for Lirwen after her quiet reply: wait until no
  // memory request has come in for a while, so only the triggered pass is counted.
  const settle = async () => {
    let seen = -1;
    await browser.waitUntil(async () => {
      const now = (mock.stats.memoryRequests ?? []).length;
      const quiet = now === seen;
      seen = now;
      return quiet;
    }, { timeout: 30_000, interval: 1500, timeoutMsg: 'Gedächtnis-Läufe kommen nicht zur Ruhe' });
  };
  const remember = async (characterId) => {
    await settle();
    const count = (mock.stats.memoryRequests ?? []).length;
    await invoke('trigger_memory_pipeline', {
      req: { character_id: characterId, user_name: 'Du', chat_id: chatId, recent_turn_count: 20, include_diary: false, ...target },
    });
    return (mock.stats.memoryRequests ?? []).slice(count).join('\n');
  };
  const hostMemory = await remember(host);
  assert.ok(hostMemory.includes('was meinst du'), 'Gedächtnis der Gastgeberin bekam den Verlauf nicht');
  assert.ok(!hostMemory.includes(SECRET) && !hostMemory.includes(QUIET), 'Geflüstertes landet im Gedächtnis der Gastgeberin');
  assert.ok((await remember(lirwen.id)).includes(SECRET), 'Lirwen merkt sich das Geflüsterte nicht');
  console.log('Gruppen-Flüstern: nur das Ziel liest mit, leise Antwort privat, Zusammenfassung und fremdes Gedächtnis ohne Inhalt, Beziehungsnotizen im Prompt bestanden.');
} finally {
  await close();
}
