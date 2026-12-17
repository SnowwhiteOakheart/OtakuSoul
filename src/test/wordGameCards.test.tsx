// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);

import { useAppStore } from '../store/useAppStore';
import { GameArea } from '../components/games/GameArea';
import { ROUND_SECONDS } from '../components/games/CategoriesCard';
import { useGameStore, type GameId } from '../games/gameStore';
import { loadRecord } from '../games/gamePrefs';
import { resetApiMocks } from './mockApi';
import type { CharacterProfile } from '../types';

const character = {
  id: 'ayu',
  card: { spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Ayu', description: 'Schüchtern.', personality: 'shy', tags: [] } },
} as unknown as CharacterProfile;

const open = (game: GameId | null) => {
  useGameStore.setState({ chatId: 'chat-1', game });
  render(<GameArea />);
};
const wait = async (steps = 1) => {
  for (let i = 0; i < steps; i++)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
};
const typeInto = (selector: string, value: string) => fireEvent.change(document.querySelector(selector)!, { target: { value } });
const status = () => document.querySelector('[data-game-status]')!.textContent ?? '';

beforeEach(() => {
  resetApiMocks();
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useAppStore.setState({ activeChatId: 'chat-1', activeCharacter: character, appLanguage: 'de' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  useGameStore.setState({ chatId: null, game: null });
});

describe('word games in the chat', () => {
  it('the picker offers the three word games', () => {
    open(null);
    for (const id of ['whoAmI', 'wordChain', 'categories']) expect(document.querySelector(`[data-game-pick="${id}"]`)).not.toBeNull();
  });

  it('who am I: you ask, the character answers after a moment; a right guess wins', async () => {
    // The character thinks of the first thing of the list: the cat.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    open('whoAmI');
    fireEvent.click(document.querySelector('[data-whoami-mode="youGuess"]')!);
    fireEvent.click(document.querySelector('[data-whoami-question="animal"]')!);
    expect(document.querySelector('[data-whoami-reply]')).toBeNull();
    await wait(2);
    expect(document.querySelector('[data-whoami-reply]')!.textContent).toContain('Ja');
    expect(status()).toContain('19');
    typeInto('[data-whoami-guess]', 'Hund');
    fireEvent.submit(document.querySelector('[data-whoami-guess]')!.closest('form')!);
    await wait(2);
    expect(status()).toContain('18');
    typeInto('[data-whoami-guess]', 'katze');
    fireEvent.submit(document.querySelector('[data-whoami-guess]')!.closest('form')!);
    await wait(2);
    expect(status()).toContain('Katze');
    expect(loadRecord('whoAmI', 'ayu').lost).toBe(1);
  });

  it('who am I: the character asks and guesses what you think of', async () => {
    open('whoAmI');
    fireEvent.click(document.querySelector('[data-whoami-mode="characterGuesses"]')!);
    // You think of the banana and answer honestly: food, fruit, sweet, yellow.
    for (let i = 0; i < 25 && !document.querySelector('[data-game-again], [data-whoami-reveal]'); i++) {
      await wait(2);
      const asks = document.querySelector('[data-whoami-asks]');
      if (!asks) continue;
      const text = asks.textContent ?? '';
      const guessed = /rät: Ist es (.+)\?/.exec(text)?.[1];
      const yes = guessed ? guessed === 'Banane' : /Kann man es essen|Ist es Obst|Schmeckt es süß|meistens gelb/.test(text);
      fireEvent.click(document.querySelector(`[data-whoami-answer="${yes ? 'yes' : 'no'}"]`)!);
    }
    expect(status()).toContain('hat es erraten');
    expect(loadRecord('whoAmI', 'ayu').won).toBe(1);
  });

  it('word chain: checks your country, the character answers with the right letter', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    open('wordChain');
    await wait(3);
    if (!document.querySelector('[data-chain-words] li')) {
      typeInto('[data-chain-input]', 'Atlantis');
      fireEvent.submit(document.querySelector('[data-chain-input]')!.closest('form')!);
      expect(document.querySelector('[data-chain-problem="unknown"]')).not.toBeNull();
      typeInto('[data-chain-input]', 'Kanada');
      fireEvent.submit(document.querySelector('[data-chain-input]')!.closest('form')!);
      await wait(3);
    }
    const words = [...document.querySelectorAll('[data-chain-words] li')].map((li) => li.textContent ?? '');
    expect(words.length).toBeGreaterThanOrEqual(1);
    const last = document.querySelector('[data-chain-words] li:last-child')!;
    expect(last.getAttribute('data-chain-by')).toBe('character');
    // A word with the wrong letter does not count.
    typeInto('[data-chain-input]', words.includes('Deutschland') ? 'Frankreich' : 'Deutschland');
    fireEvent.submit(document.querySelector('[data-chain-input]')!.closest('form')!);
    expect(document.querySelector('[data-chain-problem]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-chain-giveup]')!);
    expect(status()).toContain('Ayu gewinnt');
    expect(loadRecord('wordChain', 'ayu').won).toBe(1);
  });

  it('word chain: when the character cannot go on, you win and it sounds beaten', async () => {
    // A random of 0 makes the character "blank" on its first answer after your word.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    open('wordChain');
    await wait(3);
    if (document.querySelector('[data-chain-words] li')) return; // the character began; covered above
    typeInto('[data-chain-input]', 'Kanada');
    fireEvent.submit(document.querySelector('[data-chain-input]')!.closest('form')!);
    await wait(3);
    expect(status()).toMatch(/fällt kein Land mehr ein|kein Land mehr/);
    expect(loadRecord('wordChain', 'ayu').lost).toBe(1);
    // The fixed line comes from the character's side of "stuck" (it gives up), not a victory line.
    expect(document.querySelector('[data-game-remark]')!.textContent).toMatch(/Mir fällt nichts mehr ein|ich geb auf/);
  });

  it('categories: three rounds, unknown words can count, the clock calls stop', async () => {
    open('categories');
    const letter = document.querySelector('[data-categories-letter]')!.textContent!.toLowerCase();
    expect(letter).toMatch(/^\p{L}$/u);
    typeInto('[data-categories-input="animal"]', `${letter}xyzquatsch`);
    fireEvent.click(document.querySelector('[data-categories-stop]')!);
    expect(document.querySelector('[data-categories-result]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-categories-accept="animal"]')!);
    expect(document.querySelector('[data-categories-standing]')!.textContent).toMatch(/Du (10|5)/);
    // Round two: nobody presses stop, the clock runs out.
    fireEvent.click(document.querySelector('[data-categories-next]')!);
    await wait(ROUND_SECONDS + 1);
    expect(status()).toContain('ruft: Stopp');
    // Last round: you may still let a word count before the result is decided.
    fireEvent.click(document.querySelector('[data-categories-next]')!);
    const third = document.querySelector('[data-categories-letter]')!.textContent!.toLowerCase();
    typeInto('[data-categories-input="food"]', `${third}quatschessen`);
    fireEvent.click(document.querySelector('[data-categories-stop]')!);
    expect(document.querySelector('[data-categories-next]')).toBeNull();
    expect(document.querySelector('[data-game-again]')).toBeNull();
    expect(loadRecord('categories', 'ayu')).toEqual({ won: 0, lost: 0, drawn: 0 });
    const before = document.querySelector('[data-categories-standing]')!.textContent;
    fireEvent.click(document.querySelector('[data-categories-accept="food"]')!);
    expect(document.querySelector('[data-categories-standing]')!.textContent).not.toBe(before);
    fireEvent.click(document.querySelector('[data-categories-finish]')!);
    expect(document.querySelector('[data-game-again]')).not.toBeNull();
    const record = loadRecord('categories', 'ayu');
    expect(record.won + record.lost + record.drawn).toBe(1);
  });
});
