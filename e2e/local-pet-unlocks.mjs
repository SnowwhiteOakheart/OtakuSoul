// Local pictures of what the bond brings the desktop pet (`petUnlocks.ts`): bow, big heart, their
// dance, tea for two and the blossom, with real VRM figures in the test window (`?pet=true`).
// Not part of `npm run e2e`; `OTAKUSOUL_AVATAR=part,part` picks the models of `assets/vrm`,
// or whole paths (glTF and MMD figures: only the blossom and the tea).
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const models = (process.env.OTAKUSOUL_AVATAR ?? 'Shiori Amane,Seed-san').split(',');
const { browser, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const emit = (event, payload) => invoke('plugin:event|emit', { event, payload });
try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await invoke('save_pet_bond', { charId: 'unlock-test', bond: JSON.stringify({ points: 1000, announced: 5, blossom: true, days: 9, day: new Date().toLocaleDateString('sv') }) });
  await browser.execute(() => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ physics: false, idleActions: false, pose: 'auto', frameRate: 30 })));
  await browser.setWindowSize(420, 620);
  for (const wanted of models) {
    const name = path.parse(wanted).name;
    const model = await invoke('import_vrm_model', { sourcePath: /\.\w+$/.test(wanted) ? path.resolve(wanted) : path.resolve('assets/vrm', `${wanted}.vrm`) });
    await browser.execute(() => window.location.assign(`${window.location.pathname}?pet=true`));
    await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000 });
    await browser.waitUntil(async () => {
      await emit('pet:state', { characterId: 'unlock-test', characterName: 'Test', modelPath: model.path, emotion: 'neutral', expression: 'neutral', motions: [], gesture: null, appLanguage: 'de', theme: 'obsidian', colorMode: 'dark', thinking: false });
      return browser.$('[data-motions]').isExisting();
    }, { timeout: 60_000, interval: 1000, timeoutMsg: `${name}: lädt nicht` });
    await browser.pause(4500);
    const shot = (tag) => browser.saveScreenshot(path.join(screenshotDir, `unlock-${name}-${tag}.png`));
    await shot('bluete');
    console.log(name, 'trägt', await browser.execute(() => document.querySelector('[data-accessories]')?.dataset.accessories ?? '?'));
    for (const [treat, at] of [['bow', [1300]], ['heart', [1500]], ['ourDance', [1500, 3400, 5500, 8500]], ['tea', [3500, 6300]]]) {
      await emit('pet:test-hang', { treat });
      let gone = 0;
      const start = Date.now();
      for (const ms of at) {
        await browser.pause(Math.max(0, ms - (Date.now() - start)));
        await shot(`${treat}-${++gone}`);
      }
      await browser.pause(treat === 'ourDance' ? 3500 : 2600);
    }
  }
} finally {
  await close();
}
