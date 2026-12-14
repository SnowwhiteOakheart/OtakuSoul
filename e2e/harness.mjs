// Starts the debug build of the app under tauri-driver with a throwaway profile
// (OTAKUSOUL_HOME) and the mock LLM, so a test never touches the real data.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remote } from 'webdriverio';
import { startMockLlm } from './mock-llm.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Own target dir: `cargo test`/`clippy` rebuild target/debug/otakusoul without the bundled
// frontend (it would try to load the Vite dev server). With OTAKUSOUL_E2E_DEV=1 the test runs
// exactly that dev binary instead – like `npm run tauri dev`, so the Vite server must be running.
const exe = process.platform === 'win32' ? 'otakusoul.exe' : 'otakusoul';
const binary = process.env.OTAKUSOUL_E2E_DEV === '1'
  ? path.join(root, 'target', 'debug', exe)
  : path.join(root, 'target', 'e2e', 'debug', exe);
export const screenshotDir = path.join(root, 'e2e', 'screenshots');

const waitForPort = async (port, timeoutMs = 20_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const open = await new Promise((resolve) => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => (socket.end(), resolve(true)));
      socket.once('error', () => resolve(false));
    });
    if (open) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`tauri-driver did not open port ${port}`);
};

/** Settings for the fresh profile: wizard done, cloud backend pointing at the mock. */
/**
 * The app may still write its profile while shutting down; retry instead of failing. Node's own
 * retries only repeat the last step: a file written meanwhile stays (ENOTEMPTY), so start over.
 */
const removeHome = (home) => {
  for (let left = 10; ; left--) {
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      return;
    } catch (e) {
      if (left === 0) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
};

/**
 * Live2D Cubism Core for the test profiles. It is not in the repository (Live2D's license): the
 * first run loads it from Live2D into `target/e2e-cache/`, checked against the app's pinned hash.
 */
const LIVE2D_CORE_SHA256 = '25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f';
const LIVE2D_CORE_CACHE = path.join(root, 'target', 'e2e-cache', 'live2dcubismcore.min.js');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export async function live2dCoreBytes() {
  if (existsSync(LIVE2D_CORE_CACHE) && sha256(readFileSync(LIVE2D_CORE_CACHE)) === LIVE2D_CORE_SHA256) {
    return readFileSync(LIVE2D_CORE_CACHE);
  }
  const resp = await fetch('https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js');
  const bytes = Buffer.from(await resp.arrayBuffer());
  if (!resp.ok || sha256(bytes) !== LIVE2D_CORE_SHA256) throw new Error('Live2D Cubism Core: Download fehlgeschlagen oder neue Version');
  mkdirSync(path.dirname(LIVE2D_CORE_CACHE), { recursive: true });
  writeFileSync(LIVE2D_CORE_CACHE, bytes);
  return bytes;
}

/** `hubFiles`: files the mock serves as the data repository from the start (e.g. catalogs fetched at launch). */
const uiStyle = process.env.OTAKUSOUL_E2E_UI_STYLE ?? 'glow';

export async function launch(settings = {}, { hubFiles, homeFiles = {}, live2dCore = true } = {}) {
  const mock = await startMockLlm();
  if (hubFiles) mock.stats.hubFiles = hubFiles;
  const home = mkdtempSync(path.join(tmpdir(), 'otakusoul-e2e-'));
  mkdirSync(path.join(home, 'config'), { recursive: true });
  writeFileSync(
    path.join(home, 'config', 'settings.json'),
    JSON.stringify({
      onboarding_completed: true,
      app_language: 'de',
      reply_language: 'Deutsch',
      selected_backend: 'cloud',
      cloud_provider: 'custom',
      cloud_endpoint: mock.url,
      cloud_model: 'mock',
      // Stage opens the demo scene instead of the story gallery (tests of the gallery override this).
      stage_last_scene: 'default_scene',
      // Tests start in the chat; the start page has its own test.
      start_tab: 'chat',
      // The mock answers every chat with the same text: no automatic rewrite (own test: chat-repeats).
      reroll_repeats: false,
      // Glow like a fresh install; OTAKUSOUL_E2E_UI_STYLE=pop runs the suite in Pop (light).
      ui_style: uiStyle,
      color_mode: uiStyle === 'pop' ? 'light' : 'dark',
      ...settings,
    }),
  );
  // The studios' default folders are the user's real music and pictures folders: every test
  // profile gets folders of its own, so no test lists, shows or photographs the user's files.
  for (const kind of ['songs', 'images']) {
    writeFileSync(path.join(home, 'config', `${kind}.json`), JSON.stringify({ output_dir: path.join(home, `studio-${kind}`) }));
  }
  // The Live2D core as if the user had agreed already (`live2dCore: false`: the first-use prompt).
  if (live2dCore) {
    mkdirSync(path.join(home, 'data', 'runtimes', 'live2d'), { recursive: true });
    writeFileSync(path.join(home, 'data', 'runtimes', 'live2d', 'live2dcubismcore.min.js'), await live2dCoreBytes());
  }
  // Files placed before the start, relative to OTAKUSOUL_HOME (e.g. data/locales/ui/pl.json).
  for (const [file, content] of Object.entries(homeFiles)) {
    mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
    writeFileSync(path.join(home, file), content);
  }
  mkdirSync(screenshotDir, { recursive: true });

  const verboseDriver = process.env.OTAKUSOUL_E2E_VERBOSE === '1';
  const driverLogs = [];
  const pushDriverChunk = (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      const trimmed = line.trimEnd();
      if (!trimmed) continue;
      driverLogs.push(trimmed);
      if (driverLogs.length > 60) driverLogs.shift();
    }
  };
  let driverDumped = false;
  const dumpDriverLogs = (reason) => {
    if (verboseDriver || driverDumped || driverLogs.length === 0) return;
    driverDumped = true;
    console.error(`--- tauri-driver (${reason}) ---\n${driverLogs.join('\n')}\n---`);
  };

  let closing = false;
  const driver = spawn('tauri-driver', [], {
    stdio: verboseDriver ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      OTAKUSOUL_HOME: home,
      // Windows open behind the others without taking the focus; `OTAKUSOUL_E2E_FOREGROUND=1` to watch.
      OTAKUSOUL_E2E_BACKGROUND: process.env.OTAKUSOUL_E2E_FOREGROUND === '1' ? '0' : '1',
      OTAKUSOUL_HUB_BASE: mock.url.replace('/v1/chat/completions', '/hub'),
      OTAKUSOUL_NSFW_HUB_BASE: mock.url.replace('/v1/chat/completions', '/hub-nsfw'),
      // Agreeing to Live2D's license loads the core from the mock (`hubFiles['live2dcubismcore.min.js']`).
      OTAKUSOUL_LIVE2D_CORE_URL: mock.url.replace('/v1/chat/completions', '/hub/live2dcubismcore.min.js'),
      GDK_BACKEND: process.env.GDK_BACKEND ?? 'x11',
      WEBKIT_DISABLE_DMABUF_RENDERER: '1',
    },
  });
  driver.stdout?.on('data', pushDriverChunk);
  driver.stderr?.on('data', pushDriverChunk);
  driver.once('exit', (code, signal) => {
    if (!closing && code !== 0) dumpDriverLogs(`Exit ${code ?? signal ?? 'unbekannt'}`);
  });
  try {
    await waitForPort(4444);
    const browser = await remote({
      hostname: '127.0.0.1',
      port: 4444,
      logLevel: 'error',
      capabilities: { 'tauri:options': { application: binary } },
    });
    // Each run gets its own webview storage (<home>/webview): a marker from an earlier run
    // would mean localStorage is shared with other runs or the real installation.
    await browser.waitUntil(() => browser.execute(() => document.readyState === 'complete'), { timeout: 30_000 });
    if (await browser.execute(() => localStorage.getItem('otakusoul.e2eRun'))) {
      await browser.deleteSession().catch(() => {});
      throw new Error('Webview-Speicher ist nicht isoliert (Marker eines früheren Laufs gefunden)');
    }
    await browser.execute((godot) => {
      localStorage.setItem('otakusoul.e2eRun', '1');
      // Stage text appears at once: tests read it right away (the pace has its own unit test).
      localStorage.setItem('otakusoul.stageTextPace', 'instant');
      // `OTAKUSOUL_GODOT_FIGURE=1` (Windows with `tools/fetch_godot.mjs`): Godot draws the pets.
      if (godot) localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ godotFigure: true }));
    }, process.env.OTAKUSOUL_GODOT_FIGURE === '1');
    const close = async () => {
      closing = true;
      await browser.deleteSession().catch(() => {});
      driver.kill();
      await mock.close();
      removeHome(home);
    };
    return { browser, mock, home, close };
  } catch (e) {
    closing = true;
    driver.kill();
    dumpDriverLogs('Startfehler');
    await mock.close();
    removeHome(home);
    throw e;
  }
}

/**
 * The folder a studio saves to by default, asked from the system itself (not from the app):
 * Windows' known folders (they follow a OneDrive redirect), on Linux `xdg-user-dir`; when that
 * is not set up it answers with the home folder, and the app uses `~/Music` / `~/Pictures`.
 */
export function studioDefaultDir(kind) {
  let dir;
  if (process.platform === 'win32') {
    const folder = kind === 'songs' ? 'MyMusic' : 'MyPictures';
    dir = execFileSync('powershell', ['-NoProfile', '-Command', `[Environment]::GetFolderPath('${folder}')`], { encoding: 'utf8' }).trim();
  } else if (process.platform === 'linux') {
    const home = homedir();
    let xdg = '';
    try {
      xdg = execFileSync('xdg-user-dir', [kind === 'songs' ? 'MUSIC' : 'PICTURES'], { encoding: 'utf8' }).trim().replace(/\/$/, '');
    } catch {
      // Without xdg-user-dirs the app falls back to the home folder's names as well.
    }
    dir = xdg && xdg !== home ? xdg : path.join(home, kind === 'songs' ? 'Music' : 'Pictures');
  } else {
    dir = path.join(homedir(), kind === 'songs' ? 'Music' : 'Pictures');
  }
  return path.join(dir, 'OtakuSoul');
}

/** Clicks „Senden“ once it is enabled: it stays locked until the chat of the character is open. */
export async function clickSend(browser) {
  const button = await browser.$('button[aria-label="Nachricht senden"]');
  await button.waitForEnabled({ timeout: 20_000 });
  // A toast in the corner (e.g. "System-Prompt gespeichert") can cover the button for a moment.
  await button.waitForClickable({ timeout: 20_000 });
  await button.click();
}

/** The chat's menus: the "+" in the input field and "…" in the chat bar. */
export const COMPOSER_MENU = 'Anhängen, Ideen und Regie';
export const CHAT_MENU = 'Weitere Chat-Aktionen';

/** Opens a menu by its trigger's label and returns the item with the `data-menu-item` id (still open). */
export async function openMenuItem(browser, trigger, id) {
  const button = await browser.$(`button[aria-label="${trigger}"]`);
  await button.waitForExist({ timeout: 20_000, timeoutMsg: `Menü ${trigger} fehlt` });
  await browser.execute((el) => el.click(), button);
  const item = await browser.$(`[role="menu"] [data-menu-item="${id}"]`);
  await item.waitForDisplayed({ timeout: 5000, timeoutMsg: `Menüpunkt ${id} fehlt` });
  return item;
}

/** Clicks a menu item by its id once it is enabled; the menu closes with the click. */
export async function pickMenuItem(browser, trigger, id, { timeout = 20_000 } = {}) {
  await browser.waitUntil(async () => {
    const item = await openMenuItem(browser, trigger, id);
    if (await item.isEnabled()) return true;
    await browser.keys('Escape');
    await browser.pause(300);
    return false;
  }, { timeout, timeoutMsg: `Menüpunkt ${id} bleibt gesperrt` });
  await browser.execute((el) => el.click(), await browser.$(`[role="menu"] [data-menu-item="${id}"]`));
}

/** Opens the scene management of Stage: story gallery → "Szenen verwalten". */
export async function openSceneLobby(browser) {
  if (!(await browser.$('[data-story-gallery]').isExisting())) await browser.$('button=Geschichten').click();
  await browser.$('button=Szenen verwalten').click();
  await browser.$('#scene-lobby-title').waitForDisplayed({ timeout: 10_000 });
}

/**
 * Writes settings straight to the settings file and reloads the page. The app saves its own state
 * while starting (e.g. once it opened the first character), which would overwrite a write made
 * too early: wait for that, write, and write again if the app still got in between – also between
 * the check and the reload, which is why the file is read once more after it.
 */
export async function saveSettingsAndReload(browser, patch) {
  // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
  const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
  await browser.waitUntil(async () => !!(await invoke('load_settings')).active_character_id, {
    timeout: 30_000,
    timeoutMsg: 'App hat ihren Startzustand nicht gespeichert',
  });
  const applied = (settings) => Object.entries(patch).every(([key, value]) => JSON.stringify(settings[key]) === JSON.stringify(value));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await invoke('save_settings', { settings: { ...(await invoke('load_settings')), ...patch } });
    await browser.pause(1500);
    if (!applied(await invoke('load_settings')) && attempt < 2) continue;
    await browser.refresh();
    if (applied(await invoke('load_settings'))) break;
  }
  // The WebDriver refresh command waits for navigation; callers wait for their app controls.
}
