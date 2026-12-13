// The pet's look at the screen: the screenshot reaches the model only after approval, only once,
// only to a model that sees images, and with a cloud model "for this session" changes nothing.
import assert from 'node:assert/strict';
import { launch } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

const LABEL_EN = 'Mark an area for the figure';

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

  // A window that is not there is an error, not a picture of the whole screen instead.
  const gone = await invoke('request_tool_call', { toolName: 'take_screenshot', arguments: { window_id: 4294967295, window_title: 'Weg' } });
  await browser.$('[data-look-target]').waitForDisplayed({ timeout: 10_000 });
  assert.match(await browser.$('[data-look-target]').getText(), /„Weg“/, 'Die Freigabe nennt das Fenster');
  const missing = await invoke('resolve_tool_call', { callId: gone.id, approved: true, forSession: false });
  assert.equal(missing.success, false);
  assert.match(missing.output, /backend.companion.windowGone/);

  const shot = await invoke('request_tool_call', { toolName: 'take_screenshot', arguments: {} });
  assert.equal(shot.requires_confirmation, true, 'Cloud-Modell fragt immer');
  assert.match((await remark(shot.id, 'custom')).refused ?? '', /backend.pet.noScreen/, 'Vor der Freigabe kein Bild');
  assert.equal(mock.stats.petRemarks?.length ?? 0, 0, 'Vor der Freigabe ging etwas ans Modell');

  // "Show an area": the pet's monitor is covered by the picker, the marked part comes back.
  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const pet = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(pet);
  await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000 });
  const targets = await invoke('get_pet_look_targets');
  // A Wayland session cannot place a window over a monitor: nothing is offered there.
  assert.equal(targets.area, process.platform !== 'linux' || !process.env.WAYLAND_DISPLAY);
  let marked = null;
  if (targets.area) {
    await browser.execute(() => {
      // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
      const tauri = window.__TAURI_INTERNALS__;
      return tauri.invoke('plugin:event|listen', {
        event: 'pet:picked',
        target: { kind: 'AnyLabel', label: 'desktop_pet' },
        handler: tauri.transformCallback((event) => {
          window.pickedArea = event.payload;
        }),
      });
    });
    // The picker speaks the app's language although the pet tells it nothing.
    await invoke('save_settings', { settings: { ...(await invoke('load_settings')), app_language: 'en' } });
    const [x, y] = await invoke('open_pet_picker');
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 3, { timeout: 20_000 });
    const picker = (await browser.getWindowHandles()).find((handle) => handle !== main && handle !== pet);
    await browser.switchToWindow(picker);
    await browser.$('[data-pet-picker]').waitForExist({ timeout: 20_000 });
    await browser.waitUntil(async () => (await browser.$('[data-pet-picker]').getAttribute('aria-label')) === LABEL_EN, { timeout: 10_000, timeoutMsg: 'Auswahlfenster nicht in der Sprache der App' });
    const size = await browser.execute(() => ({ w: window.innerWidth, h: window.innerHeight }));
    await browser.execute(() => {
      const surface = document.querySelector('[data-pet-picker]');
      // A made-up pointer cannot be captured.
      surface.setPointerCapture = () => {};
      const at = (type, fx, fy) => surface.dispatchEvent(new PointerEvent(type, {
        bubbles: true, button: 0, clientX: window.innerWidth * fx, clientY: window.innerHeight * fy,
      }));
      at('pointerdown', 0.75, 0.25);
      at('pointermove', 0.5, 0.4);
      at('pointerup', 0.25, 0.5);
    });
    await browser.switchToWindow(pet);
    await browser.waitUntil(async () => browser.execute(() => !!window.pickedArea), { timeout: 10_000, timeoutMsg: 'Kein Bereich zurückgekommen' });
    const area = await browser.execute(() => window.pickedArea);
    for (const [key, value] of Object.entries({ x: 0.25, y: 0.25, width: 0.5, height: 0.25 })) {
      assert.ok(Math.abs(area[key] - value) < 0.01, `${key}: ${area[key]}`);
    }
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 10_000, timeoutMsg: 'Auswahlfenster bleibt offen' });
    marked = { x, y, area, size };
  }
  await browser.switchToWindow(main);
  await invoke('save_settings', { settings });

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

  // Of the area marked above only that part arrives.
  if (marked) {
    const { x, y, area, size } = marked;
    const part = await invoke('request_tool_call', { toolName: 'take_screenshot', arguments: { monitor: { x, y }, region: area } });
    assert.equal((await invoke('resolve_tool_call', { callId: part.id, approved: true, forSession: false })).success, true);
    assert.ok((await remark(part.id, 'custom')).text?.length > 0);
    const partUrl = mock.stats.petRemarks.at(-1).find((m) => m.role === 'user').content.find((p) => p.type === 'image_url').image_url.url;
    const shown = await browser.execute(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth / img.naturalHeight;
    }, partUrl);
    assert.ok(Math.abs(shown - (size.w / size.h) * 2) < 0.05, `Seitenverhältnis ${shown} statt ${(size.w / size.h) * 2}`);
  }

  // Brought up for the approval, the main window steps aside for the picture and then lies behind
  // the others again instead of covering what the next look shows.
  await invoke('show_main_for_consent');
  const aside = await invoke('request_tool_call', { toolName: 'take_screenshot', arguments: {} });
  assert.equal((await invoke('resolve_tool_call', { callId: aside.id, approved: true, forSession: false })).success, true);
  assert.equal(await invoke('plugin:window|is_visible', { label: 'main' }), true, 'Hauptfenster ist nach dem Blick weg');
  // (Xvfb has no window manager that could minimize it.)
  if (process.platform === 'win32') assert.equal(await invoke('plugin:window|is_focused', { label: 'main' }), false, 'Hauptfenster bleibt nach dem Blick vorn');

  console.log('Pet-Bildschirmblick: Bild erst nach Freigabe, einmalig, nur an sehende Modelle.');
} finally {
  await close();
}
