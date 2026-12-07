// Fraktionen, Ruf und NPC-Annahmen (C11): der Planer verschiebt das Ansehen der Gruppe (Karte im Verlauf,
// Liste unter Kampagne), ein NPC bekommt nur seine eigenen Annahmen – ohne zu erfahren, dass eine davon
// falsch ist –, kennt den öffentlichen Ruf der Gruppe, und der Erzähler sieht keine Annahmen.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

const playTurn = async (text) => {
  const before = mock.stats.stagePlanner ?? 0;
  await browser.$('form textarea').setValue(text);
  await browser.keys('Enter');
  await browser.waitUntil(() => (mock.stats.stagePlanner ?? 0) > before, { timeout: 20_000 });
  await browser.$('button=Stopp').waitForExist({ reverse: true, timeout: 40_000 });
};

try {
  await browser.$('button=Stage').waitForExist({ timeout: 20_000 });
  await browser.$('button=Stage').click();
  await browser.$('form textarea').waitForDisplayed({ timeout: 15_000 });

  // Turn 1: Mira appears; the guild turns wary, Mira and Bram pick up beliefs.
  mock.stats.calmPlanner = true;
  mock.stats.spawnNpc = { name: 'Mira', archetype: 'merchant', personality: 'freundlich, nervös' };
  mock.stats.factionUpdates = [{ name: 'Diebesgilde', standing_delta: -1, note: 'Ihr habt ihren Boten verjagt.' }];
  mock.stats.beliefUpdates = [
    { npc: 'Mira', text: 'BELIEF_FALSE: Der Hafenmeister ist der Dieb.', kind: 'false' },
    { npc: 'Bram', text: 'BELIEF_BRAM: Im Leuchtturm liegt Gold.', kind: 'rumor' },
  ];
  await playTurn('Ich jage den Boten der Gilde davon.');
  let state = await invoke('get_stage_state');
  assert.deepEqual(state.factions.map((f) => [f.name, f.standing]), [['Diebesgilde', -1]]);
  assert.equal(state.npc_beliefs.length, 2);
  assert.ok(state.chat_log.some((m) => m.event_card?.type === 'reputation' && m.event_card.delta === -1), 'keine Ruf-Karte im Verlauf');
  await browser.$('[data-reputation-card="Diebesgilde"]').waitForDisplayed({ timeout: 5000 });
  assert.match(await browser.$('[data-reputation-card="Diebesgilde"]').getText(), /Ansehen bei Diebesgilde sinkt · misstrauisch/);

  // Turn 2: no new updates; Mira speaks with her beliefs, the planner sees the truth.
  mock.stats.factionUpdates = undefined;
  mock.stats.beliefUpdates = undefined;
  const npcBefore = mock.stats.stageNpc ?? 0;
  await playTurn('Ich frage Mira, wer die Ladung gestohlen hat.');
  const planner = JSON.stringify(mock.stats.lastPlannerMessages);
  assert.ok(planner.includes('Mira believes (false): BELIEF_FALSE'), 'Planer kennt die Wahrheit der Annahme nicht');
  assert.ok(planner.includes('Diebesgilde: -1 (wary)'), 'Planer kennt den Ruf nicht');
  assert.ok((mock.stats.stageNpc ?? 0) > npcBefore, 'Mira kommt nicht zu Wort');
  const npc = JSON.stringify(mock.stats.lastNpcMessages ?? []);
  assert.ok(npc.includes('BELIEF_FALSE'), 'Mira kennt ihre Annahme nicht');
  assert.ok(!npc.includes('BELIEF_BRAM'), 'Mira kennt Brams Annahme');
  assert.ok(!npc.includes('(false)') && !npc.includes('believes ('), 'Mira erfährt, dass ihre Annahme falsch ist');
  assert.ok(npc.includes('Diebesgilde: wary'), 'Mira kennt den Ruf der Gruppe nicht');
  assert.ok(!JSON.stringify(mock.stats.lastNarratorMessages).includes('BELIEF_'), 'Annahmen erreichen den Erzähler');

  // The campaign tab lists the faction with its standing and why.
  await browser.$('button*=Kampagne').click();
  const faction = await browser.$('[data-faction="diebesgilde"]');
  await faction.waitForDisplayed({ timeout: 5000 });
  assert.match(await faction.getText(), /misstrauisch \(-1\)[\s\S]*Boten verjagt/);
  await faction.scrollIntoView();
  await browser.saveScreenshot(path.join(screenshotDir, '26-stage-fraktionen.png'));
  console.log('Stage-Fraktionen: Ruf-Karte, Kampagnenliste, eigene Annahmen je NPC ohne Wahrheit, Planer mit Wahrheit bestanden.');
} finally {
  await close();
}
