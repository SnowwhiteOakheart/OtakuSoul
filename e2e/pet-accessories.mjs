// Desktop pet wears accessories from the hub (halo, glasses …) on the head of a 3D figure: the
// downloaded files are found, the stored choice for the model is put on, they are no hideable
// part of the model, the seat can be adjusted per figure, and the pet still shows the whole
// figure. Screenshots for the eye.
//
// The accessory files come from the data repository next to this one (`../otakusoul-data`), or
// from the hub when it is not there. `PET_ACCESSORY_MODELS` (paths, ";"-separated) checks other
// figures, e.g. a VRM 0.x one.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const models = (process.env.PET_ACCESSORY_MODELS ?? path.resolve('assets/vrm/Seed-san.vrm')).split(';').filter(Boolean);
const local = path.resolve('../otakusoul-data/avatars/accessories');

const { browser, home, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const emit = (event, payload) => invoke('plugin:event|emit', { event, payload });

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  // The accessories, as the hub would load them.
  const catalog = await invoke('get_accessories', { lang: 'de' });
  assert.ok(catalog.length >= 9, 'Zubehör-Katalog fehlt');
  const target = path.join(home, 'data', 'accessories');
  mkdirSync(target, { recursive: true });
  if (existsSync(local)) {
    for (const file of readdirSync(local).filter((name) => name.endsWith('.glb'))) copyFileSync(path.join(local, file), path.join(target, file));
  } else {
    for (const item of catalog) await invoke('download_accessory', { accessoryId: item.id, lang: 'de' });
  }
  const installed = await invoke('get_accessories', { lang: 'de' });
  assert.ok(installed.every((item) => item.path), `Nicht alles Zubehör geladen: ${JSON.stringify(installed.map((i) => [i.id, !!i.path]))}`);

  // The hub shows them under avatars, loaded.
  const jsClick = (element) => browser.execute((el) => el.click(), element);
  await jsClick(await browser.$('button=Hub'));
  // The hub loads lazily: click its avatars tab until the tab is there.
  await browser.waitUntil(async () => {
    if (await browser.$('[data-hub-avatars]').isExisting()) return true;
    await browser.execute(() => {
      const tab = [...document.querySelectorAll('.hub-view button')].find((b) => b.textContent?.trim() === 'Avatare');
      tab?.click();
    });
    return false;
  }, { timeout: 30_000, interval: 500, timeoutMsg: 'Avatar-Reiter im Hub fehlt' });
  const shelf = await browser.$('[data-accessory-shelf]');
  await shelf.waitForExist({ timeout: 20_000, timeoutMsg: 'Zubehör fehlt im Hub' });
  await shelf.scrollIntoView();
  const cards = await browser.execute(() => document.querySelectorAll('[data-accessory]').length);
  assert.equal(cards, catalog.length, 'Nicht alles Zubehör im Hub');
  assert.ok((await shelf.getText()).includes('Heiligenschein'), 'Zubehör ohne deutschen Namen');
  await browser.pause(400);
  await browser.saveScreenshot(path.join(screenshotDir, '118-hub-accessories.png'));

  const imported = [];
  for (const model of models) imported.push(await invoke('import_vrm_model', { sourcePath: model }));

  // The avatar manager chooses what a model wears; its preview puts it on at once.
  const clickWhenThere = async (selector) => {
    const element = await browser.$(selector);
    await element.waitForExist({ timeout: 20_000, timeoutMsg: `${selector} fehlt` });
    await jsClick(element);
  };
  await clickWhenThere('button=Einstellungen');
  await clickWhenThere('#settings-tab-general');
  await clickWhenThere('[data-open-avatar-manager]');
  const card = await browser.$(`[data-avatar-name="${imported[0].name}"]`);
  await card.waitForExist({ timeout: 10_000, timeoutMsg: 'Modell fehlt im Manager' });
  await jsClick(card);
  const chip = await browser.$('[data-avatar-accessories] [data-avatar-accessory="halo"]');
  await chip.waitForExist({ timeout: 20_000, timeoutMsg: 'Zubehör-Auswahl fehlt im Manager' });
  await jsClick(chip);
  await browser.waitUntil(
    () => browser.execute(() => (document.querySelector('[data-avatar-detail] [data-accessories]')?.getAttribute('data-accessories') ?? '').split(' ').includes('halo')),
    { timeout: 60_000, interval: 500, timeoutMsg: 'Vorschau im Manager trägt den Heiligenschein nicht' },
  );
  await browser.pause(1000);
  await browser.saveScreenshot(path.join(screenshotDir, '118-manager-accessories.png'));
  // The seat per figure: the halo higher and bigger on this model, stored for it alone.
  const fit = await browser.$('[data-avatar-accessory-fit="halo"]');
  await fit.waitForExist({ timeout: 10_000, timeoutMsg: 'Sitz-Regler für den Heiligenschein fehlen' });
  await browser.execute((details) => {
    details.open = true;
    const set = (key, value) => {
      const input = details.querySelector(`input[data-fit="${key}"]`);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('lift', 0.4);
    set('size', 1.5);
  }, fit);
  const stored = await browser.execute(() => JSON.parse(localStorage.getItem('otakusoul.desktopPetAccessoryFit') ?? '{}'));
  const seats = Object.values(stored);
  assert.equal(seats.length, 1, `Sitz nicht für genau eine Figur gespeichert: ${JSON.stringify(stored)}`);
  assert.deepEqual(seats[0].halo, { lift: 0.4, forward: 0, size: 1.5 }, `Sitz falsch gespeichert: ${JSON.stringify(stored)}`);
  await fit.scrollIntoView();
  await browser.pause(1000);
  await browser.saveScreenshot(path.join(screenshotDir, '118-manager-accessory-fit.png'));
  const looks = [['halo', 'round-glasses'], ['cat-ears'], ['witch-hat'], ['bunny-ears'], ['crown'], ['horns', 'ribbon'], ['flower-crown']];
  // Each figure wears its look (stored per model, as the pet menu does).
  await browser.execute((key, value) => localStorage.setItem(key, value), 'otakusoul.desktopPetAccessories',
    JSON.stringify(Object.fromEntries(imported.map((m, i) => [m.path, looks[i % looks.length]]))));

  await browser.setWindowSize(300, 520);
  await browser.execute(() => window.location.assign(`${window.location.pathname}?pet=true`));
  await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000, timeoutMsg: 'Pet-Oberfläche fehlt' });
  const state = (modelPath) => ({
    characterName: 'Testfigur', modelPath, emotion: 'joy', expression: 'happy', motions: [], gesture: null,
    appLanguage: 'de', theme: 'obsidian', colorMode: 'dark', thinking: false,
  });

  for (const [index, model] of imported.entries()) {
    const wanted = looks[index % looks.length];
    await browser.waitUntil(async () => {
      await emit('pet:state', state(model.path));
      const worn = await browser.execute(() => document.querySelector('[data-accessories]')?.getAttribute('data-accessories') ?? null);
      return worn !== null && wanted.every((id) => worn.split(' ').includes(id));
    }, { timeout: 60_000, interval: 1000, timeoutMsg: `${path.basename(model.path)} trägt ${wanted.join(', ')} nicht` });
    await browser.pause(1500);
    await browser.saveScreenshot(path.join(screenshotDir, `118-pet-accessories-${index}.png`));
    // Every look once more on this figure, for the eye.
    for (const [j, look] of looks.entries()) {
      if (j === index % looks.length) continue;
      await browser.execute((key, modelPath, ids) => {
        const all = JSON.parse(localStorage.getItem(key) ?? '{}');
        all[modelPath] = ids;
        localStorage.setItem(key, JSON.stringify(all));
        // As another window (the avatar manager) would announce it: the figure follows at once.
        window.dispatchEvent(new StorageEvent('storage', { key }));
      }, 'otakusoul.desktopPetAccessories', model.path, look);
      await browser.waitUntil(async () => {
        const worn = await browser.execute(() => document.querySelector('[data-accessories]')?.getAttribute('data-accessories') ?? null);
        // Exactly the new look: what it wore before comes off.
        return worn !== null && worn.split(' ').filter(Boolean).sort().join() === [...look].sort().join();
      }, { timeout: 60_000, interval: 1000, timeoutMsg: `${look.join(', ')} nicht angezogen` });
      await browser.pause(1500);
      await browser.saveScreenshot(path.join(screenshotDir, `118-pet-accessories-${index}-${j}.png`));
    }
  }
  console.log('Pet-Zubehör: Katalog geladen, gespeicherte Auswahl je Figur angezogen, Bilder gespeichert.');
} finally {
  await close();
}
