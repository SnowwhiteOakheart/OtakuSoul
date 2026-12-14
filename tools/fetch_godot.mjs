// Lädt Godot und die Add-ons der Figur (Roadmap G) in festen, geprüften Versionen.
// Aufruf: node tools/fetch_godot.mjs [Pfad zum CubismSdkForNative-….zip]
// Das Cubism SDK lädst Du selbst bei Live2D (Lizenz); daraus kommt nur die Core-Bibliothek.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(root, 'target', 'godot');
const addons = path.join(root, 'figure', 'addons');
const GODOT = 'https://github.com/godotengine/godot/releases/download/4.8-stable/';
const FILES = {
  godot: { url: `${GODOT}Godot_v4.8-stable_win64.exe.zip`, sha256: 'a7e86c1dcbf8a1846f5f26c3d35a2bdd222459b5fc74c52f13f4422941e38001' },
  vrm: {
    url: 'https://github.com/AzPepoze/godot-vrm/releases/download/v2.6.1/godot-vrm-v2.6.1.zip',
    sha256: '6cba4f55052ab79c8dfa8488345fe2003aa122ef90e92e9d46d897d8f5d19b0d',
  },
  cubism: {
    // Vorabversion, aber nur sie passt zum Cubism SDK 5-r.5 (0.10.0 fehlt dort eine Core-Funktion).
    url: 'https://github.com/MizunagiKB/gd_cubism/releases/download/v0.11.0/gdcubism-v0.11.0-5.r.5.zip',
    sha256: '078765f43fcf072ff687d70c6e2fadf659091e1b4426a55817b5db4e60ed2318',
  },
};
// Windows bringt bsdtar mit, das auch ZIP-Dateien liest.
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'bsdtar';

async function fetchAndUnpack(name) {
  const { url, sha256 } = FILES[name];
  const zip = path.join(cache, 'dl', decodeURIComponent(url.split('/').pop()));
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  if (!existsSync(zip) || hash(readFileSync(zip)) !== sha256) {
    console.log(`Lade ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (hash(bytes) !== sha256) throw new Error(`${url}: falsche Prüfsumme`);
    mkdirSync(path.dirname(zip), { recursive: true });
    writeFileSync(zip, bytes);
  }
  const target = path.join(cache, name);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  execFileSync(tar, ['-xf', zip, '-C', target]);
  return target;
}

await fetchAndUnpack('godot');
rmSync(addons, { recursive: true, force: true });
const sdk = process.argv[2];
// Live2D nur mit Cubism Core: ohne ließe sich die Erweiterung nicht laden.
for (const name of sdk ? ['vrm', 'cubism'] : ['vrm']) {
  cpSync(path.join(await fetchAndUnpack(name), 'addons'), addons, { recursive: true });
}

// Eigene kleine Erweiterung (DPI je Monitor), siehe figure/native.
if (process.platform === 'win32') {
  execFileSync('cargo', ['build', '--release', '-p', 'otakusoul-figure-native'], { cwd: root, stdio: 'inherit' });
  mkdirSync(path.join(addons, 'native'), { recursive: true });
  cpSync(path.join(root, 'target', 'release', 'otakusoul_figure_native.dll'), path.join(addons, 'native', 'otakusoul_figure_native.dll'));
}

const core = path.join(addons, 'gd_cubism', 'bin', 'windows', 'x86_64', 'Live2DCubismCore.dll');
if (sdk) {
  const inner = `${path.basename(sdk, '.zip')}/Core/dll/windows/x86_64/Live2DCubismCore.dll`;
  writeFileSync(core, execFileSync(tar, ['-xOf', sdk, inner], { maxBuffer: 64 * 1024 * 1024 }));
} else {
  console.log('Ohne Cubism SDK: Live2D bleibt aus.');
}
// Der erste Import legt die Klassenliste der Add-ons an; ohne sie startet die App Godot nicht.
if (process.platform === 'win32') {
  const godot = path.join(cache, 'godot', 'Godot_v4.8-stable_win64_console.exe');
  execFileSync(godot, ['--headless', '--path', path.join(root, 'figure'), '--import'], { stdio: 'ignore' });
}
console.log(`Godot: ${path.join(cache, 'godot')}\nAdd-ons: ${addons}`);
