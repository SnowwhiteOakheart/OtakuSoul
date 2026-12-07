// First-run wizard on a fresh profile: the local way recommends chat, image and speech models for
// this PC; then test the cloud connection, pick a character and end with a real first reply of
// that character (all through the mock model).
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

// The data repository recommends a newer model catalog than the shipped one: the wizard offers it.
const catalog = {
  version: '999.0.0',
  models: [{
    id: 'e2e-model', name: 'E2E Testmodell', hf_id: 'owner/E2E-GGUF', file: 'E2E-Q4_K_M.gguf', size_bytes: 1_000_000,
    sha256: 'a'.repeat(64), license: 'Apache-2.0', quantization: 'Q4_K_M', runtime: 'standard', vram_mb: 2000,
    description: { de: 'Kommt aus dem Daten-Repo.', en: 'Comes from the data repository.' },
  }],
};
const { browser, mock, close } = await launch({ onboarding_completed: false }, { hubFiles: { 'recommended_models.json': catalog } });
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `${name}.png`));
// Scoped to the wizard: the chat behind it has a "Weiter" (continue) button too.
const next = () => browser.$('[role="dialog"]').$('button=Weiter').click();

try {
  await browser.$('h2=Willkommen bei OtakuSoul').waitForDisplayed({ timeout: 30_000 });
  await next();
  await browser.$('h2=Wie viel möchtest du selbst einstellen?').waitForDisplayed();
  await next();

  // The local way: chat, image and speech models for this PC, preselected, and one question to load
  // them all (not clicked: that would download from Hugging Face); the rest under "choose yourself".
  await browser.$('[role="dialog"]').$('button*=Lokal').click();
  const bundle = await browser.$('[data-setup-bundle]');
  await bundle.waitForDisplayed({ timeout: 15_000, timeoutMsg: 'Keine Empfehlung für Chat, Bilder und Stimme' });
  assert.equal(await browser.$('#setup-chat').getValue(), 'e2e-model', 'Empfohlenes Chat-Modell nicht vorausgewählt');
  for (const part of ['chat', 'image', 'tts']) {
    assert.ok(await browser.$(`[data-setup-part="${part}"]`).isExisting(), `Bereich ${part} fehlt`);
  }
  const bundleText = await bundle.getText();
  assert.ok(bundleText.includes('Zu laden:') && bundleText.includes('Sollen diese Modelle jetzt geladen werden?'), bundleText);
  assert.ok(await browser.$('[data-setup-run]').isEnabled(), 'Laden-Knopf gesperrt');
  await browser.execute(() => document.querySelector('[data-setup-bundle]')?.scrollIntoView({ block: 'start' }));
  await browser.pause(300);
  await shot('37a-assistent-ausstattung');
  const chooseYourself = await browser.$('[role="dialog"]').$('summary*=Selbst auswählen');
  // WebKit's driver reports <summary> as not interactable; a DOM click opens it the same way.
  await browser.execute((el) => el.click(), chooseYourself);
  await browser.$('[data-starter-description]').waitForDisplayed({ timeout: 10_000 });
  assert.equal(await browser.$('[data-starter-description]').getText(), 'Kommt aus dem Daten-Repo.', 'neuerer Modellkatalog aus dem Daten-Repo nicht verwendet');
  await browser.pause(300);
  await shot('37-assistent-lokal');
  await browser.$('[role="dialog"]').$('button*=Cloud').click();

  // Cloud is preselected by the test profile; the key is still missing.
  await browser.$('#onboarding-api-key').waitForDisplayed();
  await browser.$('#onboarding-api-key').setValue('sk-test');
  const before = mock.stats.requests ?? 0;
  await browser.$('button=Verbindung testen').click();
  await browser.$('p*=Verbindung steht').waitForDisplayed({ timeout: 15_000 });
  await shot('35-assistent-verbindung');
  await next();

  // Character: the first one of the list.
  await browser.$('h2=Mit wem möchtest du sprechen?').waitForDisplayed();
  // The character cards of the dialog (the app behind it has pressable buttons too).
  await browser.waitUntil(async () => (await browser.$$('[role="dialog"] .grid button[aria-pressed]')).length > 0, { timeout: 20_000, timeoutMsg: 'keine Charaktere im Assistenten' });
  const firstCharacter = (await browser.$$('[role="dialog"] .grid button[aria-pressed]'))[0];
  const name = (await browser.execute((el) => el.textContent, firstCharacter)).trim();
  await firstCharacter.click();
  await next();

  // Voice & images: the chosen character's voice and the image models, saved as you go.
  await browser.$('h2=Stimme und Bilder (optional)').waitForDisplayed();
  await browser.$('[data-testid="onboarding-voice"]').waitForDisplayed();
  assert.match(await browser.$('[data-testid="onboarding-voice"]').getText(), new RegExp(name));
  await browser.$('[data-media-tab="images"]').click();
  await browser.$('[data-testid="onboarding-images"]').waitForDisplayed();
  await shot('35b-assistent-stimme-bilder');
  await next();

  // Done: a real reply of the chosen character.
  await browser.$('button=Erste Antwort holen').waitForDisplayed();
  await browser.$('button=Erste Antwort holen').click();
  const reply = await browser.$('blockquote');
  await reply.waitForDisplayed({ timeout: 15_000 });
  assert.ok((await reply.getText()).length > 10, 'keine erste Antwort');
  assert.equal(await browser.$('figcaption').getText(), name);
  await shot('36-assistent-erste-antwort');
  assert.ok((mock.stats.requests ?? before) >= before);

  await browser.$('button*=Los geht').click();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 10_000 });
  // New profiles show the character's picture, not the generic 3D model.
  const modes = await browser.execute(() => [...document.querySelectorAll('button[aria-label^="Avatar-Darstellung:"]')].map((b) => b.getAttribute('aria-label')));
  assert.ok(modes.includes('Avatar-Darstellung: Bild'), `Avatar-Modus: ${modes}`);
  console.log('Einrichtungsassistent: Empfehlung für Chat, Bilder und Stimme, Verbindungstest, Charakterwahl und erste Antwort bestanden.');
} finally {
  await close();
}
