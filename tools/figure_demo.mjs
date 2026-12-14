// Zeigt die Godot-Figur auf dem Desktop (Roadmap G1, nur Windows). Strg+C beendet sie.
// Aufruf: npm run figure:demo [-- Pfad zu einer .vrm/.glb]; vorher einmal node tools/fetch_godot.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const godot = path.join(root, 'target', 'godot', 'godot', 'Godot_v4.8-stable_win64_console.exe');
const project = path.join(root, 'figure');
const model = path.resolve(process.argv[2] ?? path.join(root, 'assets', 'vrm', 'Shiori Amane.vrm'));
const animations = path.join(process.env.APPDATA ?? '', 'snowwhite', 'otakusoul', 'data', 'animations');
const run = (command, args) => spawnSync(command, args, { cwd: root, stdio: 'inherit' }).status ?? 1;

// Der erste Start legt die Klassenliste der Add-ons an.
run(godot, ['--headless', '--path', project, '--import']);
process.exit(run('cargo', ['run', '-p', 'otakusoul', '--example', 'figure_bridge', '--', godot, project, model, animations, '--demo']));
