// Pet and guest dance the same dance in step (P4): asked at the pet, both begin it, the guest
// follows a change, keeps the beat and stops with the pet.
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';
import { makeWaveVrma } from './tools/make-vrma.mjs';

const { browser, home, close } = await launch({ avatar_mode: '3d' });
// oxlint-disable-next-line no-underscore-dangle -- Tauri IPC in a disposable profile
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);

try {
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });
  // Real dances from the hub where the data repository is at hand, else two waves.
  const hub = path.resolve('../otakusoul-data/avatars/motions/cmu-dances');
  const lengths = {};
  for (const [name, seconds] of [['Salsa', 2], ['Macarena', 5]]) {
    const real = path.join(hub, `${name}.vrma`);
    const made = path.join(home, `${name}.vrma`);
    if (!existsSync(real)) writeFileSync(made, makeWaveVrma(seconds));
    await invoke('import_avatar_motion', { sourcePath: existsSync(real) ? real : made });
    await invoke('set_avatar_motion_role', { file: `${name}.vrma`, role: 'dance' });
    lengths[`${name}.vrma`] = existsSync(real) ? { Salsa: 2.6, Macarena: 7.8 }[name] : seconds;
  }
  const model = await invoke('import_vrm_model', { sourcePath: path.resolve('assets/vrm/Seed-san.vrm') });
  const profile = (await invoke('scan_characters'))[1];
  profile.card.data.extensions = { ...profile.card.data.extensions, custom_vrm: model.path };
  const saved = await invoke('save_character_card', { profile });
  await browser.execute((id) => {
    localStorage.setItem('otakusoul.desktopPetGuestCharacter', id);
    // The music of this computer must not set them dancing.
    localStorage.setItem('otakusoul.desktopPetPrefs', JSON.stringify({ hideInFullscreen: false, reactToDesktop: false, batterySaver: false }));
  }, saved.id);
  await browser.refresh();
  await browser.$('textarea[aria-label="Nachricht"]').waitForDisplayed({ timeout: 30_000 });

  await invoke('toggle_desktop_pet', { enable: true, placement: { width: 300, height: 440 } });
  await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 2, { timeout: 20_000 });
  await invoke('toggle_pet_guest', { enable: true, placement: { width: 300, height: 440 } });
  let pet;
  let guest;
  await browser.waitUntil(
    async () => {
      for (const handle of await browser.getWindowHandles()) {
        await browser.switchToWindow(handle);
        const url = await browser.getUrl();
        if (url.includes('guest=true')) guest = handle;
        else if (url.includes('pet=true')) pet = handle;
      }
      return !!pet && !!guest;
    },
    { timeout: 30_000, interval: 500, timeoutMsg: 'Pet oder Gast fehlt' },
  );
  for (const handle of [pet, guest]) {
    await browser.switchToWindow(handle);
    await browser.waitUntil(() => browser.execute(() => Number(document.querySelector('[data-motions]')?.getAttribute('data-motions')) >= 2), {
      timeout: 60_000,
      timeoutMsg: 'Tänze nicht geladen',
    });
  }

  const onRing = (label) =>
    browser.execute((text) => {
      const item = [...document.querySelectorAll('[data-pet-solid][aria-label]')].find((el) => el.getAttribute('aria-label') === text);
      item?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return !!item;
    }, label);
  const choose = async (label) => {
    await browser.switchToWindow(pet);
    // A real click anywhere closes the ring (someone working here): then it is opened again.
    await browser.waitUntil(
      async () => {
        await browser.execute(() => {
          if (!document.querySelector('[data-pet-radial]')) {
            document.querySelector('canvas')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 250 }));
          }
        });
        await browser.pause(400);
        if (!(await onRing('Tanzen'))) return false;
        await browser.pause(400);
        return onRing(label);
      },
      { timeout: 25_000, interval: 300, timeoutMsg: `„${label}“ nicht erreichbar` },
    );
  };
  const beatOf = async (handle) => {
    await browser.switchToWindow(handle);
    const [clip, at] = (await browser.execute(() => document.documentElement.dataset.petBeat ?? '')).split('@');
    return { clip, at: Number(at) };
  };
  /** Both dance this one; returns how far apart they are in their round (s). */
  const together = async (file) => {
    for (const handle of [pet, guest]) {
      await browser.waitUntil(async () => (await beatOf(handle)).clip === file, { timeout: 10_000, interval: 200, timeoutMsg: `${handle === pet ? 'Pet' : 'Gast'} tanzt ${file} nicht` });
    }
    await browser.pause(2500);
    const [a, b] = [await beatOf(pet), await beatOf(guest)];
    const gap = Math.abs(a.at - b.at) / 1000 % lengths[file];
    return Math.min(gap, Math.abs(lengths[file] - gap));
  };

  const gaps = [];
  for (const name of ['Macarena', 'Salsa']) {
    await choose(name);
    gaps.push(await together(`${name}.vrma`));
    assert.ok(gaps.at(-1) < 0.15, `${name}: Pet und Gast sind ${gaps.at(-1).toFixed(2)} s auseinander`);
  }
  for (const [handle, name] of [[pet, 'pet'], [guest, 'gast']]) {
    await browser.switchToWindow(handle);
    await browser.saveScreenshot(path.join(screenshotDir, `149-tanz-zu-zweit-${name}.png`));
  }
  await choose('Aufhören zu tanzen');
  for (const handle of [pet, guest]) {
    await browser.waitUntil(async () => !(await beatOf(handle)).clip, { timeout: 8000, interval: 200, timeoutMsg: `${handle === pet ? 'Pet' : 'Gast'} hört nicht auf` });
  }
  console.log(`Pet und Gast tanzen zusammen: Abstand ${gaps.map((gap) => `${Math.round(gap * 1000)} ms`).join(', ')}.`);
} finally {
  await close();
}
