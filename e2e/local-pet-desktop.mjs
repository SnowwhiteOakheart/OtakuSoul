// Local check of the desktop pet on the real Windows desktop: the real pet window (with physics)
// and a plain test window of `local-pet-desktop-helper.ps1`. The pet falls onto the test window,
// the test window is nudged (and refused while maximised), the program in front is noted for the
// ignore list, an input changes the input stamp, and last the pet catches the test window's edge
// falling and climbs up. Last the game mode: stepping back in fullscreen, the shortcut calling it
// in (also after a short look away) and sending it off. Pictures of the desktop around the pet go
// to `OTAKUSOUL_SHOTS`.
// Windows only, not part of `npm run e2e` (it opens windows over the desktop); run with
// `node e2e/local-pet-desktop.mjs` after `npm run e2e:build`. With `OTAKUSOUL_PLANS=1` only the
// pet's own plans: left alone on the floor it must get onto a window by itself and down again.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { launch } from './harness.mjs';

if (process.platform !== 'win32') {
  console.log('Nur unter Windows.');
  process.exit(0);
}
// The pet must be above the other windows (a background run puts it at the bottom).
process.env.OTAKUSOUL_E2E_FOREGROUND = '1';
const out = path.resolve(process.env.OTAKUSOUL_SHOTS ?? 'e2e/screenshots');
mkdirSync(out, { recursive: true });

// The helper: one command per line, one JSON answer per line.
const helper = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('e2e/local-pet-desktop-helper.ps1')], {
  stdio: ['pipe', 'pipe', 'inherit'],
});
const lines = createInterface({ input: helper.stdout });
const waiting = [];
lines.on('line', (line) => {
  if (!line.startsWith('{')) return;
  waiting.shift()?.(JSON.parse(line));
});
const ask = (command) =>
  new Promise((resolve) => {
    waiting.push(resolve);
    helper.stdin.write(`${command}\n`);
  });
await new Promise((resolve) => waiting.push(resolve));

const results = [];
const check = (name, ok, detail) => {
  results.push(`${ok ? '✓' : '✗'} ${name}: ${detail}`);
  console.log(results.at(-1));
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const { browser, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
parts: try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const main = (await browser.getWindowHandles())[0];
  const model = await invoke('import_vrm_model', { sourcePath: path.resolve('assets/vrm/Seed-san.vrm') });
  const settings = await invoke('load_settings');
  const characters = await invoke('scan_characters');
  const profile = characters.find((c) => c.id === settings.active_character_id) ?? characters[0];
  profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
  await invoke('save_character_card', { profile });
  // `OTAKUSOUL_GODOT_FIGURE=1`: the same with the figure Godot draws.
  await browser.execute((godot) => {
    const prefs = { physics: true, idleActions: false, nudgeWindows: true, rideWindows: true, frameRate: 30, chatBubbles: false, godotFigure: godot };
    localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify(prefs));
  }, process.env.OTAKUSOUL_GODOT_FIGURE === '1');
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  const { id, frame: form, area } = await ask('where');
  /** Opens the pet with its top-left corner at (x, y) physical px and waits for the figure. */
  const openPet = async (x, y) => {
    await browser.switchToWindow(main);
    await invoke('toggle_desktop_pet', { enable: true, placement: { x, y, width: 300, height: 440 } });
    let pet = null;
    await browser.waitUntil(async () => {
      for (const handle of await browser.getWindowHandles()) {
        if (handle === main) continue;
        await browser.switchToWindow(handle);
        if ((await browser.getUrl()).includes('pet=true')) pet = handle;
      }
      await browser.switchToWindow(main);
      return pet !== null;
    }, { timeout: 30_000, interval: 300, timeoutMsg: 'Pet-Fenster öffnet nicht' });
    await browser.switchToWindow(pet);
    await browser.$('[data-motions]').waitForExist({ timeout: 60_000, timeoutMsg: 'Pet zeigt kein 3D-Modell' });
    await browser.switchToWindow(main);
    return pet;
  };
  const closePet = async () => {
    await invoke('toggle_desktop_pet', { enable: false, placement: null });
    await pause(1000);
  };
  /** The pet window's frame now (physical px), asked from the main window. */
  const petNow = async () => {
    try {
      const at = await invoke('plugin:window|outer_position', { label: 'desktop_pet' });
      const size = await invoke('plugin:window|outer_size', { label: 'desktop_pet' });
      return { left: at.x, top: at.y, right: at.x + size.width, bottom: at.y + size.height };
    } catch {
      return null;
    }
  };
  /** A picture of the desktop around the test window's left part and the pet. */
  const shot = async (tag) => {
    const pet = await petNow();
    const left = Math.max(area.left, (pet?.left ?? form.left) - 120);
    const top = Math.max(area.top, Math.min(pet?.top ?? form.top, form.top) - 60);
    const width = Math.min(area.right - left, (pet ? pet.right - pet.left : 400) + 240);
    const height = Math.min(area.bottom - top, form.top - top + 160);
    await ask(`shot ${left} ${top} ${width} ${height} ${path.join(out, `desktop-${tag}.png`)}`);
  };

  if (process.env.OTAKUSOUL_PLANS) {
    await browser.execute(() => {
      const prefs = { batterySaver: false, physics: true, idleActions: true, liveliness: 'lively', rideWindows: true, frameRate: 30, chatBubbles: false, chasePointer: false };
      localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify(prefs));
    });
    const started = Date.now();
    let shots = 0;
    const ground = area.bottom;
    /**
     * Opens the pet at (x, y) and watches it until it rests where `there` says. Without the pointer
     * moving it dozes off after a while (at night sooner): opened anew, it is awake again.
     */
    const watch = async (x, y, there) => {
      for (let round = 0; round < 5; round++) {
        const handle = await openPet(x, y);
        // Always the afternoon: at night it prefers a cosy spot and dozes off sooner.
        await browser.switchToWindow(handle);
        await browser.execute(() => {
          // oxlint-disable-next-line no-extend-native -- only in this disposable test window
          Date.prototype.getHours = () => 15;
        });
        await browser.switchToWindow(main);
        await pause(3000);
        let last = null;
        for (const until = Date.now() + 170_000; Date.now() < until; ) {
          await pause(300);
          const pet = await petNow();
          if (!pet) continue;
          const up = ground - pet.bottom;
          if (last !== null && Math.abs(up - last) > 3) {
            console.log(`${Math.round((Date.now() - started) / 1000)}s x=${pet.left} Höhe=${up}`);
            await shot(`plan-${String(++shots).padStart(3, '0')}`);
          } else if (last !== null && there(up)) {
            await closePet();
            return true;
          }
          last = up;
        }
        console.log('– neu geöffnet –');
        await closePet();
      }
      return false;
    };
    const up = await watch(form.left - 260, ground - 600, (height) => height > 80);
    const down = await watch(form.left + 120, form.top - 600, (height) => Math.abs(height) <= 3);
    check('Steigt von selbst auf ein Fenster', up, up ? 'ja' : 'nein');
    check('Kommt von selbst wieder herunter', down, down ? 'ja' : 'nein');
    break parts;
  }

  // 1. Falling onto the test window: the feet end on its top edge.
  const startX = form.left + 120;
  await openPet(startX, area.top + 10);
  const first = await petNow();
  const height = first.bottom - first.top;
  for (let i = 0; i < 8; i++) {
    await pause(500);
    await shot(`faellt-${i}`);
  }
  const landed = await petNow();
  const feet = landed.bottom - height * (0.02 / 1.275);
  check('Landet auf dem Testfenster', Math.abs(feet - form.top) < height * 0.06, `Füße bei ${Math.round(feet)}, Kante bei ${form.top}`);

  // 2. Nudging the window it stands on: the window moves, the pet rides along.
  const moved = await invoke('nudge_pet_window', { id, dx: 40 });
  await pause(1200);
  const after = (await ask('where')).frame;
  const petAfter = await petNow();
  check('Fenster anschubsen', moved === true && after.left === form.left + 40, `Antwort ${moved}, Fenster ${form.left} → ${after.left}`);
  check('Pet fährt mit', Math.abs(petAfter.left - landed.left - 40) <= 4, `Pet ${landed.left} → ${petAfter.left}`);
  await shot('angeschubst');
  await invoke('nudge_pet_window', { id, dx: -40 });
  // Maximised: refused.
  await ask('max');
  await pause(600);
  const refused = await invoke('nudge_pet_window', { id, dx: 40 });
  check('Maximiert nicht anschubsen', refused === false, `Antwort ${refused}`);
  await ask('normal');
  await pause(1500);

  // 3. The program in front is noted for the ignore list.
  await ask('front');
  await pause(1500);
  const lastApp = await invoke('get_pet_last_app');
  check('Programm vorne erkannt', /powershell/i.test(lastApp), `„${lastApp}“`);

  // 4. An input changes the stamp (break reminder, welcome).
  const before = await invoke('pet_input_stamp');
  await pause(300);
  await ask('wiggle');
  await pause(300);
  const stamp = await invoke('pet_input_stamp');
  check('Eingabe-Stempel', before !== null && stamp !== before, `${before} → ${stamp}`);
  await closePet();

  // 5. Falling with the feet already below the edge: the hands catch it, it climbs up.
  // The hands must reach the edge before the feet reach the floor: the test window goes higher.
  const { frame: now } = await ask(`top ${area.bottom - Math.round(height * 1.15)}`);
  await openPet(now.left + 120, now.top - Math.round(height * 0.2));
  for (let i = 0; i < 14; i++) {
    await shot(`klettert-${String(i).padStart(2, '0')}`);
    await pause(250);
  }
  await pause(1500);
  const up = await petNow();
  const upFeet = up.bottom - height * (0.02 / 1.275);
  check('Klettert auf die Kante', Math.abs(upFeet - now.top) < height * 0.06, `Füße bei ${Math.round(upFeet)}, Kante bei ${now.top}`);
  await shot('oben');
  await closePet();

  // 6. Game mode: over a fullscreen window the pet steps back; the shortcut calls it there (it
  // greets the game) and sends it away again; after the game it is back.
  await browser.execute(() => {
    const key = 'otakusoul.desktopPetPrefs';
    const prefs = JSON.parse(localStorage.getItem(key) ?? '{}');
    localStorage.setItem(key, JSON.stringify({ ...prefs, chatBubbles: true, hideInFullscreen: true }));
  });
  const pet = await openPet(now.left + 120, now.top - height);
  await pause(1500);
  /** Whether the pet steps back now, and the text it shows. */
  const petState = async () => {
    await browser.switchToWindow(pet);
    const away = await browser.$('[data-pet-away]').isExisting();
    const text = await browser.execute(() => document.body.innerText);
    await browser.switchToWindow(main);
    return { away, text };
  };
  await ask('full');
  await ask('front');
  await pause(1500);
  check('Tritt im Vollbild zurück', (await petState()).away, 'Pet ausgeblendet');
  await ask('hotkey');
  await pause(2000);
  const called = await petState();
  const hello = called.text.split(/\r?\n/).find((line) => /Glück|Zeig|ruhig/.test(line)) ?? '';
  check('Kürzel holt es ins Spiel', !called.away && hello !== '', `sichtbar ${!called.away}, sagt „${hello}“`);
  const game = await petNow();
  await ask(`shot ${Math.max(area.left, game.left - 200)} ${Math.max(area.top, game.top - 40)} ${game.right - game.left + 400} ${game.bottom - game.top + 80} ${path.join(out, 'desktop-spiel.png')}`);
  // A look at the desktop (start menu, another window) and back: the pet stays called.
  await ask('unfull');
  await pause(1500);
  await ask('full');
  await ask('front');
  await pause(2000);
  check('Bleibt nach kurzem Wegsehen', !(await petState()).away, 'Pet sichtbar');
  await ask('hotkey');
  await pause(1500);
  check('Kürzel schickt es wieder weg', (await petState()).away, 'Pet ausgeblendet');
  await ask('unfull');
  await pause(2000);
  check('Nach dem Spiel wieder da', !(await petState()).away, 'Pet sichtbar');
  await closePet();
} finally {
  await close();
  helper.stdin.write('quit\n');
  setTimeout(() => helper.kill(), 2000).unref();
}
console.log(`\n${results.join('\n')}`);
process.exit(results.some((r) => r.startsWith('✗')) ? 1 : 0);
