// KI-Entwürfe (C12): Lorebook-Einträge aus einer Idee (Auswahl, Übernahme, Speichern) und das
// Ausarbeiten einer eigenen Story-Idee im Assistenten (Ausgangslage, Startort, Geheimnis) und der
// Szenen-Entwurf im erweiterten Szenen-Editor (Titel, Beschreibung, Startort, Welt, Eröffnung).
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, openSceneLobby, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch({ stage_last_scene: '' });
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const jsClick = (element) => browser.execute((el) => el.click(), element);
const book = () => (invoke('list_all_lorebooks')).then((books) => books.find((b) => b.name === 'Nebelhafen-Welt'));

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  await invoke('save_lorebook', { lorebook: {
    id: 'e2e_nebel', name: 'Nebelhafen-Welt', description: '', scan_depth: 5, is_global: false, entries: [],
  } });
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  // 1. Lorebook: draft three entries, keep two, save.
  await jsClick(await browser.$('button=Lorebooks'));
  const item = await browser.$('span=Nebelhafen-Welt');
  await item.waitForDisplayed({ timeout: 10_000 });
  await jsClick(item);
  await jsClick(await browser.$('[data-lore-draft-open]'));
  const dialog = await browser.$('[data-lore-draft]');
  await dialog.waitForDisplayed({ timeout: 5000 });
  await browser.$('#lore-draft-idea').setValue('Eine Hafenstadt im Nebel mit einer Diebesgilde');
  await browser.$('[data-lore-draft-generate]').click();
  await browser.$('[data-lore-draft-entry="Kathedrale des Lichts"]').waitForExist({ timeout: 30_000, timeoutMsg: 'Keine Entwürfe' });
  const request = mock.stats.draftRequests.at(-1);
  assert.ok(request.includes('Diebesgilde') && request.includes('[DRAFT — LOREBOOK]'), 'Idee fehlt im Entwurfs-Prompt');
  await jsClick(await browser.$('[data-lore-draft-entry="Kathedrale des Lichts"]'));
  await shot('114-lorebook-ki-entwurf');
  const add = await browser.$('[data-lore-draft-add]');
  assert.equal(await add.getText(), '2 übernehmen');
  await add.click();
  await dialog.waitForExist({ reverse: true, timeout: 5000 });
  await browser.waitUntil(() => browser.execute(() => document.body.innerText.includes('Gilde der Grauen Hand')), {
    timeout: 5000,
    timeoutMsg: 'Übernommener Eintrag fehlt in der Liste',
  });
  assert.ok(await browser.execute(() => document.body.innerText.includes('Speichern nicht vergessen')), 'Hinweis aufs Speichern fehlt');
  assert.equal((await book()).entries.length, 0, 'Entwurf ohne Speichern gespeichert');
  await jsClick(await browser.$('button=Speichern'));
  await browser.waitUntil(async () => (await book()).entries.length === 2, { timeout: 5000, timeoutMsg: 'Einträge nicht gespeichert' });
  const saved = (await book()).entries;
  assert.deepEqual(saved.map((e) => e.name), ['Nebelhafen', 'Gilde der Grauen Hand']);
  assert.deepEqual(saved[1].key, ['Graue Hand', 'Gilde']);

  // 2. Story wizard: an own idea worked out by the chat model.
  await jsClick(await browser.$('button=Stage'));
  await browser.$('[data-story-gallery]').waitForDisplayed({ timeout: 15_000 });
  await jsClick(await browser.$('[data-story-gallery] header').$('button*=Eigene Geschichte'));
  await browser.$('[data-story-wizard="genre"]').waitForDisplayed({ timeout: 5000 });
  await jsClick(await browser.$('[data-story-wizard]').$('button*=Krimi'));
  for (const step of ['you', 'companions', 'start']) {
    await jsClick(await browser.$('button*=Weiter'));
    await browser.$(`[data-story-wizard="${step}"]`).waitForDisplayed({ timeout: 3000 });
  }
  await jsClick(await browser.$('[data-story-wizard]').$('button*=Eigene Idee'));
  await browser.$('textarea[aria-label="Eigene Idee"]').setValue('Schiffe verschwinden im Hafen');
  await jsClick(await browser.$('[data-wizard-elaborate]'));
  await browser.waitUntil(async () => (await browser.$('textarea[aria-label="Eigene Idee"]').getValue()).includes('spurlos'), {
    timeout: 30_000,
    timeoutMsg: 'Idee nicht ausgearbeitet',
  });
  assert.ok(mock.stats.draftRequests.at(-1).includes('Genre: mystery'), 'Genre fehlt im Prompt');
  assert.equal(await browser.$('input[aria-label="Startort (optional)"]').getValue(), 'Die Kaimauer im Morgennebel');
  const secrets = await browser.$('[data-testid="wizard-secrets"]');
  assert.ok(await secrets.getAttribute('open') !== null, 'Geheimnisse bleiben zugeklappt');
  const secretText = await browser.execute((el) => [...el.querySelectorAll('textarea, input')].map((f) => f.value).join(' | '), secrets);
  assert.match(secretText, /versenkt die Schiffe selbst/);
  await shot('115-story-ki-ausgearbeitet');

  // 3. Extended scene editor: a scene drafted from an idea, then created.
  await browser.keys('Escape');
  await browser.$('[data-story-wizard]').waitForExist({ reverse: true, timeout: 5000 });
  await openSceneLobby(browser);
  await jsClick(await browser.$('button=Neue Szene'));
  await browser.$('#scene-title').waitForDisplayed({ timeout: 5000 });
  await jsClick(await browser.$('[data-scene-draft] summary'));
  await browser.$('#scene-draft-idea').setValue('Eine Karawane strandet im Sandsturm');
  await browser.$('[data-scene-draft-generate]').click();
  await browser.waitUntil(async () => (await browser.$('#scene-title').getValue()) === 'Der Sandtempel', {
    timeout: 30_000,
    timeoutMsg: 'Szene nicht entworfen',
  });
  const sceneRequest = mock.stats.draftRequests.at(-1);
  assert.ok(sceneRequest.includes('[DRAFT — SCENE]') && sceneRequest.includes('Sandsturm'), 'Idee fehlt im Szenen-Prompt');
  assert.equal(await browser.$('#scene-location').getValue(), 'Das eingestürzte Tempeltor');
  assert.match(await browser.$('#scene-world').getValue(), /Wüste von Qarim/);
  assert.match(await browser.$('#scene-opening').getValue(), /Säulen der Tempelstadt/);
  await shot('116-szene-ki-entwurf');
  await browser.$('button=Szene starten').click();
  await browser.$('#scene-title').waitForExist({ reverse: true, timeout: 15_000 });
  const scenes = await invoke('list_stage_scenes');
  const created = scenes.find((scene) => scene.title === 'Der Sandtempel');
  assert.ok(created, 'Entworfene Szene nicht angelegt');
  assert.equal(created.description, 'Eine Karawane strandet vor einer vergessenen Tempelstadt.');
  console.log('KI-Entwürfe: Lorebook-Einträge auswählen und speichern, eigene Story-Idee ausarbeiten, Szene entwerfen bestanden.');
} finally {
  await close();
}
