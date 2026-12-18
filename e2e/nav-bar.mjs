// Navigation bar in Glow (rail) and Pop (tabs in the header): small, open on hover, pinned. Real
// pointer moves; the choice is saved; screenshots of every combination in dark and light, plus
// the smallest window with Russian labels.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, screenshotDir } from './harness.mjs';

const { browser, close } = await launch({ ui_style: 'glow', color_mode: 'dark', start_tab: 'home' });
const invoke = (command, args = {}) => browser.execute((cmd, payload) => window.__TAURI_INTERNALS__.invoke(cmd, payload), command, args);
const shot = (name) => browser.saveScreenshot(path.join(screenshotDir, `nav-${name}.png`));
const nav = () => browser.$('nav[data-nav-variant]');
const click = async (selector) => browser.execute((el) => el.click(), await browser.$(selector));
const key = (value) => browser.keys(['Control', value]);
const expanded = async (value, message) =>
  browser.waitUntil(async () => (await nav().getAttribute('data-nav-expanded')) === String(value), { timeout: 4000, timeoutMsg: message });
/** Moves the pointer to the middle of the window, away from the bar. */
const leave = async () => {
  const { x, y } = await browser.execute(() => ({ x: Math.round(innerWidth * 0.6), y: Math.round(innerHeight * 0.75) }));
  await browser.action('pointer').move({ x, y }).perform();
};
const settle = () => browser.pause(350);
const contentLeft = () => browser.execute(() => Math.round(document.querySelector('main').getBoundingClientRect().left));
const contentTop = () => browser.execute(() => Math.round(document.querySelector('main').getBoundingClientRect().top));
const openGeneral = async () => {
  await key(',');
  await browser.$('#settings-tab-general').waitForExist({ timeout: 10_000 });
  await click('#settings-tab-general');
  await browser.$('#setting-nav-mode').waitForExist({ timeout: 5000 });
};
/** Labels that are cut off or lie outside the window. */
const clipped = () =>
  browser.execute(() =>
    [...document.querySelectorAll('nav[data-nav-variant] button[title] > span:not(.sr-only)')]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const cut = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2;
        return (cut && getComputedStyle(el).overflow === 'hidden') || box.left < 0 || box.right > innerWidth;
      })
      .map((el) => el.textContent));

try {
  await nav().waitForExist({ timeout: 20_000 });
  await browser.setWindowSize(1280, 840);
  for (const [style, mode, label] of [['glow', 'dark'], ['glow', 'light', 'Hell'], ['pop', 'light'], ['pop', 'dark', 'Dunkel']]) {
    await openGeneral();
    if (label) await click(`button=${label}`);
    else await click(`[data-ui-style-option="${style}"]`);
    await browser.$(`nav[data-nav-variant="${style === 'glow' ? 'rail' : 'tabs'}"]`).waitForExist({ timeout: 5000 });
    const name = `${style}-${mode}`;

    // Small: hovering changes nothing.
    await click('[data-nav-mode-option="compact"]');
    await key('1');
    await leave();
    await settle();
    const [left, top] = [await contentLeft(), await contentTop()];
    await nav().$('button[title^="Chat"]').moveTo();
    await browser.pause(400);
    assert.equal(await nav().getAttribute('data-nav-expanded'), 'false', `${name}: klein klappt trotzdem auf`);
    await leave();
    await settle();
    await shot(`${name}-klein`);

    // Hover: opens over the content, which stays where it is, and closes again.
    await openGeneral();
    await click('[data-nav-mode-option="hover"]');
    await key('1');
    await nav().$('button[title^="Chat"]').moveTo();
    await expanded(true, `${name}: klappt beim Darüberfahren nicht auf`);
    await settle();
    assert.deepEqual([await contentLeft(), await contentTop()], [left, top], `${name}: Inhalt springt beim Aufklappen`);
    if (style === 'pop') assert.equal(await browser.$('[data-nav-panel]').isDisplayed(), true);
    await shot(`${name}-maus`);
    await leave();
    await expanded(false, `${name}: klappt nicht wieder zu`);

    // Pinned by the pin: pushes the content aside and is saved.
    await click('[data-nav-pin]');
    await expanded(true, `${name}: Nadel heftet nicht an`);
    await settle();
    assert.ok((await contentLeft()) > left || (await contentTop()) > top || style === 'pop', `${name}: angeheftet liegt auf dem Inhalt`);
    assert.deepEqual(await clipped(), [], `${name}: Beschriftung abgeschnitten`);
    await browser.waitUntil(async () => (await invoke('load_settings')).nav_pinned === true, { timeout: 5000, timeoutMsg: 'Nadel wird nicht gespeichert' });
    await shot(`${name}-angeheftet`);
    await click('[data-nav-pin]');
    await expanded(false, `${name}: Nadel löst nicht`);
    assert.equal(await nav().getAttribute('data-nav-mode'), 'hover');
  }

  // Keyboard focus opens the bar, Escape closes it (Pop is active).
  await key('1');
  await browser.execute(() => document.querySelector('header button')?.focus());
  await browser.keys(['Tab']);
  await expanded(true, 'Tastaturfokus klappt die Leiste nicht auf');
  await browser.keys(['Escape']);
  await expanded(false, 'Escape klappt die Leiste nicht zu');

  // Smallest window, Russian: every label stays readable.
  await browser.setWindowSize(960, 640);
  for (const style of ['pop', 'glow']) {
    const settings = await invoke('load_settings');
    await invoke('save_settings', { settings: { ...settings, ui_style: style, app_language: 'ru', nav_pinned: true } });
    await browser.refresh();
    await browser.$(`nav[data-nav-variant="${style === 'glow' ? 'rail' : 'tabs'}"][data-nav-mode="pinned"]`).waitForExist({ timeout: 20_000 });
    await browser.$('button[title^="Персонажи"]').waitForExist({ timeout: 10_000 });
    await settle();
    await shot(`${style}-ru-schmal-angeheftet`);
    assert.deepEqual(await clipped(), [], `${style}: russische Beschriftung abgeschnitten`);
    await click('[data-nav-pin]');
    await settle(); // the rail narrows first; the pointer would miss the tab
    await nav().$('button[title^="Чат"]').moveTo();
    await expanded(true, `${style}: klappt im schmalen Fenster nicht auf`);
    await settle();
    await shot(`${style}-ru-schmal-maus`);
    await leave();
  }
  console.log('Navigationsleiste: klein, per Maus, angeheftet, Tastatur und schmales Fenster in Glow und Pop bestanden.');
} finally {
  await close();
}
