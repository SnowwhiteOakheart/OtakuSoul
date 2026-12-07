// Weckwort im Sprachanruf (C8): mit „Nur auf Zuruf“ geht nur an die Figur, was mit ihrem Namen beginnt;
// Gespräche im Raum bleiben liegen, der Name allein öffnet ein kurzes Fenster für die eigentliche Bitte.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, home, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const sql = (statement) => execFileSync('sqlite3', [path.join(home, 'data', 'otakusoul.db'), statement], { encoding: 'utf8' }).trim();
const callState = () => browser.$('[data-call-state]').getAttribute('data-call-state');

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
  // On the prototype: WebKit may hand out a new mediaDevices object later.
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

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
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
  // The chat loads the character's voice on start.
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.$('button[aria-label="Vorlesen"]').waitForExist({ timeout: 15_000 });
  await fakeMicrophone();
  const hostName = (await invoke('scan_characters')).find((c) => c.id === charId).card.data.name;
  mock.stats.ttsToneSeconds = 0.3;
  const userLines = () => sql("SELECT content FROM chat_messages WHERE role = 'user' ORDER BY order_index;").split('\n').filter(Boolean);
  /** Speaks one utterance with the given transcript and waits until the app has transcribed it. */
  const say = async (text) => {
    const before = mock.stats.stt ?? 0;
    mock.stats.sttText = text;
    await speak(1.0);
    await browser.waitUntil(() => (mock.stats.stt ?? 0) > before, { timeout: 15_000, timeoutMsg: `nicht transkribiert: ${text}` });
  };

  await browser.$('button[aria-label="Sprachanruf starten"]').click();
  await browser.$('[data-call-overlay="full"]').waitForDisplayed({ timeout: 5000 });
  await browser.$('[data-call-wake]').click();
  assert.equal(await browser.$('[data-call-wake]').getAttribute('aria-pressed'), 'true');
  await browser.waitUntil(async () => (await callState()) === 'listening', { timeout: 10_000, timeoutMsg: 'Anruf hört nicht zu' });
  assert.match(await browser.$('[data-call-wake-hint]').getText(), new RegExp(`Wartet auf „${hostName.split(' ')[0]}`));
  const chats = mock.stats.chat;
  const usersBefore = userLines().length;

  // 1. Talk in the room: nothing is sent, the call keeps listening.
  await say('Mama, wo ist der Schlüssel?');
  await browser.pause(800);
  assert.equal(mock.stats.chat, chats, 'Nicht adressierte Rede wurde gesendet');
  assert.equal(await callState(), 'listening');

  // 2. Only the name: a short window opens; the next sentence is sent as it is.
  await say(`${hostName}.`);
  await browser.$('[data-call-wake-hint]=Ja? Ich höre zu …').waitForDisplayed({ timeout: 5000 });
  await browser.saveScreenshot(path.join(screenshotDir, '84-anruf-weckwort.png'));
  // Noise inside the window (empty transcript) is not sent and does not end the call.
  await say('');
  await browser.pause(800);
  assert.equal(mock.stats.chat, chats, 'Leere Erkennung im Fenster wurde gesendet');
  assert.equal(await callState(), 'listening');
  await say('Wie wird das Wetter morgen?');
  await browser.waitUntil(() => mock.stats.chat > chats, { timeout: 20_000, timeoutMsg: 'Bitte nach dem Namen nicht gesendet' });
  await browser.waitUntil(() => userLines().length > usersBefore, { timeout: 10_000 });
  assert.equal(userLines().at(-1), 'Wie wird das Wetter morgen?');

  // 3. Name and request in one go: only the request is sent.
  await browser.waitUntil(async () => (await callState()) === 'listening', { timeout: 30_000, timeoutMsg: 'Anruf hört nach der Antwort nicht wieder zu' });
  const chats2 = mock.stats.chat;
  await say(`Hey ${hostName}, erzähl mir einen Witz.`);
  await browser.waitUntil(() => mock.stats.chat > chats2, { timeout: 20_000, timeoutMsg: 'Bitte mit Namen nicht gesendet' });
  await browser.waitUntil(() => userLines().at(-1) === 'erzähl mir einen Witz.', { timeout: 10_000, timeoutMsg: `gesendet: ${userLines().at(-1)}` });

  await browser.$('[data-call-end]').click();
  console.log('Weckwort: Raumgespräch ignoriert, Name öffnet ein Fenster, Name mit Bitte sendet nur die Bitte bestanden.');
} finally {
  await close();
}
