// Local check of the desktop pet sitting down on a window edge and getting up again, with a real
// VRM model of `assets/vrm`. The test window may not move or resize itself (only the real pet
// windows may), so the pet is told it stands on an edge (`pet:test-hang` with `onEdge`) and the
// window's sink is drawn instead: a line where the edge would be in the sunk window, along the same
// timeline (`sitTimeline.ts`, `PET_EDGE_SINK`). Then, standing there, it stamps on the edge (`kick`),
// knocks on the screen (`knock`) and
// leaves the ground as in a jump and lands (`air`); last it catches an edge and climbs up (`ledge`).
// Not part of `npm run e2e`; run with `node e2e/local-pet-edge.mjs` after `npm run e2e:build`
// (`OTAKUSOUL_AVATAR=part-of-name` for other models, `OTAKUSOUL_SHOTS=<folder>` for the output).
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { launch } from './harness.mjs';

const out = path.resolve(process.env.OTAKUSOUL_SHOTS ?? 'e2e/screenshots');
mkdirSync(out, { recursive: true });
const models = (process.env.OTAKUSOUL_AVATAR ?? 'Seed-san,Shiori Amane').split(',').map((name) => path.resolve('assets/vrm', `${name}.vrm`));

// As in `avatarViewState.ts` and `sitTimeline.ts`.
const PET_FEET_SHARE = 0.02 / 1.275;
const PET_EDGE_SINK = 0.2;
const SIT_DOWN_S = 1.2;
const STAND_UP_S = 0.9;
// As in `petPhysics.ts` and `handTimeline.ts`.
const LEDGE_GRIP = 0.12;
const CLIMB_HANG_S = 1.1;
const CLIMB_PULL_S = 0.9;
const CLIMB_TOTAL_S = CLIMB_HANG_S + CLIMB_PULL_S;
const smoothStep = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const climbLift = (t) => smoothStep((t - CLIMB_HANG_S) / CLIMB_PULL_S);
const sitCurve = (u) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const state = (model, motions = []) => ({
  characterName: 'Test', modelPath: model.path,
  emotion: 'neutral', expression: 'neutral', motions, gesture: null, appLanguage: 'de', theme: 'obsidian',
  colorMode: 'dark', thinking: false,
});
const prefs = (pose) => ({ batterySaver: false, physics: false, idleActions: false, pose, frameRate: 30, chatBubbles: false });

// `OTAKUSOUL_PACK=<folder>`: with the motion pack from that folder (VRMA files and `roles.json`).
const pack = process.env.OTAKUSOUL_PACK;
const homeFiles = pack
  ? Object.fromEntries(
      readdirSync(pack)
        .filter((file) => /\.(vrma|json)$/i.test(file) && file !== 'model_faces.json')
        .map((file) => [path.join('data', 'animations', file), readFileSync(path.join(pack, file))]),
    )
  : {};
const { browser, close } = await launch({ avatar_mode: '3d' }, { homeFiles });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const emit = (event, payload) => invoke('plugin:event|emit', { event, payload });
try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  for (const file of models) {
    const name = path.basename(file).replace(/\.[^.]+$/, '');
    const model = await invoke('import_vrm_model', { sourcePath: file });
    const motions = pack ? await invoke('scan_avatar_motions') : [];
    await browser.execute((p) => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify(p)), prefs('stand'));
    await browser.setWindowSize(300, 440);
    await browser.execute(() => window.location.assign(`${window.location.pathname}?pet=true`));
    await browser.$('[data-desktop-pet]').waitForExist({ timeout: 30_000, timeoutMsg: 'Pet-Oberfläche fehlt' });
    await browser.waitUntil(async () => {
      await emit('pet:state', state(model, motions));
      return browser.$('[data-motions]').isExisting();
    }, { timeout: 60_000, interval: 1000, timeoutMsg: `${name}: lädt nicht` });
    await emit('pet:test-hang', { onEdge: true });
    await browser.pause(3000);
    /** Draws the edge where it is in the window sunk by `sunk` (0 … 1) and takes a picture. */
    const shot = async (tag, sunk) => {
      await browser.execute((share) => {
        let line = document.getElementById('test-edge-line');
        if (!line) {
          line = document.createElement('div');
          line.id = 'test-edge-line';
          line.style.cssText = 'position:fixed;left:0;right:0;height:2px;background:#e11d48;z-index:99999;pointer-events:none';
          document.body.appendChild(line);
        }
        line.style.top = `${share * window.innerHeight}px`;
      }, 1 - PET_FEET_SHARE - PET_EDGE_SINK * sunk);
      await browser.saveScreenshot(path.join(out, `${name}-kante-${tag}.png`));
    };
    if (process.env.OTAKUSOUL_HANDS) {
      // Only the everyday poses of the hands (`OTAKUSOUL_HANDS=1` for all, or a list).
      const all = ['flinch', 'cheer', 'wave', 'chin', 'cover', 'rubEyes', 'scratch', 'hair', 'cross', 'lean', 'balance', 'sigh'];
      const kinds = process.env.OTAKUSOUL_HANDS === '1' ? all : process.env.OTAKUSOUL_HANDS.split(',');
      for (const hands of kinds) {
        await browser.pause(1500);
        await emit('pet:test-hang', { hands, side: hands === 'lean' ? 'left' : undefined });
        for (let i = 0; i < 3; i++) {
          await browser.pause(hands === 'flinch' || hands === 'cheer' ? 150 : 600);
          await browser.saveScreenshot(path.join(out, `${name}-haende-${hands}-${i}.png`));
        }
        await browser.pause(2500);
      }
      continue;
    }
    if (process.env.OTAKUSOUL_PANE) {
      // Only the things on the pane.
      for (const [pane, shots] of [['breath', 7], ['nose', 4], ['palm', 4]]) {
        await browser.pause(7500);
        await emit('pet:test-hang', { pane });
        for (let i = 0; i < shots; i++) {
          await browser.pause(450);
          await browser.saveScreenshot(path.join(out, `${name}-scheibe-${pane}-${i}.png`));
        }
        await browser.pause(5000);
      }
      continue;
    }
    await shot('steht', 0);
    for (const [pose, step, sunk] of [
      ['sit', 'setzt', (s) => sitCurve(s / SIT_DOWN_S)],
      ['stand', 'steht-auf', (s) => sitCurve(1 - s / STAND_UP_S)],
    ]) {
      await emit('pet:prefs', prefs(pose));
      const start = Date.now();
      for (let i = 0; i < 6; i++) {
        await browser.pause(100);
        await shot(`${step}-${i}`, sunk((Date.now() - start) / 1000));
      }
      await browser.pause(2000);
      await shot(`${step}-fertig`, sunk(10));
    }
    // Standing on the edge: it stamps on it (the knee up, the foot down at `KICK_HIT_S`).
    await emit('pet:test-hang', { kick: true });
    for (let i = 0; i < 8; i++) {
      await browser.pause(60);
      await shot(`tritt-${i}`, 0);
    }
    await browser.pause(1500);
    // Knocking on the screen from inside (the rings come with the knocks).
    // Not while the bubble of the stamp is still up (it is talking then).
    await browser.pause(7000);
    await emit('pet:test-hang', { knock: true });
    for (let i = 0; i < 12; i++) {
      await browser.pause(120);
      await shot(`klopft-${String(i).padStart(2, '0')}`, 0);
    }
    await browser.pause(2500);
    // A jump without the physics: in the air (knees up, arms out), then the landing.
    await emit('pet:test-hang', { air: true });
    for (let i = 0; i < 4; i++) {
      await browser.pause(120);
      await shot(`luft-${i}`, 0);
    }
    await emit('pet:test-hang', { air: false });
    for (let i = 0; i < 6; i++) {
      await browser.pause(40);
      await shot(`landet-${i}`, 0);
    }
    // Caught a window's edge falling: hangs, then pulls itself up (the window rises meanwhile:
    // the edge goes from the hands down to the feet, `LEDGE_GRIP`, `climbLift`).
    await browser.pause(1000);
    await emit('pet:test-hang', { ledge: true });
    const caught = Date.now();
    for (let i = 0; i < 10; i++) {
      await browser.pause(140);
      const t = (Date.now() - caught) / 1000;
      await shot(`klettert-${i}`, (1 - LEDGE_GRIP - (1 - LEDGE_GRIP) * climbLift(t) - PET_FEET_SHARE) / PET_EDGE_SINK);
    }
    await browser.pause(Math.max(0, CLIMB_TOTAL_S * 1000 - (Date.now() - caught)));
    await emit('pet:test-hang', { ledge: false });
    await browser.pause(300);
    await shot('oben', 0);
    console.log(`${name}: fertig`);
  }
} finally {
  await close();
}
