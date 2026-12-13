// The pet's look at the screen: the screenshot reaches the model only after approval, only once,
// only to a model that sees images, and with a cloud model "for this session" changes nothing.
import assert from 'node:assert/strict';
import { launch } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const settings = await invoke('load_settings');
  // A refusal comes back as a value: WebKit's driver hands a rejected command over as its result.
  const remark = (call, provider) =>
    browser.execute(async (payload) => {
      try {
        // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
        return { text: await window.__TAURI_INTERNALS__.invoke('pet_remark', payload) };
      } catch (e) {
        return { refused: String(e?.code ?? e) };
      }
    }, {
      request: {
        event: 'screen',
        screen_call: call,
        char_name: 'Shiori',
        char_description: '',
        user_name: 'Kai',
        detail: null,
        language: 'Deutsch',
        endpoint_url: settings.cloud_endpoint,
        api_key: null,
        model: 'mock',
        provider,
      },
    });

  const shot = await invoke('request_tool_call', { toolName: 'take_screenshot', arguments: {} });
  assert.equal(shot.requires_confirmation, true, 'Cloud-Modell fragt immer');
  assert.match((await remark(shot.id, 'custom')).refused ?? '', /backend.pet.noScreen/, 'Vor der Freigabe kein Bild');
  assert.equal(mock.stats.petRemarks?.length ?? 0, 0, 'Vor der Freigabe ging etwas ans Modell');

  const taken = await invoke('resolve_tool_call', { callId: shot.id, approved: true, forSession: true });
  if (process.platform === 'linux' && !taken.success) {
    // Xvfb cannot be photographed (no usable RandR); the refusal before the approval is checked by now.
    console.log(`Pet-Bildschirmblick: ohne Freigabe kein Bild; Rest übersprungen, hier ist kein Bildschirmfoto möglich (${taken.output}).`);
    await close();
    process.exit(0);
  }
  // An image-blind model (local without projector) gets nothing.
  assert.match((await remark(shot.id, 'local_llama')).refused ?? '', /backend.pet.noVision/);
  const { text, refused } = await remark(shot.id, 'custom');
  assert.ok(text?.length > 0, refused ?? 'Antwort der Figur');
  const sent = mock.stats.petRemarks.at(-1);
  const parts = sent.find((m) => m.role === 'user').content;
  const image = Array.isArray(parts) ? parts.find((p) => p.type === 'image_url') : null;
  assert.match(image?.image_url?.url ?? '', /^data:image\/jpeg;base64,/, 'Bild geht als JPEG mit');
  assert.match(JSON.stringify(sent), /look at their screen/);
  // Taken once: a second remark has no picture.
  assert.match((await remark(shot.id, 'custom')).refused ?? '', /backend.pet.noScreen/);
  // "For this session" from a cloud model: still asks.
  const again = await invoke('request_tool_call', { toolName: 'take_screenshot', arguments: {} });
  assert.equal(again.requires_confirmation, true);
  await invoke('resolve_tool_call', { callId: again.id, approved: false });

  console.log('Pet-Bildschirmblick: Bild erst nach Freigabe, einmalig, nur an sehende Modelle.');
} finally {
  await close();
}
