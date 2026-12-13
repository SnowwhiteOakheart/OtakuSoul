// Who a character is as a desktop pet: read from its text while its card says nothing, set in the
// character editor, kept with the card and shown by the pet itself.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const { active_character_id: charId } = await invoke('load_settings');
  const card = async () => (await invoke('scan_characters')).find((c) => c.id === charId);
  const before = await card();
  const { otakusoul_pet: shipped, ...extensions } = before.card.data.extensions;
  assert.ok(shipped?.nature, 'mitgelieferte Figur ohne Wesen');
  const data = { ...before.card.data, personality: 'schüchtern, zurückhaltend', description: 'Eine Figur.', tags: [], extensions: { ...extensions, otakusoul_i18n: undefined } };
  await invoke('save_character_card', { profile: { ...before, card: { ...before.card, data } } });
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  // The editor says what it reads from the text, and takes the user's word instead.
  await browser.$('button=Charaktere').click();
  const edit = await browser.$(`[aria-label="„${before.card.data.name}“ bearbeiten"]`);
  await edit.waitForExist({ timeout: 10_000 });
  await browser.execute((el) => el.click(), edit);
  const main = await browser.$('select[data-pet-nature="main"]');
  await main.waitForExist({ timeout: 10_000 });
  await main.scrollIntoView();
  assert.match(await main.$('option[value=""]').getText(), /Automatisch \(schüchtern\)/);
  const also = await browser.$('select[data-pet-nature="also"]');
  assert.equal(await also.isEnabled(), false);
  await main.selectByAttribute('value', 'playful');
  await also.selectByAttribute('value', 'curious');
  await browser.$('select[data-pet-food="favorite"]').selectByAttribute('value', 'tea');
  assert.equal(await browser.$('select[data-pet-food="disliked"] option[value="tea"]').isExisting(), false, 'Lieblingsessen zugleich ungeliebt');
  await browser.saveScreenshot(path.join(screenshotDir, '123-pet-wesen-editor.png'));
  await browser.execute((el) => el.click(), await browser.$('//button[normalize-space()="Charakter speichern"]'));
  // Under the same id: chats and the pet's bond hang on it.
  await browser.waitUntil(async () => !!(await card())?.card.data.extensions.otakusoul_pet, { timeout: 10_000, timeoutMsg: 'Wesen nicht gespeichert' });
  assert.deepEqual((await card()).card.data.extensions.otakusoul_pet, { nature: { playful: 70, curious: 30 }, favorite: 'tea' });

  // The pet is that character.
  const [window] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  await browser.switchToWindow((await browser.getWindowHandles()).find((handle) => handle !== window));
  await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
  const onRing = (label) =>
    browser.waitUntil(
      () =>
        browser.execute((name) => {
          const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === name);
          item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          return !!item;
        }, label),
      { timeout: 10_000, timeoutMsg: `„${label}“ fehlt im Ring` },
    );
  await browser.execute(() => {
    document.querySelector('canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
  });
  await onRing('Schauen & Status');
  await onRing('Status anzeigen');
  const nature = await browser.$('[data-pet-nature]');
  await nature.waitForExist({ timeout: 10_000 });
  assert.equal(await nature.getText(), 'verspielt, etwas neugierig');
  await browser.saveScreenshot(path.join(screenshotDir, '123-pet-wesen-status.png'));
  console.log('Pet-Wesen: aus dem Text gelesen, im Editor gesetzt, vom Pet gezeigt.');
} finally {
  await close();
}
