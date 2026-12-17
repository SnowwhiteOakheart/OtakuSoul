#!/usr/bin/env node
// Hebt die App-Version überall an, wo sie steht (npm run version:bump -- 0.8.2).
//
// package.json/-lock, src-tauri/Cargo.toml, Cargo.lock (nur das Paket otakusoul), tauri.conf.json,
// AUR-PKGBUILD (pkgrel wieder 1), header.version aller mitgelieferten UI-Sprachen, AI.md (Kopf und
// „Stand“ mit heutigem Datum) und CHANGELOG.md ([Unveröffentlicht] → [X.Y.Z]).
// Die Release-Notes packaging/release-notes/vX.Y.Z.md schreibt man selbst (nur DE/EN); das Skript
// meldet, wenn sie fehlen. --dry-run zeigt nur, was sich ändern würde.

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const next = args.find((a) => !a.startsWith('--'));

if (!next || !/^\d+\.\d+\.\d+$/.test(next)) {
  console.error('Aufruf: npm run version:bump -- X.Y.Z [--dry-run]');
  process.exit(2);
}

const current = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (current === next) {
  console.error(`Version ist bereits ${next}.`);
  process.exit(1);
}

const today = new Date();
const stand = `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${today.getFullYear()}`;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cur = esc(current);
const problems = [];
/** Geschrieben wird erst, wenn alle Stellen gefunden sind (kein halber Versionssprung). */
const writes = [];

/** Ersetzt in einer Datei; jedes Muster muss genau `count`-mal treffen. Zeilenenden bleiben erhalten. */
function edit(file, replacements) {
  const path = join(root, file);
  const before = readFileSync(path, 'utf8');
  let after = before;
  for (const [pattern, replacement, count = 1] of replacements) {
    const hits = after.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g'));
    if ((hits?.length ?? 0) !== count) {
      problems.push(`${file}: ${pattern} trifft ${hits?.length ?? 0}× statt ${count}×`);
      continue;
    }
    after = after.replace(pattern, replacement);
  }
  if (after !== before) {
    writes.push([path, after]);
    console.log(`${dryRun ? '(würde ändern)' : '✓'} ${file}`);
  }
}

edit('package.json', [[new RegExp(`("version": )"${cur}"`), `$1"${next}"`]]);
// Wurzel und packages[""] stehen ganz oben, die übrigen Treffer sind fremde Pakete.
edit('package-lock.json', [
  [new RegExp(`^(\\{\\r?\\n  "name": "[^"]+",\\r?\\n  "version": )"${cur}"`), `$1"${next}"`],
  [new RegExp(`("packages": \\{\\r?\\n    "": \\{\\r?\\n      "name": "[^"]+",\\r?\\n      "version": )"${cur}"`), `$1"${next}"`],
]);
edit('src-tauri/Cargo.toml', [[new RegExp(`^(version = )"${cur}"`, 'm'), `$1"${next}"`]]);
edit('Cargo.lock', [[new RegExp(`(name = "otakusoul"\\r?\\nversion = )"${cur}"`), `$1"${next}"`]]);
edit('src-tauri/tauri.conf.json', [[new RegExp(`("version": )"${cur}"`), `$1"${next}"`]]);
edit('packaging/aur/PKGBUILD', [
  [new RegExp(`^pkgver=${cur}$`, 'm'), `pkgver=${next}`],
  [/^pkgrel=\d+$/m, 'pkgrel=1'],
]);
for (const file of readdirSync(join(root, 'presets/locales/ui')).filter((f) => f.endsWith('.json'))) {
  edit(`presets/locales/ui/${file}`, [[new RegExp(`("header\\.version": )"v${cur}"`), `$1"v${next}"`]]);
}
edit('AI.md', [
  [new RegExp(`(Zustand\\)\\. Version )${cur}\\.`), `$1${next}.`],
  [new RegExp(`^Stand \\d{2}\\.\\d{2}\\.\\d{4}, Version ${cur}\\.`, 'm'), `Stand ${stand}, Version ${next}.`],
]);
edit('CHANGELOG.md', [[/^## \[Unveröffentlicht\]$/m, `## [${next}]`]]);

const notes = `packaging/release-notes/v${next}.md`;
if (!existsSync(join(root, notes))) console.log(`! ${notes} fehlt noch (Release-Notes DE/EN selbst schreiben).`);

if (problems.length) {
  console.error(`\n${problems.length} Stelle(n) nicht gefunden:\n- ${problems.join('\n- ')}`);
  console.error('Nichts geschrieben.');
  process.exit(1);
}
if (!dryRun) for (const [path, text] of writes) writeFileSync(path, text);
console.log(`\n${current} → ${next}${dryRun ? ' (Probelauf, nichts geschrieben)' : ''}`);
