// Inochi2D puppets: import an .inp, show it in the chat (own WebGL renderer), the setting is kept,
// the avatar library lists it with a preview picture, it can be given to a character, renamed and
// removed into the trash, its own animations play and its controls can be set by hand. The catalog lists the official example models (not downloaded here).
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';
import { makeInp } from './tools/make-inp.mjs';

// The data repository lists one more puppet than the shipped registry (only listed, not loaded here).
const registry = JSON.parse(readFileSync(new URL('../presets/inochi2d_registry.json', import.meta.url), 'utf8'));
registry.version += 1;
registry.puppets.push({
  id: 'Hubpuppe.inp', name: 'Hubpuppe', author: 'OtakuSoul', license: 'CC0', url: 'https://example.org/Hubpuppe.inp',
  sha256: 'a'.repeat(64), size_bytes: 2_097_152, nsfw: false, description: { de: 'Aus dem Hub', en: 'From the hub' },
});
registry.puppets.push({
  id: 'Nachts.inp', name: 'Nachts', url: 'https://example.org/Nachts.inp', sha256: 'b'.repeat(64), size_bytes: 1, nsfw: true,
});
const { browser, home, close } = await launch({ avatar_mode: '2d' }, { hubFiles: { 'inochi2d_registry.json': registry } });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

/** Share of drawn (not transparent) pixels in the viewer's canvas, read in the same frame. */
const coverage = (selector) =>
  browser.execute((sel) => {
    const canvas = document.querySelector(sel);
    if (!canvas) return -1;
    let share = -1;
    const done = (source) => {
      const probe = document.createElement('canvas');
      probe.width = 128;
      probe.height = 128;
      const ctx = probe.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, 128, 128);
      const data = ctx.getImageData(0, 0, 128, 128).data;
      let visible = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 16) visible += 1;
      share = visible / (128 * 128);
    };
    canvas.dispatchEvent(new CustomEvent('otakusoul-avatar-snapshot', { detail: { done } }));
    return share;
  }, selector);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.setWindowSize(1400, 900);
  const shippedModels = await invoke('scan_inochi2d_models');

  const file = path.join(home, 'Testpuppe.inp');
  writeFileSync(file, makeInp());
  const model = await invoke('import_inochi2d_model', { sourcePath: file });
  assert.equal(model.name, 'Testpuppe', 'Name aus dem Puppen-Kopf');
  assert.ok(model.removable && model.model_path.includes(`${path.sep}inochi2d${path.sep}`));
  const refused = await browser.execute(
    // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
    (src) => window.__TAURI_INTERNALS__.invoke('import_inochi2d_model', { sourcePath: src }).then(() => null, (e) => String(e)),
    path.join(home, 'config', 'settings.json'),
  );
  assert.ok(refused?.includes('backend.inochi2d.unsupportedFormat'), `Andere Dateien nicht abgelehnt: ${refused}`);
  // Registry from the data repository (newer than the shipped one); adult entries stay hidden.
  let catalog = [];
  await browser.waitUntil(async () => {
    catalog = await invoke('get_inochi2d_catalog', { lang: 'de' });
    return catalog.length === 3;
  }, { timeout: 15_000, timeoutMsg: `Registry aus dem Hub fehlt: ${JSON.stringify(catalog.map((c) => c.name))}` });
  assert.deepEqual(catalog.map((c) => c.name), ['Aka', 'Midori', 'Hubpuppe']);
  assert.equal(catalog[2].description, 'Aus dem Hub');
  assert.ok(catalog.every((c) => c.sha256.length === 64));
  for (const entry of catalog) {
    assert.equal(entry.is_installed, shippedModels.some((m) => path.basename(m.model_path) === entry.id));
  }
  const initialSettings = await invoke('load_settings');
  await invoke('save_settings', { settings: { ...initialSettings, active_inochi2d_path: model.model_path } });

  // Chat: switch the avatar to Inochi2D (the list is read again at the switch's first use).
  await browser.refresh();
  await browser.pause(1000);
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await browser.$('button[aria-label^="Avatar-Darstellung"]').waitForClickable({ timeout: 10_000 });
  await browser.$('button[aria-label^="Avatar-Darstellung"]').click();
  await browser.$('[data-menu-item="avatar-mode-inochi2d"]').waitForClickable({ timeout: 5000 });
  await browser.$('[data-menu-item="avatar-mode-inochi2d"]').click();
  const viewer = await browser.$('[data-inochi2d-viewer]');
  await browser.waitUntil(async () => (await viewer.getAttribute('data-inochi2d-viewer')) !== 'loading', { timeout: 30_000, timeoutMsg: 'Puppe lädt nicht' });
  assert.equal(await viewer.getAttribute('data-inochi2d-viewer'), 'ready', await browser.$('[data-inochi2d-viewer] .text-rose-300').getText().catch(() => 'Fehler'));
  const drawn = await coverage('[data-inochi2d-viewer] canvas');
  assert.ok(drawn > 0.02, `Puppe nicht gezeichnet (${drawn})`);
  await browser.pause(500);
  await browser.saveScreenshot(path.join(screenshotDir, '110-inochi2d-chat.png'));
  // Own animations: the menu plays one, a mood holds its clip.
  assert.equal(await viewer.getAttribute('data-inochi2d-clips'), '2', 'Eigene Animationen (ohne Idle) fehlen');
  await browser.$('button[aria-label="Animationen der Puppe"]').click();
  await browser.$('[role="menu"]').$('button*=Wink L').click();
  await browser.waitUntil(async () => (await viewer.getAttribute('data-inochi2d-playing')) === 'Wink_L', { timeout: 3000, timeoutMsg: 'Animation startet nicht' });
  // A card naming a puppet that is not here yet offers to load it from the registry.
  const activeId = (await invoke('load_settings')).active_character_id;
  const ownCard = (await invoke('scan_characters')).find((c) => c.id === activeId);
  assert.ok(ownCard, 'Aktive Figur fehlt');
  {
    ownCard.card.data.extensions = { ...ownCard.card.data.extensions, custom_inochi2d: 'Hubpuppe.inp' };
    await invoke('save_character_card', { profile: ownCard });
    await browser.refresh();
    await browser.pause(1000);
    await browser.$('[data-missing-puppet="Hubpuppe.inp"]').waitForDisplayed({ timeout: 30_000, timeoutMsg: 'Hinweis auf fehlende Puppe fehlt' });
    assert.match(await browser.$('[data-missing-puppet]').getText(), /Hubpuppe/);
    // Meanwhile the default puppet shows.
    await browser.$('[data-inochi2d-viewer="ready"]').waitForExist({ timeout: 30_000 });
    ownCard.card.data.extensions = { ...ownCard.card.data.extensions, custom_inochi2d: undefined };
    await invoke('save_character_card', { profile: ownCard });
  }
  const settings = await invoke('load_settings');
  assert.equal(settings.avatar_mode, 'inochi2d');
  assert.equal(settings.active_inochi2d_path, model.model_path);

  // Avatar library: filter, preview picture, give to a character.
  await browser.$('button=Einstellungen').click();
  await browser.$('#settings-tab-general').click();
  await browser.$('[data-open-avatar-manager]').waitForDisplayed({ timeout: 10_000 });
  await browser.$('[data-open-avatar-manager]').click();
  await browser.$('[data-avatar-manager]').waitForDisplayed({ timeout: 10_000 });
  await browser.$('[data-inochi2d-catalog]').waitForDisplayed({ timeout: 5000, timeoutMsg: 'Beispielmodelle fehlen' });
  await browser.$('[role="radio"][data-radio-value="inochi2d"]').click();
  await browser.waitUntil(async () => (await browser.$$('[data-avatar-card]')).length === shippedModels.length + 1, { timeout: 3000, timeoutMsg: 'Filter Inochi2D' });
  const card = await browser.$('[data-avatar-card="inochi2d"][data-avatar-name="Testpuppe"]');
  await card.click();
  await browser.$('[data-avatar-preview="inochi2d"] canvas').waitForExist({ timeout: 20_000, timeoutMsg: 'Keine Vorschau' });
  await card.$('[data-avatar-thumbnail]').waitForExist({ timeout: 30_000, timeoutMsg: 'Kein Vorschaubild' });
  const thumbs = path.join(home, 'data', 'avatar_thumbs');
  assert.ok(existsSync(thumbs) && readdirSync(thumbs).some((f) => f.startsWith('inochi2d-')), 'Vorschaubild nicht gespeichert');

  const [row] = await browser.$$('[data-avatar-character]');
  const name = (await browser.execute((el) => el.querySelector('span.truncate').textContent, row)).trim();
  await row.$('input[type="checkbox"]').click();
  const usesModel = async () => (await invoke('scan_characters')).find((c) => c.card.data.name === name)?.card.data.extensions?.custom_inochi2d;
  await browser.waitUntil(async () => (await usesModel()) === model.id, { timeout: 10_000, timeoutMsg: 'Zuweisung nicht in der Karte' });
  await browser.saveScreenshot(path.join(screenshotDir, '111-inochi2d-manager.png'));
  await row.$('input[type="checkbox"]').click();
  await browser.waitUntil(async () => !(await usesModel()), { timeout: 10_000, timeoutMsg: 'Zuweisung nicht entfernt' });

  // Puppet settings: switch the mouth off by hand, saved per puppet, then back to automatic.
  assert.equal((await browser.$$('[data-inochi2d-mapping]')).length, 1, 'Puppen-Einstellungen nach Zuweisung vervielfacht');
  await browser.$('[data-inochi2d-mapping] > summary').click();
  const mouthSelect = await browser.$('[data-inochi2d-channel="mouthOpen"] select');
  await mouthSelect.waitForDisplayed({ timeout: 20_000, timeoutMsg: 'Puppen-Einstellungen fehlen' });
  assert.match(await mouthSelect.$('option[value="auto"]').getText(), /Mouth:: Open/);
  // Toasts sit at the bottom right: bring each control to the middle first.
  const operate = async (selector, action) => {
    // At the end of the list the control cannot scroll above them (smaller windows, WebKitGTK): close them.
    await browser.execute(() => {
      for (const toast of document.querySelectorAll('[role="status"], [role="alert"]')) {
        toast.querySelector('button[aria-label="Schließen"]')?.click();
      }
    });
    const el = await browser.$(selector);
    await el.scrollIntoView({ block: 'center' });
    try {
      await action(el);
    } catch (e) {
      await browser.saveScreenshot(path.join(screenshotDir, 'inochi2d-intercepted.png'));
      throw e;
    }
  };
  await operate('[data-inochi2d-channel="mouthOpen"] select', (el) => el.selectByAttribute('value', 'none'));
  await operate('[data-inochi2d-emotion="embarrassment"] select', (el) => el.selectByAttribute('value', 'none'));
  await operate('[data-inochi2d-mapping-save]', (el) => el.click());
  await browser.waitUntil(async () => {
    const m = await invoke('get_inochi2d_mapping', { modelPath: model.model_path });
    return m.channels?.mouthOpen === null && m.emotions?.embarrassment === '';
  }, { timeout: 5000, timeoutMsg: 'Puppen-Einstellungen nicht gespeichert' });
  await browser.saveScreenshot(path.join(screenshotDir, '112-inochi2d-mapping.png'));
  // The success message covers the buttons for a moment.
  await browser.$('div*=Einstellungen der Puppe gespeichert').waitForExist({ reverse: true, timeout: 15_000 });
  await operate('button=Alles automatisch', (el) => el.click());
  await browser.waitUntil(async () => Object.keys((await invoke('get_inochi2d_mapping', { modelPath: model.model_path })).channels ?? {}).length === 0, { timeout: 5000, timeoutMsg: 'Zurücksetzen nicht gespeichert' });

  // Own name and removal into the trash.
  await invoke('rename_avatar', { kind: 'inochi2d', path: model.model_path, name: 'Puppe Eins' });
  assert.equal((await invoke('scan_inochi2d_models')).find((m) => m.model_path === model.model_path)?.name, 'Puppe Eins');
  await invoke('delete_avatar', { kind: 'inochi2d', path: model.model_path });
  assert.equal((await invoke('scan_inochi2d_models')).length, shippedModels.length);
  assert.ok(readdirSync(path.join(home, 'data', '.trash', 'avatars')).some((f) => f.endsWith('Testpuppe.inp')), 'nicht im Papierkorb');

  console.log(`Inochi2D: Import, Anzeige im Chat (${Math.round(drawn * 100)} % gezeichnet), Einstellung, Bibliothek, Vorschaubild, Zuweisung, Umbenennen und Entfernen bestanden.`);
} finally {
  await close();
}
