// The pet's look through the webcam (C7): one photo on the user's click, the camera off again at
// once, a sign while it sees, the photo itself in the approval, and only after the yes it reaches
// the model, once. The camera is faked (a painted canvas): no real camera is switched on here.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const [main] = await browser.getWindowHandles();
  // The remark comes from the main window with a model that sees (the cloud mock).
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000 });

  // A fake camera: a coloured picture; it counts how many of its tracks are still running.
  await browser.execute(() => {
    window.cameraTracks = [];
    MediaDevices.prototype.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const context = canvas.getContext('2d');
      const paint = () => {
        context.fillStyle = '#3a6ea5';
        context.fillRect(0, 0, 1280, 720);
        context.fillStyle = '#f2c14e';
        context.beginPath();
        context.arc(640, 360, 200, 0, Math.PI * 2);
        context.fill();
      };
      paint();
      const timer = setInterval(paint, 100);
      const stream = canvas.captureStream(10);
      for (const track of stream.getTracks()) {
        window.cameraTracks.push(track);
        const stop = track.stop.bind(track);
        track.stop = () => {
          clearInterval(timer);
          stop();
        };
      }
      return stream;
    };
  });

  const fromRing = (label) =>
    browser.waitUntil(
      () =>
        browser.execute((wanted) => {
          const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === wanted);
          if (!item) {
            if (!document.querySelector('[data-pet-solid][aria-label]')) {
              document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
            }
            return false;
          }
          item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          return true;
        }, label),
      { timeout: 20_000, interval: 500, timeoutMsg: `„${label}“ fehlt im Ring` },
    );
  await fromRing('Schauen & Status');
  await fromRing('Schau mich an (Webcam)');

  // While it has the photo, the pet says so; the camera is already off.
  await browser.$('[data-pet-looking="webcam"]').waitForExist({ timeout: 10_000, timeoutMsg: 'Kein Kamera-Hinweis am Pet' });
  await browser.waitUntil(
    () => browser.execute(() => window.cameraTracks.length > 0 && window.cameraTracks.every((track) => track.readyState === 'ended')),
    { timeout: 15_000, timeoutMsg: 'Kamera bleibt nach dem Foto an' },
  );
  await browser.saveScreenshot(path.join(screenshotDir, '119-pet-webcam-sign.png'));

  // The question shows exactly this photo; before the yes nothing goes to the model.
  await browser.switchToWindow(main);
  const approval = await browser.$('[data-webcam-approval]');
  await approval.waitForDisplayed({ timeout: 20_000, timeoutMsg: 'Freigabe zeigt das Webcam-Foto nicht' });
  await browser.waitUntil(
    () => browser.execute(() => (document.querySelector('[data-webcam-approval] img')?.getAttribute('src') ?? '').startsWith('data:image/jpeg;base64,')),
    { timeout: 10_000, timeoutMsg: 'Foto fehlt in der Freigabe' },
  );
  const size = await browser.execute(async () => {
    const img = document.querySelector('[data-webcam-approval] img');
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  assert.deepEqual(size, [640, 360], `Foto verkleinert auf ${size}`);
  const pending = (await invoke('get_companion_state')).pending_tool_calls.find((call) => call.tool_name === 'webcam_photo');
  assert.ok(pending, 'Keine wartende Webcam-Anfrage');
  const before = mock.stats.petRemarks?.length ?? 0;
  await browser.saveScreenshot(path.join(screenshotDir, '119-webcam-approval.png'));
  await browser.execute(() => document.querySelector('[data-safety-approve]').click());

  // After the yes: one remark with the photo and the webcam wording.
  await browser.waitUntil(() => (mock.stats.petRemarks?.length ?? 0) > before, { timeout: 30_000, timeoutMsg: 'Keine Bemerkung zum Foto' });
  const sent = mock.stats.petRemarks.at(-1);
  const parts = sent.find((m) => m.role === 'user').content;
  const image = Array.isArray(parts) ? parts.find((p) => p.type === 'image_url') : null;
  assert.match(image?.image_url?.url ?? '', /^data:image\/jpeg;base64,/, 'Foto geht nicht mit');
  assert.match(JSON.stringify(sent), /through their webcam/);
  // Handed out once only.
  const again = await browser.execute(async (id) => {
    try {
      // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
      await window.__TAURI_INTERNALS__.invoke('pet_remark', { request: { event: 'screen', screen_call: id, detail: 'webcam', char_name: 'Shiori', char_description: '', user_name: 'Kai', language: 'Deutsch', endpoint_url: 'http://127.0.0.1:1', api_key: null, model: 'mock', provider: 'custom' } });
      return 'answered';
    } catch (e) {
      return String(e?.code ?? e);
    }
  }, pending.id);
  assert.match(again, /backend.pet.noScreen/, 'Foto ein zweites Mal ausgegeben');

  // A refusal drops the photo.
  const refused = await invoke('request_webcam_look', { photo: 'data:image/jpeg;base64,/9j/AA' });
  await invoke('resolve_tool_call', { callId: refused.id, approved: false });
  assert.equal(await invoke('peek_webcam_photo', { callId: refused.id }), null);
  // Anything that is no photo is refused outright.
  const odd = await browser.execute(async () => {
    try {
      // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
      await window.__TAURI_INTERNALS__.invoke('request_webcam_look', { photo: 'data:text/html;base64,PGI+' });
      return 'accepted';
    } catch (e) {
      return String(e?.code ?? e);
    }
  });
  assert.match(odd, /backend.pet.noWebcam/);

  console.log('Pet-Webcam: ein Foto auf Klick, Kamera sofort aus, Foto in der Freigabe, erst nach Ja ans Modell.');
} finally {
  await close();
}
