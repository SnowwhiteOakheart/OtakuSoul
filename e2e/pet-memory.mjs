// What the app holds in memory with and without the desktop pet (P9), in the chat and in the tray.
// Windows only and not part of `npm run e2e`. Best with a release build of its own:
//   npx tauri build --no-bundle -- --target-dir ../target/e2e
//   OTAKUSOUL_E2E_BINARY=target/e2e/release/otakusoul.exe node e2e/pet-memory.mjs
// `OTAKUSOUL_MEASURE=<file.json>` keeps the numbers, `OTAKUSOUL_ROUNDS` sets the fresh starts (1, about a minute;
// more only when the numbers of two builds are close),
// `OTAKUSOUL_MODEL` another figure.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch } from './harness.mjs';

const ROUNDS = Number(process.env.OTAKUSOUL_ROUNDS ?? 1);
const MODEL = process.env.OTAKUSOUL_MODEL ?? 'assets/vrm/Shiori Amane.vrm';
/** Memory counts as settled once two looks in a row differ by less than this (MB) ... */
const CALM_MB = 8;
/** ... or after this many looks. */
const MAX_LOOKS = 6;
/** Private memory (MB) and shared graphics memory per kind of process, over the app and its children. */
const SAMPLE = `
$all = Get-CimInstance Win32_Process
$ids = @(($all | ? { $_.ExecutablePath -like '*\\target\\e2e\\*otakusoul.exe' } | select -First 1).ProcessId)
do { $n = $ids.Count; $ids = @($all | ? { $ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId } | % { $_.ProcessId }) } while ($ids.Count -gt $n)
$gpu = (Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage','\\GPU Process Memory(*)\\Shared Usage' -EA SilentlyContinue).CounterSamples
@($ids | % { $i = $_; $p = Get-Process -Id $i -EA SilentlyContinue; if ($p) {
  $line = ($all | ? { $_.ProcessId -eq $i }).CommandLine
  $kind = if ($line -match '--type=([a-z-]+)') { $matches[1] } elseif ($p.ProcessName -eq 'otakusoul') { 'app' } else { 'browser' }
  [pscustomobject]@{ kind = $kind; ram = $p.PrivateMemorySize64 / 1MB; set = $p.WorkingSet64 / 1MB
    gpu = ($gpu | ? { $_.InstanceName -like "pid_$($i)_*" } | measure CookedValue -Sum).Sum / 1MB } } }) | ConvertTo-Json -Compress`;

const results = [];
const read = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', SAMPLE]).toString());
const sample = async (state) => {
  let list = read();
  for (let look = 1, before = Infinity; look < MAX_LOOKS; look += 1) {
    const ram = list.reduce((sum, p) => sum + p.ram, 0);
    if (Math.abs(ram - before) < CALM_MB) break;
    before = ram;
    await new Promise((done) => setTimeout(done, 2500));
    list = read();
  }
  const total = (key, kind) => Math.round(list.filter((p) => !kind || p.kind === kind).reduce((sum, p) => sum + (p[key] ?? 0), 0));
  const one = {
    state,
    ram: total('ram'),
    workingSet: total('set'),
    gpu: total('gpu'),
    renderers: total('ram', 'renderer'),
    gpuProcess: total('ram', 'gpu-process'),
  };
  results.push(one);
  console.log(JSON.stringify(one));
};

for (let round = 0; round < ROUNDS; round += 1) {
  for (const mode of ['2d', '3d']) {
    const { browser, close } = await launch({ avatar_mode: mode });
    // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
    const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
    try {
      const chat = () => browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
      await chat();
      const [main] = await browser.getWindowHandles();
      const model = await invoke('import_vrm_model', { sourcePath: path.resolve(MODEL) });
      const active = (await invoke('load_settings')).active_character_id;
      const profile = (await invoke('scan_characters')).find((c) => c.id === active);
      profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
      await invoke('save_character_card', { profile });
      await browser.refresh();
      await chat();
      if (mode === '3d') await browser.$('[data-motions]').waitForExist({ timeout: 60_000 });
      await sample(`Chat ${mode}`);
      await browser.execute(() => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ idleActions: false, physics: false, pose: 'stand', chatBubbles: false })));
      await invoke('toggle_desktop_pet', { enable: true, placement: { x: 700, y: 300, width: 300, height: 440 } });
      await browser.waitUntil(async () => (await browser.getWindowHandles()).length > 1, { timeout: 30_000 });
      for (const handle of await browser.getWindowHandles()) {
        await browser.switchToWindow(handle);
        if ((await browser.getUrl()).includes('pet=true')) break;
      }
      await browser.$('[data-motions]').waitForExist({ timeout: 60_000 });
      await sample(`Chat ${mode} + Pet`);
      // After the figure has faded in: proves that what was measured is also shown.
      if (round === 0 && process.env.OTAKUSOUL_MEASURE) await browser.saveScreenshot(`${process.env.OTAKUSOUL_MEASURE}-${mode}.png`);
      await browser.switchToWindow(main);
      await invoke('hide_main_window');
      // The chat's figure leaves after 30 s in the tray (`TRAY_RELEASE_MS`).
      if (mode === '3d') await browser.pause(33_000);
      await sample(`Tray (${mode}) + Pet`);
    } finally {
      await close();
    }
  }
}

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
console.log('\nMedian (MB)');
for (const state of new Set(results.map((r) => r.state))) {
  const rows = results.filter((r) => r.state === state);
  const line = Object.fromEntries(['ram', 'workingSet', 'gpu', 'renderers', 'gpuProcess'].map((key) => [key, median(rows.map((r) => r[key]))]));
  console.log(state.padEnd(20), JSON.stringify(line));
}
if (process.env.OTAKUSOUL_MEASURE) writeFileSync(process.env.OTAKUSOUL_MEASURE, `${JSON.stringify(results, null, 1)}\n`);
