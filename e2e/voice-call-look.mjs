// Voice call with a look (C7): the user shows themself (one webcam photo) during the call. The
// question is reachable above the call view, the photo goes with the next sentence only, it can be
// taken back, and it is never stored. Microphone and camera are faked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

// Windows: a plain orange window of another program, to be shown in the call.
const ORANGE = [230, 120, 20];
const shownWindow = process.platform === 'win32'
  ? spawn('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $f = New-Object Windows.Forms.Form; $f.Text = 'E2E-Blick'; $f.Width = 500; $f.Height = 400; $f.BackColor = [Drawing.Color]::FromArgb(${ORANGE}); [Windows.Forms.Application]::Run($f)`], { stdio: 'ignore' })
  : null;

const { browser, mock, home, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const callState = () => browser.$('[data-call-state]').getAttribute('data-call-state');

/** The microphone is a tone whose loudness `speak(seconds)` raises for a moment, the camera a painted canvas. */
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
  MediaDevices.prototype.getUserMedia = async (wanted) => {
    if (wanted?.video) {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const paint = () => {
        const picture = canvas.getContext('2d');
        picture.fillStyle = '#3a6ea5';
        picture.fillRect(0, 0, 1280, 720);
      };
      paint();
      const timer = setInterval(paint, 100);
      const stream = canvas.captureStream(10);
      // oxlint-disable-next-line no-underscore-dangle -- test hook
      window.__camera = stream.getTracks();
      setTimeout(() => clearInterval(timer), 10_000);
      return stream;
    }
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
      stt: { ...config.stt, engine: 'openai', endpoint: `${base}/audio/transcriptions`, vad_threshold: 0.02, vad_silence_ms: 600, barge_in: false, speech_model: false },
    },
  });
  // The chat loads the character's voice on start.
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.$('button[aria-label="Vorlesen"]').waitForExist({ timeout: 15_000 });
  await fakeMicrophone();
  mock.stats.sttText = 'Wie sehe ich aus?';

  /** Says the mock's sentence and returns the user message the model got. */
  const say = async () => {
    const before = mock.stats.chat;
    await browser.waitUntil(async () => (await callState()) === 'listening', { timeout: 20_000, timeoutMsg: 'Anruf hört nicht zu' });
    await speak(1.2);
    await browser.waitUntil(() => mock.stats.chat > before, { timeout: 20_000, timeoutMsg: 'Zug nicht gesendet' });
    return mock.stats.lastChatMessages.filter((m) => m.role === 'user').at(-1);
  };
  const pictureOf = (message) => (Array.isArray(message.content) ? message.content.find((p) => p.type === 'image_url')?.image_url?.url : undefined);
  const click = async (selector) => {
    const element = await browser.$(selector);
    await element.waitForClickable({ timeout: 15_000, timeoutMsg: `${selector} nicht klickbar` });
    await element.click();
  };
  const phase = (wanted) => browser.$(`[data-call-look="${wanted}"]`).waitForExist({ timeout: 15_000, timeoutMsg: `Hinweis „${wanted}“ fehlt` });

  await browser.$('button[aria-label="Sprachanruf starten"]').click();
  await browser.$('[data-call-overlay="full"]').waitForDisplayed({ timeout: 10_000 });

  // 1. The list of what can be shown never offers the app itself.
  await click('[data-call-look-toggle]');
  await browser.$('[data-call-look-webcam]').waitForDisplayed({ timeout: 10_000 });
  await browser.pause(1000);
  const offered = await browser.execute(() => [...document.querySelectorAll('[data-call-look-window]')].map((el) => el.dataset.callLookWindow));
  assert.ok(!offered.includes('OtakuSoul'), `Eigenes Fenster angeboten: ${offered}`);

  // 2. One photo; the question lies above the call view and can be clicked there.
  await click('[data-call-look-webcam]');
  await phase('asking');
  await browser.$('[data-webcam-approval] img').waitForExist({ timeout: 15_000, timeoutMsg: 'Freigabe zeigt das Foto nicht' });
  // oxlint-disable-next-line no-underscore-dangle -- test hook
  assert.ok(await browser.execute(() => window.__camera.every((track) => track.readyState === 'ended')), 'Kamera bleibt an');
  await browser.saveScreenshot(path.join(screenshotDir, '120-anruf-blick-freigabe.png'));
  await click('[data-safety-approve]');
  await phase('ready');
  await browser.saveScreenshot(path.join(screenshotDir, '120-anruf-blick-bereit.png'));

  // 3. It goes with the next sentence, once.
  const seen = await say();
  assert.match(pictureOf(seen) ?? '', /^data:image\/jpeg;base64,/, 'Foto geht nicht mit');
  assert.match(JSON.stringify(mock.stats.lastChatMessages), /through their webcam/);
  await browser.$('[data-call-look]').waitForExist({ reverse: true, timeout: 20_000, timeoutMsg: 'Hinweis bleibt nach der Antwort stehen' });
  assert.equal(pictureOf(await say()), undefined, 'Foto geht ein zweites Mal mit');

  // 4. Refused, or taken back after the yes: nothing goes along.
  await click('[data-call-look-toggle]');
  await click('[data-call-look-webcam]');
  await browser.$('[data-webcam-approval] img').waitForExist({ timeout: 15_000 });
  await click('[data-call-look-drop]');
  await browser.$('[data-webcam-approval]').waitForExist({ reverse: true, timeout: 10_000, timeoutMsg: 'Frage bleibt nach dem Zurücknehmen stehen' });
  await click('[data-call-look-toggle]');
  await click('[data-call-look-webcam]');
  await click('[data-safety-approve]');
  await phase('ready');
  await click('[data-call-look-drop]');
  assert.equal(pictureOf(await say()), undefined, 'Zurückgenommenes Foto geht mit');

  // 5. A window of another program, although the call lies in front; chosen in the small dock.
  if (shownWindow) {
    await click('[data-call-minimize]');
    await click('[data-call-look-toggle]');
    await browser.$('[data-call-look-window="E2E-Blick"]').waitForExist({ timeout: 10_000, timeoutMsg: 'Testfenster wird nicht angeboten' });
    // For the eye, without the titles of the windows really open here.
    await browser.execute(() => document.querySelectorAll('[data-call-look-window] span').forEach((el, i) => { el.textContent = `Fenster ${i + 1}`; }));
    await browser.saveScreenshot(path.join(screenshotDir, '120-anruf-blick-dock.png'));
    await click('[data-call-look-window="E2E-Blick"]');
    await click('[data-safety-approve]');
    await phase('ready');
    const url = pictureOf(await say());
    assert.match(url ?? '', /^data:image\/jpeg;base64,/, 'Fenster geht nicht mit');
    const [width, height, ...middle] = await browser.execute(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
      const context = canvas.getContext('2d');
      context.drawImage(img, 0, 0);
      return [canvas.width, canvas.height, ...context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data.slice(0, 3)];
    }, url);
    assert.ok(width > 300 && height > 200, `Bild ist ${width}×${height}`);
    assert.ok(ORANGE.every((c, i) => Math.abs(c - middle[i]) < 25), `Nicht das gewählte Fenster: ${middle}`);
    assert.match(JSON.stringify(mock.stats.lastChatMessages), /shows you a window/);
  }

  // 6. Nothing of it was stored.
  const stored = path.join(home, 'data', 'attachments');
  const files = existsSync(stored) ? readdirSync(stored, { recursive: true }).filter((f) => /\.(jpg|png)$/.test(String(f))) : [];
  assert.deepEqual(files, [], 'Bild auf der Platte');

  await browser.$('[data-call-end]').click();
  console.log(`Fenster zur Auswahl: ${offered.length}`);
  console.log('Blick im Anruf: Foto erst nach dem Ja, einmal mit dem nächsten Satz, zurücknehmbar, nie gespeichert.');
} finally {
  shownWindow?.kill();
  await close();
}
