// Guest pet: a second, decorative pet window next to the pet. Opens the pet, then the guest
// with a character of the library, and checks that both windows exist, that the guest shows its
// own figure (its own interface with `guest=true`), keeps its own place and size, closes with the
// pet, and that touching it does not change the companion's hormones.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const handles = () => browser.getWindowHandles();
const urlOf = async (handle) => {
  await browser.switchToWindow(handle);
  return browser.getUrl();
};

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const main = (await handles())[0];
  const characters = await invoke('scan_characters');
  assert.ok(characters.length >= 2, `zu wenig Figuren: ${characters.length}`);
  // The guest gets a character with a real 3D model (the library's figures have none).
  const model = await invoke('import_vrm_model', { sourcePath: path.resolve('assets/vrm/Seed-san.vrm') });
  const profile = characters[1];
  profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
  const saved = await invoke('save_character_card', { profile });
  await browser.execute((id) => localStorage.setItem('otakusoul.desktopPetGuestCharacter', id), saved.id);
  // The interface reads the library anew (the card was saved behind its back).
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  // Without the pet there is no guest.
  assert.equal(await invoke('toggle_pet_guest', { enable: true, placement: null }), false, 'Gast ohne Pet geöffnet');
  assert.equal((await handles()).length, 1);

  // The pet opens, then the guest.
  assert.equal(await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } }), true);
  await browser.waitUntil(async () => (await handles()).length === 2, { timeout: 20_000, timeoutMsg: 'Pet-Fenster fehlt' });
  assert.equal(await invoke('toggle_pet_guest', { enable: true, placement: { width: 260, height: 380 } }), true);
  await browser.waitUntil(async () => (await handles()).length === 3, { timeout: 20_000, timeoutMsg: 'Gast-Fenster fehlt' });

  // The new webview shows about:blank until it has loaded.
  let urls = [];
  await browser.waitUntil(async () => {
    urls = [];
    for (const handle of await handles()) urls.push([handle, await urlOf(handle)]);
    return urls.some(([, url]) => url.includes('guest=true'));
  }, { timeout: 30_000, interval: 500, timeoutMsg: 'Gast-Oberfläche lädt nicht' });
  const guest = urls.find(([, url]) => url.includes('guest=true'))?.[0];
  const pet = urls.find(([, url]) => url.includes('pet=true') && !url.includes('guest=true'))?.[0];
  assert.ok(guest && pet, `Fenster nicht erkannt: ${JSON.stringify(urls)}`);

  // The guest has its own interface and asks for its figure; the main window answers with the chosen character.
  await browser.switchToWindow(guest);
  await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000, timeoutMsg: 'Gast-Oberfläche fehlt' });
  assert.equal(await browser.execute(() => window.innerWidth), 260, 'Gast hat nicht seine eigene Größe');
  // The pet's window keeps the pet's size.
  await browser.switchToWindow(pet);
  assert.equal(await browser.execute(() => window.innerWidth), 300, 'Pet hat die Größe des Gastes');

  // The guest got a figure: its state names the chosen character (shown in the status of its own store).
  await browser.switchToWindow(guest);
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Gast zeigt kein 3D-Modell' });
  await browser.pause(3000);
  await browser.saveScreenshot(path.join(screenshotDir, '120-gast-pet.png'));

  // The two know of each other.
  for (const handle of [guest, pet]) {
    await browser.switchToWindow(handle);
    await browser.waitUntil(() => browser.execute(() => document.documentElement.dataset.petPeer === 'true'), {
      timeout: 20_000,
      timeoutMsg: 'Pet und Gast sehen sich nicht',
    });
  }

  // Said to the guest: its own answer comes back to the guest alone, in the guest character's own
  // voice (the mock's), and the chat stays as it was.
  await browser.switchToWindow(main);
  const guestVoice = await invoke('get_character_voice_config', { charId: saved.id });
  await invoke('save_character_voice_config', {
    charId: saved.id,
    config: { ...guestVoice, engine: 'openai', openai_endpoint: mock.url.replace('/chat/completions', '/audio/speech'), openai_model: 'gast' },
  });
  const chatBefore = await browser.execute(() => document.body.innerText);
  const chatRequestsBefore = mock.stats.chatRequests?.length ?? 0;
  mock.stats.guestReply = '*winkt* Schön, dich zu sehen! Ich bin nur zu Besuch.';
  mock.stats.ttsInputs = [];
  mock.stats.ttsModels = [];
  await browser.switchToWindow(guest);
  await invoke('plugin:event|emit', { event: 'pet:guest-send', payload: { text: 'Hallo Gast, wie geht es dir?' } });
  await browser.waitUntil(() => (mock.stats.guestTalks?.length ?? 0) > 0, { timeout: 30_000, timeoutMsg: 'Gast fragt das Modell nicht' });
  const asked = JSON.stringify(mock.stats.guestTalks.at(-1));
  assert.match(asked, /Hallo Gast, wie geht es dir\?/, 'Gesagtes fehlt in der Anfrage');
  await browser.waitUntil(
    // While thinking the bubble shows dots.
    () => browser.execute(() => !['', '…'].includes(document.querySelector('[data-pet-bubble]')?.textContent.trim() ?? '')),
    { timeout: 20_000, timeoutMsg: 'Gast zeigt keine Antwort' },
  );
  const bubble = await browser.execute(() => document.querySelector('[data-pet-bubble]')?.textContent ?? '');
  assert.ok(bubble.includes('Schön, dich zu sehen!') && !bubble.includes('winkt'), `Gast-Antwort falsch: ${bubble}`);
  await browser.saveScreenshot(path.join(screenshotDir, '120-gast-pet-antwort.png'));
  // A second line takes the first exchange along.
  await invoke('plugin:event|emit', { event: 'pet:guest-send', payload: { text: 'Bleibst du lange?' } });
  await browser.waitUntil(() => mock.stats.guestTalks.length > 1, { timeout: 30_000, timeoutMsg: 'Zweite Frage nicht gestellt' });
  assert.match(JSON.stringify(mock.stats.guestTalks.at(-1)), /Ich bin nur zu Besuch/, 'Verlauf fehlt beim zweiten Mal');
  // The talk is kept in a chat of the guest's own.
  await browser.waitUntil(
    async () => {
      const talk = (await invoke('list_chat_sessions', { characterId: saved.id })).find((s) => s.title === 'Gespräch am Desktop');
      return !!talk && (await invoke('get_chat_messages', { chatId: talk.id })).map((m) => m.role).join() === 'user,assistant,user,assistant';
    },
    { timeout: 20_000, timeoutMsg: 'Gast-Gespräch nicht gespeichert' },
  );
  // The companion's pet got nothing, the chat nothing, and nothing was read aloud.
  await browser.switchToWindow(pet);
  assert.ok(!(await browser.execute(() => document.querySelector('[data-pet-bubble]')?.textContent ?? '')).includes('zu Besuch'), 'Haupt-Pet bekam die Gast-Antwort');
  await browser.switchToWindow(main);
  assert.equal(mock.stats.chatRequests?.length ?? 0, chatRequestsBefore, 'Gast-Gespräch ging in den Chat');
  assert.ok(!(await browser.execute(() => document.body.innerText)).includes('zu Besuch') && !chatBefore.includes('zu Besuch'), 'Gast-Antwort steht im Chat');
  // Read aloud as spoken words: the action left out.
  await browser.waitUntil(() => mock.stats.ttsInputs.join(' ').includes('Schön, dich zu sehen!'), { timeout: 20_000, timeoutMsg: 'Gast-Antwort nicht vorgelesen' });
  assert.ok(!mock.stats.ttsInputs.join(' ').includes('winkt'), `Aktion vorgelesen: ${mock.stats.ttsInputs.join(' | ')}`);
  assert.ok(mock.stats.ttsModels?.includes('gast'), `Nicht mit der Stimme des Gastes: ${JSON.stringify(mock.stats.ttsModels)}`);

  // Touching the guest changes nothing about the companion's hormones.
  await browser.switchToWindow(main);
  const before = await invoke('get_companion_state');
  await browser.switchToWindow(guest);
  const rect = await browser.execute(() => [window.innerWidth, window.innerHeight]);
  await browser.execute(
    (x, y) => {
      const target = document.elementFromPoint(x, y) ?? document.body;
      for (const type of ['pointerdown', 'pointerup']) {
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, screenX: x, screenY: y }));
      }
    },
    rect[0] / 2,
    rect[1] * 0.3,
  );
  await browser.pause(1500);
  await browser.switchToWindow(main);
  const after = await invoke('get_companion_state');
  assert.deepEqual(after.hormones, before.hormones, 'Berühren des Gastes verändert die Hormone');

  // Knocking, the pet asks about something the user told the character: one request with that memory.
  for (const { id } of (await invoke('scan_characters')).filter((c) => c.id !== saved.id)) {
    await invoke('add_episodic_memory', { charId: id, category: 'fact', content: 'Kai lernt gerade Geige', significance: 4 });
  }
  const remarksBefore = mock.stats.petRemarks?.length ?? 0;
  await browser.switchToWindow(pet);
  await invoke('plugin:event|emit', { event: 'pet:remark', payload: { event: 'memory' } });
  await browser.waitUntil(() => (mock.stats.petRemarks?.length ?? 0) > remarksBefore, { timeout: 30_000, timeoutMsg: 'Klopfen fragt nicht nach Erzähltem' });
  assert.match(JSON.stringify(mock.stats.petRemarks.at(-1)), /Kai lernt gerade Geige/, 'Erinnerung fehlt in der Anfrage');
  await browser.waitUntil(() => browser.execute(() => !!document.querySelector('[data-pet-bubble]')?.textContent), { timeout: 20_000, timeoutMsg: 'Pet fragt nicht' });
  // Asked once, it is not asked again: the fixed line instead, without a request.
  const remarks = mock.stats.petRemarks.length;
  await invoke('plugin:event|emit', { event: 'pet:remark', payload: { event: 'memory' } });
  await browser.waitUntil(() => browser.execute(() => /Klopf, klopf|da draußen|Psst|hinter der Scheibe/.test(document.querySelector('[data-pet-bubble]')?.textContent ?? '')), { timeout: 20_000, timeoutMsg: 'Fester Spruch fehlt' });
  await browser.pause(1500);
  assert.equal(mock.stats.petRemarks.length, remarks, 'Dasselbe noch einmal gefragt');

  // From the group chat: the guest comes when its character is invited and leaves with it.
  await browser.switchToWindow(main);
  await browser.execute(() => localStorage.setItem('otakusoul.desktopPetGuestCharacter', '@group'));
  assert.equal(await invoke('toggle_pet_guest', { enable: false, placement: null }), false);
  await browser.waitUntil(async () => (await handles()).length === 2, { timeout: 20_000, timeoutMsg: 'Gast bleibt offen' });
  const hosts = (await invoke('scan_characters')).filter((c) => c.id !== saved.id);
  const lists = await Promise.all(hosts.map((c) => invoke('list_chat_sessions', { characterId: c.id })));
  const hostChat = lists.flat().sort((a, b) => b.updated_at - a.updated_at)[0];
  assert.ok(hostChat, 'Kein Chat der Hauptfigur');
  await invoke('set_chat_members', { chatId: hostChat.id, members: [saved.id] });
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await invoke('plugin:event|emit', { event: 'pet:visibility', payload: true });
  await browser.waitUntil(async () => (await handles()).length === 3, { timeout: 20_000, timeoutMsg: 'Gast kommt nicht aus dem Gruppenchat' });
  await browser.pause(4000);
  const sidebar = browser.$('aside[aria-label="Gespräche"]');
  if (!(await sidebar.isDisplayed().catch(() => false))) await browser.$('button[title^="Gespräche, "]').click();
  await sidebar.$('button=Neuer Chat').click();
  await browser.waitUntil(async () => (await handles()).length === 2, { timeout: 20_000, timeoutMsg: 'Gast bleibt nach dem Chatwechsel' });
  // Back in the group chat it comes again.
  await invoke('set_chat_members', { chatId: (await Promise.all(hosts.map((c) => invoke('list_chat_sessions', { characterId: c.id })))).flat().sort((a, b) => b.created_at - a.created_at)[0].id, members: [saved.id] });
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await invoke('plugin:event|emit', { event: 'pet:visibility', payload: true });
  await browser.waitUntil(async () => (await handles()).length === 3, { timeout: 20_000, timeoutMsg: 'Gast kommt nicht wieder' });
  await browser.switchToWindow(main);
  // Sent away only once its window is there for good; then it stays away although the chat is still open.
  await browser.pause(4000);
  await browser.switchToWindow(main);

  // Closing the guest leaves the pet; closing the pet takes a new guest with it.
  assert.equal(await invoke('toggle_pet_guest', { enable: false, placement: null }), false);
  await browser.waitUntil(async () => (await handles()).length === 2, { timeout: 20_000, timeoutMsg: 'Gast bleibt offen' });
  await browser.pause(3000);
  assert.equal((await handles()).length, 2, 'Verabschiedeter Gast kommt von selbst wieder');
  assert.equal(await invoke('toggle_pet_guest', { enable: true, placement: { width: 260, height: 380 } }), true);
  await browser.waitUntil(async () => (await handles()).length === 3, { timeout: 20_000 });
  assert.equal(await invoke('toggle_desktop_pet', { enable: false, placement: null }), false);
  await browser.waitUntil(async () => (await handles()).length === 1, { timeout: 20_000, timeoutMsg: 'Gast bleibt ohne Pet offen' });
  console.log('Gast-Pet: eigenes Fenster, eigene Größe, keine Hormonwirkung und Schließen mit dem Pet bestanden.');
} finally {
  await close();
}
