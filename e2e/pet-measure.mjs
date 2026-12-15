// What the desktop pet costs, drawn by the webview and by Godot: CPU, memory and graphics of the
// whole process tree. Windows with `tools/fetch_godot.mjs`; not part of `npm run e2e`.
// `OTAKUSOUL_MEASURE=<file.json>` keeps the numbers. Usage: npm run e2e:build && node e2e/pet-measure.mjs
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch } from './harness.mjs';

const SECONDS = 8;
const RUNS = 3;
/** Sums per program over the app under test and everything it started. */
const SAMPLE = `
$all = Get-CimInstance Win32_Process
$ids = @(($all | ? { $_.ExecutablePath -like '*\\target\\e2e\\*otakusoul.exe' } | select -First 1).ProcessId)
do { $n = $ids.Count; $ids = @($all | ? { $ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId } | % { $_.ProcessId }) } while ($ids.Count -gt $n)
function Read { $h = @{}; foreach ($i in $ids) { $p = Get-Process -Id $i -EA SilentlyContinue; if ($p) { $h[$i] = $p.TotalProcessorTime.TotalSeconds } }; $h }
$a = Read; $t = Get-Date
$gpu = Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval ${SECONDS} -MaxSamples 1 -EA SilentlyContinue
$b = Read; $s = ((Get-Date) - $t).TotalSeconds
$mem = Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage','\\GPU Process Memory(*)\\Shared Usage' -EA SilentlyContinue
$ids | % { $i = $_; $p = Get-Process -Id $i -EA SilentlyContinue; if ($p) {
  $own = { param($set, $like) ($set.CounterSamples | ? { $_.InstanceName -like "pid_$($i)_*" -and $_.Path -like $like } | measure CookedValue -Sum).Sum }
  [pscustomobject]@{ name = $p.ProcessName; cpu = ($b[$i] - $a[$i]) / $s * 100; ram = $p.PrivateMemorySize64 / 1MB; gpu = (& $own $gpu '*'); vram = (& $own $mem '*dedicated*') / 1MB; shared = (& $own $mem '*shared*') / 1MB } } } | ConvertTo-Json -Compress`;

const { browser, close } = await launch({ avatar_mode: '2d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const results = [];
const measure = async (state) => {
  for (let run = 0; run < RUNS; run += 1) {
    const list = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', SAMPLE]).toString());
    const sum = {};
    for (const one of list) {
      for (const name of [one.name.startsWith('Godot') ? 'godot' : one.name, 'total']) {
        const into = (sum[name] ??= { cpu: 0, ram: 0, gpu: 0, vram: 0, shared: 0 });
        for (const key of Object.keys(into)) into[key] = Math.round((into[key] + (one[key] ?? 0)) * 10) / 10;
      }
    }
    results.push({ state, run, ...sum });
    console.log(JSON.stringify(results.at(-1)));
  }
};

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  const [main] = await browser.getWindowHandles();
  const model = await invoke('import_vrm_model', { sourcePath: path.resolve('assets/vrm/Shiori Amane.vrm') });
  const active = (await invoke('load_settings')).active_character_id;
  const profile = (await invoke('scan_characters')).find((c) => c.id === active);
  profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
  await invoke('save_character_card', { profile });
  await browser.refresh();
  await browser.pause(15_000);
  await measure('ohne Pet');
  // In turns, so that a busier or warmer computer hits both. A standing figure is drawn 30 times a
  // second whatever rate is set.
  for (const round of (process.env.OTAKUSOUL_ROUNDS ?? "1,2,3").split(",").map(Number)) {
    for (const [godotFigure, room] of [[false, false], [false, true], [true, false]]) {
      const flag = process.env.OTAKUSOUL_PET_ROOM;
      if (flag && room) writeFileSync(flag, '');
      else if (flag) rmSync(flag, { force: true });
      if (room && !flag) continue;
      await browser.execute((prefs) => localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify(prefs)), {
        godotFigure, idleActions: false, physics: false, pose: 'stand', chatBubbles: false,
      });
      await invoke('toggle_desktop_pet', { enable: true, placement: { x: 700, y: 300, width: 300, height: 440 } });
      await browser.waitUntil(async () => (await browser.getWindowHandles()).length > 1, { timeout: 30_000 });
      for (const handle of await browser.getWindowHandles()) {
        await browser.switchToWindow(handle);
        if ((await browser.getUrl()).includes('pet=true')) break;
      }
      await browser.$('[data-motions]').waitForExist({ timeout: 60_000 });
      await browser.pause(15_000);
      const drawn = await browser.execute(() => document.querySelector('[data-pet-renderer]').getAttribute('data-pet-renderer'));
      if (drawn !== (godotFigure ? 'godot' : 'webview')) throw new Error(`gezeichnet von ${drawn}`);
      if (room) console.log('Kasten', JSON.stringify(await browser.execute(() => window.roomBox)));
      await measure(`${drawn}${room ? ' gross' : ''} ${round}`);
      if (process.env.OTAKUSOUL_MEASURE && round === 1) await browser.saveScreenshot(`${process.env.OTAKUSOUL_MEASURE}-${drawn}${room ? '-gross' : ''}.png`);
      await browser.switchToWindow(main);
      await invoke('toggle_desktop_pet', { enable: false, placement: null });
      await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 1, { timeout: 30_000 });
      await browser.pause(6000);
    }
  }
  if (process.env.OTAKUSOUL_MEASURE) writeFileSync(process.env.OTAKUSOUL_MEASURE, `${JSON.stringify(results, null, 1)}\n`);
} finally {
  await close();
}
