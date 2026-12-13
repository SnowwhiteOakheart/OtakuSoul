// Local check of the two pets together with real windows on the real desktop: pet and guest see each
// other, then go through their scenes (`petSocial.ts`); a picture of both every half second.
// Not part of `npm run e2e`; run with `node e2e/local-pet-together.mjs` after `npm run e2e:build`
// (`OTAKUSOUL_SHOTS=<folder>` for the output, `OTAKUSOUL_SECONDS` for how long, `OTAKUSOUL_SCENES=five,sit` for certain scenes one after another).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launch } from './harness.mjs';

const out = path.resolve(process.env.OTAKUSOUL_SHOTS ?? 'e2e/screenshots/together');
mkdirSync(out, { recursive: true });
const scenes = (process.env.OTAKUSOUL_SCENES ?? '').split(',').filter(Boolean);
const seconds = Number(process.env.OTAKUSOUL_SECONDS ?? 240);
const { browser, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const handles = () => browser.getWindowHandles();
try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const main = (await handles())[0];
  const characters = await invoke('scan_characters');
  const ids = [];
  for (const [i, file] of ['Hinata Sakurai', 'Seed-san'].entries()) {
    const model = await invoke('import_vrm_model', { sourcePath: path.resolve(`assets/vrm/${file}.vrm`) });
    const profile = characters[i];
    profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
    ids.push((await invoke('save_character_card', { profile })).id);
  }
  await browser.execute((id) => {
    localStorage.setItem('otakusoul.desktopPetGuestCharacter', id);
    localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ batterySaver: false, liveliness: 'lively', breakReminder: false, knocks: false }));
  }, ids[1]);
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await handles()).length === 2, { timeout: 20_000 });
  await invoke('toggle_pet_guest', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await handles()).length === 3, { timeout: 20_000 });
  const pets = (await handles()).filter((handle) => handle !== main);
  const start = Date.now();
  let shown = '';
  let n = 0;
  while (Date.now() - start < seconds * 1000) {
    const seen = [];
    for (const handle of pets) {
      await browser.switchToWindow(handle);
      seen.push(await browser.execute(async () => {
        // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
        const at = await window.__TAURI_INTERNALS__.invoke('plugin:window|outer_position', { label: new URLSearchParams(location.search).has('guest') ? 'desktop_pet_guest' : 'desktop_pet' }).catch(() => null);
        const { petPeer, petSocial, petSound } = document.documentElement.dataset;
        return { guest: location.search.includes('guest'), petPeer, petSocial, petSound, x: at?.x, y: at?.y };
      }));
    }
    const kind = seen.find((s) => s.petSocial)?.petSocial ?? '-';
    if (kind === '-' && scenes.length > 0 && seen.every((s) => s.petPeer === 'true')) {
      const mine = pets[seen.findIndex((s) => !s.guest)];
      await browser.switchToWindow(mine);
      await browser.execute((next) => {
        document.documentElement.dataset.petNextScene = next;
      }, scenes[0]);
    } else if (kind === scenes[0]) scenes.shift();
    const line = `${kind} ${JSON.stringify(seen)}`;
    if (line !== shown) console.log(((Date.now() - start) / 1000).toFixed(1), line);
    shown = line;
    if (kind !== '-') {
      n += 1;
      for (const [i, handle] of pets.entries()) {
        await browser.switchToWindow(handle);
        await browser.saveScreenshot(path.join(out, `${String(n).padStart(3, '0')}-${kind}-${seen[i].guest ? 'b' : 'a'}-${seen[i].x}_${seen[i].y}.png`));
      }
    }
    await browser.pause(400);
  }
} finally {
  await close();
}
