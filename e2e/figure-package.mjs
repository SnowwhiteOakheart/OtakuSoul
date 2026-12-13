// A figure as one file: card, lorebook, voice and the 3D model where its licence allows it. One
// profile writes the package, a fresh one reads it; keys and local paths never go along.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { launch } from './harness.mjs';

const shared = mkdtempSync(path.join(tmpdir(), 'otakusoul-figur-'));
const free = path.join(shared, 'frei.otakusoul');
const locked = path.join(shared, 'gesperrt.otakusoul');

const open = async () => {
  const app = await launch();
  // A refusal comes back as a value: WebKit's driver hands a rejected command over as its result.
  const invoke = (command, args = {}) =>
    app.browser.execute(
      async (cmd, payload) => {
        try {
          // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
          return await window.__TAURI_INTERNALS__.invoke(cmd, payload);
        } catch (e) {
          return { refused: String(e?.code ?? e) };
        }
      },
      command,
      args,
    );
  await app.browser.$('button=Charaktere').waitForExist({ timeout: 20_000 });
  return { ...app, invoke };
};

const card = (extensions) => ({
  spec: 'chara_card_v2',
  spec_version: '2.0',
  data: {
    name: 'Paketfigur', description: 'Reist gern.', personality: '', scenario: '', first_mes: 'Hallo!', mes_example: '',
    creator_notes: '', system_prompt: '', post_history_instructions: '', alternate_greetings: [], tags: [], creator: '', character_version: '',
    extensions,
  },
});
const lorebook = (content, file) => ({ id: 'paketwelt', name: 'Paketwelt', description: '', scan_depth: 5, is_global: false, file_path: file, entries: [{ keys: ['Hafen'], content }], extensions: {} });

let giver;
let taker;
try {
  giver = await open();
  // The bundled model allows passing on; what it says is read from the file itself.
  const vrm = (await giver.invoke('scan_vrm_models')).find((m) => m.path.endsWith('Seed-san.vrm'));
  assert.ok(vrm, 'mitgeliefertes Modell fehlt');
  const secret = 'sk-nur-fuer-mich';
  const saved = await giver.invoke('save_character_card', {
    profile: { id: 'Paketfigur', card: card({ custom_vrm: vrm.path }), avatar_data_url: null, source_path: null, bound_lorebooks: ['Paketwelt'] },
  });
  assert.equal(saved.id, 'Paketfigur', JSON.stringify(saved));
  const { lorebooks_dir: lore } = await giver.invoke('get_app_paths');
  await giver.invoke('save_lorebook', { lorebook: lorebook('Der Hafen liegt im Norden.', path.join(lore, 'paketwelt.json')) });
  const voice = await giver.invoke('get_character_voice_config', { charId: saved.id });
  await giver.invoke('save_character_voice_config', {
    charId: saved.id,
    config: { ...voice, engine: 'edge', voice_id: 'de-DE-AmalaNeural', rate: '+12%', openai_api_key: secret, openai_endpoint: 'http://192.168.0.5/v1' },
  });
  const written = await giver.invoke('export_figure_package', { profile: saved, targetPath: free });
  assert.deepEqual(written, { avatar: 'included', voice: true, lorebooks: 1 });
  const bytes = readFileSync(free).toString('latin1');
  for (const private_ of [secret, '192.168.0.5', giver.home]) assert.ok(!bytes.includes(private_), `im Paket: ${private_}`);
  // A VRoid Hub model stays here.
  const vroid = { ...saved, card: card({ custom_vrm: 'vroid:123' }) };
  assert.equal((await giver.invoke('export_figure_package', { profile: vroid, targetPath: locked })).avatar, 'vroid');
  await giver.close();
  giver = null;

  taker = await open();
  const { lorebooks_dir: theirs } = await taker.invoke('get_app_paths');
  // The friend has another lorebook of that name: it stays as it is.
  await taker.invoke('save_lorebook', { lorebook: lorebook('Meine eigene Welt.', path.join(theirs, 'paketwelt.json')) });
  const got = await taker.invoke('import_figure_package', { filePath: free });
  assert.ok(got.profile, JSON.stringify(got));
  assert.deepEqual([got.avatar, got.voice, got.lorebooks], [true, true, 1]);
  const figure = (await taker.invoke('scan_characters')).find((c) => c.card.data.name === 'Paketfigur');
  assert.equal(figure.card.data.description, 'Reist gern.');
  assert.deepEqual(figure.bound_lorebooks, ['Paketwelt (2)']);
  const model = figure.card.data.extensions.custom_vrm;
  assert.ok(existsSync(model) && model.startsWith(taker.home), model);
  const heard = await taker.invoke('get_character_voice_config', { charId: figure.id });
  assert.deepEqual([heard.voice_id, heard.rate, heard.openai_api_key], ['de-DE-AmalaNeural', '+12%', '']);
  assert.notEqual(heard.openai_endpoint, 'http://192.168.0.5/v1');
  const books = (await taker.invoke('list_all_lorebooks')).filter((b) => b.name.startsWith('Paketwelt'));
  assert.deepEqual(books.map((b) => b.entries[0].content).toSorted(), ['Der Hafen liegt im Norden.', 'Meine eigene Welt.']);

  // Once more: asks before replacing, adds no second lorebook.
  assert.match((await taker.invoke('import_figure_package', { filePath: free })).refused ?? '', /backend.characters.exists/);
  await taker.invoke('import_figure_package', { filePath: free, overwrite: true });
  assert.equal((await taker.invoke('list_all_lorebooks')).filter((b) => b.name.startsWith('Paketwelt')).length, 2);
  // Any other ZIP or file is refused.
  const fake = path.join(shared, 'fremd.otakusoul');
  copyFileSync(new URL(import.meta.url), fake);
  assert.match((await taker.invoke('import_figure_package', { filePath: fake })).refused ?? '', /backend.package.broken/);

  // The library offers it on the card.
  await taker.browser.$('button=Charaktere').click();
  await taker.browser.$('button[aria-label="„Paketfigur“ als Komplettpaket zum Weitergeben speichern"]').waitForExist({ timeout: 20_000 });
  console.log('Figurenpaket: Karte, Lorebook, Stimme und freier Avatar reisen mit; Schlüssel, Adressen und VRoid-Modelle nicht.');
} finally {
  await giver?.close();
  await taker?.close();
}
