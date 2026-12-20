// Wake word and talk shortcut of the desktop pet (P6): the microphone is only open when switched on
// and while the pet shows it; talk in the room is dropped, its name begins the conversation, silence
// ends it; the shortcut begins and ends one, also with the pet closed. On Linux (X11) the keys are
// really pressed, elsewhere the backend's event stands in (no keys into someone's desktop).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const emit = (event, payload) => invoke('plugin:event|emit', { event, payload });

/** Every microphone the app opens is a tone that `speak(seconds)` makes audible; open ones are counted. */
const fakeMicrophone = () => browser.execute(() => {
  const gains = [];
  // oxlint-disable-next-line no-underscore-dangle -- test hook
  window.__microphones = new Set();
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
    const [track] = output.stream.getTracks();
    const stop = track.stop.bind(track);
    // oxlint-disable-next-line no-underscore-dangle -- test hook
    window.__microphones.add(track);
    track.stop = () => {
      // oxlint-disable-next-line no-underscore-dangle -- test hook
      window.__microphones.delete(track);
      stop();
    };
    return output.stream;
  };
});

const KEYS = `
import ctypes, time
x = ctypes.CDLL('libX11.so.6'); t = ctypes.CDLL('libXtst.so.6')
x.XOpenDisplay.restype = ctypes.c_void_p
d = ctypes.c_void_p(x.XOpenDisplay(None))
codes = [x.XKeysymToKeycode(d, ctypes.c_ulong(k)) for k in (0xffe3, 0xffe9, 0xffe1, 0x6d)]
for c in codes: t.XTestFakeKeyEvent(d, c, 1, 0)
x.XSync(d, 0); time.sleep(0.1)
for c in reversed(codes): t.XTestFakeKeyEvent(d, c, 0, 0)
x.XSync(d, 0)
`;
const pressTalkKeys = async () => {
  if (process.platform !== 'linux') return emit('pet:talk-key', { fullscreen: false, ignored: false });
  const { status, stderr } = spawnSync('python3', ['-c', KEYS], { encoding: 'utf8' });
  assert.equal(status, 0, stderr);
  return undefined;
};

/** Puts the main window away as the close button does with "keep running in the tray". */
const hideMain = async () => {
  const hidden = await browser.execute(async () => {
    const { invoke: call } = window.__TAURI_INTERNALS__; // oxlint-disable-line no-underscore-dangle -- Tauri IPC
    const visible = () => call('plugin:window|is_visible', { label: 'main' });
    await call('hide_main_window');
    await new Promise((done) => setTimeout(done, 500));
    return !(await visible());
  });
  assert.ok(hidden, 'Hauptfenster ist noch sichtbar');
};

try {
  const input = await browser.$('textarea[aria-label="Nachricht"]');
  await input.waitForDisplayed({ timeout: 30_000 });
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
      // The mock runs on this computer, so it counts as local recognition.
      stt: { ...config.stt, engine: 'openai', endpoint: `${base}/audio/transcriptions`, vad_threshold: 0.02, vad_silence_ms: 600, speech_model: false },
    },
  });
  const prefs = { hideInFullscreen: false, reactToDesktop: false, batterySaver: false, speakRemarks: false, wakePhrase: 'Sternchen' };
  const setPrefs = async (change) => {
    Object.assign(prefs, change);
    await browser.execute((value) => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify(value)), prefs);
  };
  await setPrefs({ wakeWord: false });
  await browser.refresh();
  await browser.waitUntil(async () => (await browser.$$('button[aria-label="Vorlesen"]').length) > 0, { timeout: 30_000, timeoutMsg: 'Stimme nicht geladen' });
  await fakeMicrophone();

  const [main] = await browser.getWindowHandles();
  const inMain = () => browser.switchToWindow(main);
  const inPet = async () => {
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
    await browser.switchToWindow((await browser.getWindowHandles()).find((handle) => handle !== main));
  };
  // oxlint-disable-next-line no-underscore-dangle -- test hook
  const microphones = () => browser.execute(() => window.__microphones.size);
  // oxlint-disable-next-line no-underscore-dangle -- test hook
  const speak = (seconds) => browser.execute((s) => window.__speak(s), seconds);
  const badge = async (state, timeout = 15_000) => {
    await inPet();
    await browser.waitUntil(
      async () => (await browser.execute(() => document.querySelector('[data-talk-state]')?.getAttribute('data-talk-state') ?? 'off')) === state,
      { timeout, interval: 100, timeoutMsg: `Anzeige nicht „${state}“` },
    );
  };

  // 1. Off by default: the pet is open, the microphone is not.
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await inPet();
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
  await inMain();
  assert.equal(await microphones(), 0, 'Ohne Schalter kein Mikrofon');

  // 2. Switched on: one microphone, and the pet shows it.
  await setPrefs({ wakeWord: true });
  await emit('pet:prefs', await browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.desktopPetPrefs'))));
  await badge('waiting');
  await browser.saveScreenshot(path.join(screenshotDir, 'pet-wake-waiting.png'));
  await inMain();
  assert.equal(await microphones(), 1, 'Ein Mikrofon offen');

  // Waiting for its name does not silence its own lines (touched, an alarm).
  await setPrefs({ speakRemarks: true });
  const lines = mock.stats.tts ?? 0;
  await emit('pet:line', { text: 'Wecker: Tee ist fertig.', kind: 'timer' });
  await browser.waitUntil(() => (mock.stats.tts ?? 0) > lines, { timeout: 15_000, timeoutMsg: 'Feste Sätze bleiben beim Lauschen stumm' });
  await setPrefs({ speakRemarks: false });
  await browser.pause(3_000);

  // The main window, which listens, is usually in the tray.
  await hideMain();
  await browser.pause(1_000);

  // 3. Talk in the room: recognised here, then dropped.
  const requests = () => mock.stats.chatRequests?.length ?? 0;
  const chats = requests();
  mock.stats.sttText = 'Das Sternchen hängt am Fenster.';
  let heard = mock.stats.stt ?? 0;
  await speak(1);
  await browser.waitUntil(() => (mock.stats.stt ?? 0) > heard, { timeout: 15_000, timeoutMsg: 'Nichts erkannt' });
  await browser.pause(1_000);
  assert.equal(requests(), chats, 'Nicht angesprochen: nichts gesendet');
  await badge('waiting');

  // 4. Called by name: only what follows goes into the chat, then silence leads back to waiting.
  await inMain();
  mock.stats.sttText = 'Hey Sternchen, was machst du gerade?';
  mock.stats.chatReply = 'Ich schaue in den Regen.';
  heard = mock.stats.stt;
  await speak(1);
  await browser.waitUntil(() => requests() > chats, { timeout: 20_000, timeoutMsg: 'Auf Zuruf nichts gesendet' });
  const told = JSON.stringify(mock.stats.lastChatRequest.messages);
  assert.match(told, /was machst du gerade\?/i);
  assert.doesNotMatch(told, /Hey Sternchen/, 'Das Weckwort selbst wird nicht gesendet');
  await badge('listening', 30_000);
  await badge('waiting', 20_000);

  // 5. The shortcut begins a conversation and ends it.
  await pressTalkKeys();
  await badge('listening');
  await inMain();
  assert.equal(await microphones(), 1, 'Weckwort gibt das Mikrofon an das Gespräch ab');
  await pressTalkKeys();
  await badge('waiting');

  // 6. Pet closed: no microphone. The shortcut opens it and talks.
  await setPrefs({ wakeWord: false });
  await inMain();
  await invoke('toggle_desktop_pet', { enable: false });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 1, { timeout: 15_000 });
  await browser.waitUntil(async () => (await microphones()) === 0, { timeout: 5_000, timeoutMsg: 'Mikrofon bleibt ohne Pet offen' });
  await pressTalkKeys();
  await badge('listening', 60_000);
  await pressTalkKeys();
  await badge('off');
  await inMain();
  assert.equal(await microphones(), 0, 'Nach dem Gespräch kein Mikrofon offen');

  // 7. The second shortcut in the backend: refuses the first one's keys.
  const talk = await invoke('get_pet_shortcut', { key: 'talk' });
  assert.equal(talk.shortcut, 'CommandOrControl+Alt+Shift+M');
  // Caught in the page: WebKit's driver loses the text of a rejected call.
  const refused = await browser.execute(
    // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
    () => window.__TAURI_INTERNALS__.invoke('set_pet_shortcut', { key: 'talk', shortcut: 'Control+Alt+Shift+KeyP' }).then((taken) => `angenommen: ${taken.shortcut}`, (reason) => `abgelehnt: ${reason}`),
  );
  assert.match(refused, /^abgelehnt: .*backend\.pet\.shortcutSame/, 'Gleiches Kürzel wie Ein-/Ausblenden abgelehnt');
  console.log(`Pet-Weckwort: aus ohne Schalter, mit Anzeige offen, Gerede verworfen, Zuruf gesendet, Stille beendet; Kürzel (${process.platform === 'linux' ? 'echte Tasten' : 'Ereignis'}) startet, beendet und öffnet das Pet.`);
} finally {
  await close();
}
