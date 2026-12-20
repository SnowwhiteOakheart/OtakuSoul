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
  const openHub = async () => {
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
  };
  await openHub();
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
  // Off again with one click, at once in the preview.
  const previewWears = () => browser.execute(() => document.querySelector('[data-avatar-detail] [data-accessories]')?.getAttribute('data-accessories') ?? null);
  await clickWhenThere('[data-avatar-accessories-off]');
  await browser.waitUntil(async () => (await previewWears()) === '', { timeout: 10_000, timeoutMsg: 'Heiligenschein geht im Manager nicht ab' });
  assert.equal(await browser.$('[data-avatar-accessories-off]').isExisting(), false, 'Ablegen angeboten, obwohl nichts getragen wird');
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
  // The real way: put on in the hub, taken off at the pet (right click, "Figur & Größe").
  await browser.setWindowSize(1300, 900);
  await browser.execute(() => {
    localStorage.removeItem('otakusoul.desktopPetAccessories');
    // A fullscreen program on this computer must not send the pet away.
    localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ hideInFullscreen: false }));
    window.location.assign(window.location.pathname);
  });
  await browser.$('button=Hub').waitForExist({ timeout: 30_000 });
  await openHub();
  const wear = '[data-accessory="witch-hat"] [data-accessory-wear]';
  await clickWhenThere(wear);
  await browser.$(`${wear}[data-accessory-wear="on"]`).waitForExist({ timeout: 5000, timeoutMsg: 'Hub zeigt den Hexenhut nicht als getragen' });
  await (await browser.$(wear)).scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '143-hub-accessory-worn.png'));
  const [main] = await browser.getWindowHandles();
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  const petWindow = (await browser.getWindowHandles()).find((handle) => handle !== main);
  await browser.switchToWindow(petWindow);
  const petWears = (wanted) => browser.execute((id) => document.querySelector('[data-accessories]')?.getAttribute('data-accessories') === id, wanted);
  await browser.waitUntil(() => petWears('witch-hat'), { timeout: 60_000, interval: 500, timeoutMsg: 'Pet trägt den Hexenhut nicht' });
  const ring = (label) =>
    browser.execute((text) => {
      const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === text);
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return !!item;
    }, label);
  // A real click anywhere closes the ring (someone working here): then it is opened again. Open
  // without the entry is a failure.
  const openFigure = () =>
    browser.waitUntil(
      async () => {
        if (await ring('Figur & Größe')) return true;
        await browser.execute(() => {
          if (!document.querySelector('[data-pet-radial]')) {
            document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
          }
        });
        return false;
      },
      { timeout: 20_000, interval: 500, timeoutMsg: '„Figur & Größe“ fehlt im Ring' },
    );
  let undressed = false;
  for (let attempt = 1; attempt <= 4 && !undressed; attempt += 1) {
    await openFigure();
    await browser.pause(600);
    await browser.saveScreenshot(path.join(screenshotDir, '144-pet-ring-accessories.png'));
    undressed = await ring('Zubehör ablegen');
    if (undressed) break;
    const labels = await browser.execute(() => [...document.querySelectorAll('[data-pet-radial] [aria-label]')].map((el) => el.getAttribute('aria-label')));
    assert.equal(labels.length, 0, `„Zubehör ablegen“ fehlt im offenen Ring: ${labels.join(', ')}`);
    console.log(`Ring von außen geschlossen (Versuch ${attempt})`);
  }
  assert.ok(undressed, 'Ring bleibt nicht offen');
  await browser.waitUntil(() => petWears(''), { timeout: 10_000, timeoutMsg: 'Zubehör geht am Pet nicht ab' });
  await browser.switchToWindow(main);
  await browser.$(`${wear}[data-accessory-wear="off"]`).waitForExist({ timeout: 5000, timeoutMsg: 'Hub merkt das Ablegen am Pet nicht' });

  // The crown in the ring opens the settings card, accessories on top: on and off there.
  await browser.switchToWindow(petWindow);
  const cardHat = (on) => `[data-pet-accessory="witch-hat"][aria-pressed="${on}"]`;
  for (let attempt = 1; attempt <= 4 && !(await browser.$(cardHat(false)).isExisting()); attempt += 1) {
    await openFigure();
    await browser.pause(600);
    const clicked = await ring('Zubehör');
    await browser.pause(800);
    if (clicked) assert.ok(await browser.$(cardHat(false)).isExisting(), '„Zubehör“ im Ring öffnet die Karte nicht');
    else console.log(`Ring vor „Zubehör“ geschlossen (Versuch ${attempt})`);
  }
  await jsClick(await browser.$(cardHat(false)));
  await browser.waitUntil(() => petWears('witch-hat'), { timeout: 10_000, timeoutMsg: 'Karte am Pet setzt den Hexenhut nicht auf' });
  await browser.saveScreenshot(path.join(screenshotDir, '146-pet-card-accessories.png'));
  await jsClick(await browser.$(cardHat(true)));
  await browser.waitUntil(() => petWears(''), { timeout: 10_000, timeoutMsg: 'Karte am Pet nimmt den Hexenhut nicht ab' });
  await browser.switchToWindow(main);

  // Deleted in the hub: off the pet at once.
  await clickWhenThere(wear);
  await browser.switchToWindow(petWindow);
  await browser.waitUntil(() => petWears('witch-hat'), { timeout: 10_000, timeoutMsg: 'Pet setzt den Hexenhut nicht wieder auf' });
  await browser.switchToWindow(main);
  await clickWhenThere('[data-accessory="witch-hat"] button[aria-label="„Hexenhut“ entfernen"]');
  await browser.switchToWindow(petWindow);
  await browser.waitUntil(() => petWears(''), { timeout: 10_000, timeoutMsg: 'Gelöschter Hexenhut bleibt am Pet' });
  await browser.switchToWindow(main);
  await clickWhenThere('button=Companion');
  const tab = await browser.$('[data-avatar-accessories]');
  if (!(await tab.isExisting())) await clickWhenThere('button=Desktop-Pet');
  await tab.waitForExist({ timeout: 20_000, timeoutMsg: 'Zubehör fehlt im Desktop-Pet-Tab' });
  await clickWhenThere('[data-avatar-accessories] [data-avatar-accessory="crown"]');
  await browser.waitUntil(() => petWears('crown'), { timeout: 30_000, timeoutMsg: 'Vorschau im Pet-Tab trägt die Krone nicht' });
  await tab.scrollIntoView({ block: 'center' });
  await browser.pause(400);
  await browser.saveScreenshot(path.join(screenshotDir, '145-pet-tab-accessories.png'));
  console.log('Pet-Zubehör: Katalog geladen, gespeicherte Auswahl je Figur angezogen, Bilder gespeichert.');
} finally {
  await close();
}
