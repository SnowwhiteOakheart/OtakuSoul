// Stage save points: keep the story under a name, play on, go back; the restored log counts as
// already remembered by the party (no second Soul Memory sync of the same lines). Also the
// "remember it now" button that hands the rest of the story to Soul Memory.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, mock, close } = await launch();
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));

try {
  await browser.$('button=Stage').waitForExist({ timeout: 20_000 });
  await browser.$('button=Stage').click();
  const input = await browser.$('form textarea');
  await input.waitForDisplayed({ timeout: 15_000 });
  const turn = async (text) => {
    const before = mock.stats.stagePlanner;
    await input.setValue(text);
    await browser.keys('Enter');
    await browser.waitUntil(() => mock.stats.stagePlanner > before, { timeout: 20_000 });
    await browser.$('button=Stopp').waitForExist({ reverse: true, timeout: 40_000 });
  };
  const openCheckpoints = async () => {
    await browser.$('button[aria-label="Weitere Aktionen für die Geschichte"]').click();
    await browser.$('button[role="menuitem"]*=Spielstände').click();
    await browser.$('[data-testid="stage-checkpoints"]').waitForDisplayed({ timeout: 5000 });
  };

  await turn('Ich gehe vorsichtig auf das Tor zu.');
  const saved = await invoke('get_stage_state');
  const sceneId = saved.definition.id;

  // 1. Save under a name: it shows up in the list.
  await openCheckpoints();
  await browser.$('p*=Noch keine Spielstände').waitForDisplayed({ timeout: 5000 });
  await browser.$('#stage-checkpoint-name').setValue('Vor dem Tor');
  await browser.$('[data-checkpoint-save]').click();
  await browser.$('[data-checkpoint]').$('p=Vor dem Tor').waitForDisplayed({ timeout: 5000 });
  await shot('stage-spielstaende');

  // The rest since the last automatic sync goes to Soul Memory on request, once.
  await browser.$('[data-stage-remember]').click();
  await browser.waitUntil(() => (mock.stats.memoryRequests ?? []).some((r) => r.includes('Ich gehe vorsichtig')), {
    timeout: 20_000,
    timeoutMsg: 'Erlebtes erreicht das Seelengedächtnis nicht',
  });
  await browser.$('[data-stage-remember]').click();
  await browser.waitUntil(async () => (await browser.$('body').getText()).includes('nichts Neues zu merken'), {
    timeout: 5000,
    timeoutMsg: 'zweites Merken meldet nicht, dass nichts Neues da ist',
  });
  await browser.keys('Escape');

  // 2. Play on, then go back.
  await turn('Ich klopfe dreimal an.');
  assert.ok((await invoke('get_stage_state')).chat_log.length > saved.chat_log.length, 'Runde hat nichts hinzugefügt');
  await openCheckpoints();
  await browser.$('[data-checkpoint-restore]').click();
  await browser.$('[aria-labelledby="confirm-dialog-title"]').waitForDisplayed({ timeout: 5000 });
  await browser.$('[aria-labelledby="confirm-dialog-title"]').$('button=Zurückkehren').click();
  await browser.$('[data-testid="stage-checkpoints"]').waitForExist({ reverse: true, timeout: 5000 });

  const restored = await invoke('get_stage_state');
  assert.equal(restored.chat_log.length, saved.chat_log.length, 'Verlauf nicht auf den Spielstand zurückgesetzt');
  assert.ok(!JSON.stringify(restored.chat_log).includes('dreimal an'), 'spätere Runde steht noch im Verlauf');
  for (const name of restored.definition.party) {
    assert.equal(restored.memory_sync[name], restored.chat_log.length, `${name}: Verlauf gilt nicht als schon erinnert`);
  }
  assert.ok(!(await browser.$('body').getText()).includes('Ich klopfe dreimal an'), 'Oberfläche zeigt noch die spätere Runde');
  // The undo steps led to the abandoned branch.
  // Caught in the page: WebKit's driver hands a rejected command over as its result.
  const undo = await browser.execute(
    // oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
    (id) => window.__TAURI_INTERNALS__.invoke('undo_stage_turn', { sceneId: id }).then(() => 'ok', (e) => JSON.stringify(e)),
    sceneId,
  );
  assert.notEqual(undo, 'ok', 'Rückgängig springt in den verworfenen Zweig');

  // 3. Delete it.
  await openCheckpoints();
  await browser.$('button[aria-label="Spielstand „Vor dem Tor“ löschen"]').click();
  await browser.$('[aria-labelledby="confirm-dialog-title"]').$('button=Bestätigen').click();
  await browser.$('p*=Noch keine Spielstände').waitForDisplayed({ timeout: 5000 });
  assert.deepEqual(await invoke('list_stage_checkpoints', { sceneId }), []);
  console.log('Stage-Spielstände: sichern, weiterspielen, zurückkehren (Gedächtnis-Abgleich, Rückgängig geleert) und löschen bestanden.');
} finally {
  await close();
}
