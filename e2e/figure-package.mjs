// A figure as one file: card, lorebook, voice and the 3D model where its licence allows it. One
// profile writes the package, a fresh one reads it; keys and local paths never go along.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { launch } from './harness.mjs';

const shared = mkdtempSync(path.join(tmpdir(), 'otakusoul-figur-'));
const free = path.join(shared, 'frei.otakusoul');
const locked = path.join(shared, 'gesperrt.otakusoul');

/** Everything readable in the package: the ZIP's files unpacked, the card decoded from its picture. */
const unpack = (file) => {
  const zip = readFileSync(file);
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const texts = {};
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i -= 1) {
    const [method, size, nameLength] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28)];
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const local = zip.readUInt32LE(at + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + size);
    const data = method === 8 ? inflateRawSync(raw) : raw;
    if (name.endsWith('.png')) {
      const card = /chara\0([A-Za-z0-9+/=]+)/.exec(data.toString('latin1'));
      texts[name] = Buffer.from(card[1], 'base64').toString('utf8');
    } else if (!name.endsWith('.vrm')) texts[name] = data.toString('utf8');
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return texts;
};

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
  const inside = unpack(free);
  assert.deepEqual(Object.keys(inside).toSorted(), ['LIESMICH.txt', 'figur.json', 'karte.png', 'lorebooks/01_Paketwelt.json', 'stimme.json']);
  assert.match(inside['karte.png'], /Reist gern/);
  const own = [secret, '192.168.0.5', path.basename(giver.home), path.dirname(vrm.path), JSON.stringify(path.dirname(vrm.path)).slice(1, -1)];
  for (const [name, text] of Object.entries(inside)) {
    for (const part of own) assert.ok(!text.includes(part), `${name} verrät: ${part}`);
  }
  // A VRoid Hub model stays here.
  const vroid = { ...saved, card: card({ custom_vrm: 'vroid:123' }) };
  assert.equal((await giver.invoke('export_figure_package', { profile: vroid, targetPath: locked })).avatar, 'vroid');
  assert.ok(!unpack(locked)['karte.png'].includes('vroid:'), 'Karte nennt das VRoid-Modell');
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

  // The library offers it on the card (imported past the interface, so it reads the cards anew).
  await taker.browser.refresh();
  await taker.browser.$('button=Charaktere').click();
  await taker.browser.$('button[aria-label="„Paketfigur“ als Komplettpaket zum Weitergeben speichern"]').waitForExist({ timeout: 20_000 });
  console.log('Figurenpaket: Karte, Lorebook, Stimme und freier Avatar reisen mit; Schlüssel, Adressen und VRoid-Modelle nicht.');
} finally {
  await giver?.close();
  await taker?.close();
}
