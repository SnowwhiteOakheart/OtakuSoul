// Talking with the desktop pet: what is said to it goes into the chat as a spoken exchange –
// the talk instruction comes last, the reply is short and needs no thinking step; by microphone
// (simulated) it is recognised, sent the same way and the reply is read aloud.
import assert from 'node:assert/strict';
import { clickSend, launch } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
/** Every microphone the app opens is a tone whose loudness `speak(seconds)` raises for a moment. */
const fakeMicrophone = () => browser.execute(() => {
  const gains = [];
  // oxlint-disable-next-line no-underscore-dangle -- test hook
  window.__speak = (seconds) => {
    for (const gain of gains) {
      const now = gain.context.currentTime;
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.setValueAtTime(0, now + seconds);
    }
  };
  MediaDevices.prototype.getUserMedia = async () => {
    const context = new AudioContext();
    await context.resume();
    const tone = context.createOscillator();
    tone.frequency.value = 180;
    const gain = context.createGain();
    gain.gain.value = 0;
    const output = context.createMediaStreamDestination();
    tone.connect(gain).connect(output);
    tone.start();
    gains.push(gain);
    return output.stream;
  };
});
// oxlint-disable-next-line no-underscore-dangle -- test hook
const speak = (seconds) => browser.execute((s) => window.__speak(s), seconds);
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
  assert.equal(request.chat_template_kwargs?.enable_thinking, false, 'ohne Denkschritt');
  // The message itself lands in the chat like a typed one.
  await browser.$('//*[contains(text(), "Na, wie geht es dir?")]').waitForExist({ timeout: 15_000 });

  // 2. Hands free by microphone: listen, recognise, answer as a spoken exchange, read it aloud.
  const { active_character_id: charId } = await invoke('load_settings');
  const config = await invoke('get_character_voice_config', { charId });
  const base = mock.url.replace('/chat/completions', '');
  await invoke('save_character_voice_config', {
    charId,
    config: {
      ...config,
      engine: 'openai',
      openai_endpoint: `${base}/audio/speech`,
      openai_model: 'figur',
      stt: { ...config.stt, engine: 'openai', endpoint: `${base}/audio/transcriptions`, vad_threshold: 0.02, vad_silence_ms: 600, barge_in: true, speech_model: false },
    },
  });
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  // The voice is loaded once a message offers to read it aloud (there are several by now).
  await browser.waitUntil(async () => (await browser.$$('button[aria-label="Vorlesen"]').length) > 0, { timeout: 15_000 });
  await fakeMicrophone();
  mock.stats.sttText = 'Was machst du gerade?';
  // A reply with actions and a cut-off end: spoken sentence by sentence, only the words.
  mock.stats.chatReply = '*lächelt* Ich summe ein Lied. *wippt mit dem Fuß* Willst du mitsingen? Ich dachte gerade an';
  mock.stats.ttsInputs = [];
  const [heardBefore, toldBefore, saidBefore] = [mock.stats.stt ?? 0, mock.stats.chatRequests.length, mock.stats.tts ?? 0];
  await emit('pet:talk', true);
  await browser.pause(800);
  await speak(1.2);
  await browser.waitUntil(() => (mock.stats.stt ?? 0) > heardBefore, { timeout: 15_000, timeoutMsg: 'Nichts erkannt' });
  await browser.waitUntil(() => mock.stats.chatRequests.length > toldBefore, { timeout: 20_000, timeoutMsg: 'Nichts gesendet' });
  assert.match(String(mock.stats.lastChatRequest.messages.at(-1).content), /Spoken conversation/, 'Per Mikrofon: Gesprächsmodus');
  await browser.waitUntil(() => (mock.stats.tts ?? 0) > saidBefore, { timeout: 20_000, timeoutMsg: 'Antwort nicht vorgelesen' });
  await browser.$('//*[contains(text(), "Was machst du gerade?")]').waitForExist({ timeout: 15_000 });
  await browser.waitUntil(() => mock.stats.ttsInputs.join(' ').includes('mitsingen'), { timeout: 15_000, timeoutMsg: 'Zweiter Satz nicht vorgelesen' });
  await browser.pause(800);
  const spoken = mock.stats.ttsInputs.join(' | ');
  assert.ok(!spoken.includes('*') && !/lächelt|wippt/.test(spoken), `Keine Handlungen vorgelesen: ${spoken}`);
  assert.ok(!spoken.includes('dachte gerade'), `Abgeschnittenes Ende nicht vorgelesen: ${spoken}`);
  assert.ok(spoken.includes('Ich summe ein Lied.'), `Erster Satz vorgelesen: ${spoken}`);
  delete mock.stats.chatReply;

  // 3. Talking over her: her voice stops, the reply is cut after what was heard, the next turn follows it.
  mock.stats.ttsToneSeconds = 1.5;
  mock.stats.sttText = 'Erzähl mir lieber von Kyoto.';
  await browser.pause(4_000);
  await speak(1.2);
  await browser.waitUntil(() => (mock.stats.tts ?? 0) > 0 && mock.stats.chatRequests.length > toldBefore + 1, { timeout: 25_000, timeoutMsg: 'Zweite Runde nicht gesendet' });
  const ask = mock.stats.lastChatRequest;
  assert.match(JSON.stringify(ask.messages), /Kyoto/, 'Zweite Runde enthält das Gesagte');
  // Before speaking again she waits until it is her turn: the reply before is complete in the prompt.
  const earlier = ask.messages.filter((m) => m.role === 'assistant').at(-1);
  assert.ok(earlier && String(earlier.content).trim().length > 0, 'Vorige Antwort steht im Verlauf');
  await emit('pet:talk', false);
  console.log('Pet-Gespräch: Sprechanweisung zuletzt, kurze Antwort ohne Denkschritt, Nachricht im Chat; per Mikrofon erkannt, gesendet, vorgelesen, weitere Runde nach dem Zuhören.');
} finally {
  await close();
}
