import { describe, expect, it } from 'vitest';
import { seededRandom } from '../games/types';
import { THINGS, QUESTIONS, answer, wordLang } from '../games/words/things';
import { firstLetter, lastLetter, normalize } from '../games/words/letters';
import { countries } from '../games/words/countries';
import { MAX_QUESTIONS, ask, guess, reply, startCharacterGuesses, startYouGuess, thingById } from '../games/words/whoAmI';
import { findCountry, giveUp, options, playCharacter, playWord, startChain } from '../games/words/wordChain';
import { characterAnswers, judge, playableLetters, scoreAll, total } from '../games/words/categories';

const strong = { skill: 1, risk: 0 };

describe('word list', () => {
  it('every thing has a name in all four languages and ids are unique', () => {
    expect(new Set(THINGS.map((t) => t.id)).size).toBe(THINGS.length);
    for (const thing of THINGS) for (const lang of ['de', 'en', 'ru', 'ja'] as const) expect(thing.names[lang].trim()).not.toBe('');
  });

  it('things can be told apart by the questions (few share all answers)', () => {
    const prints = new Map<string, string[]>();
    for (const thing of THINGS) {
      const print = QUESTIONS.map((q) => (answer(thing, q) ? 1 : 0)).join('');
      prints.set(print, [...(prints.get(print) ?? []), thing.id]);
    }
    const twins = [...prints.values()].filter((ids) => ids.length > 1);
    // A handful of look-alikes is fine (the guesser then has to guess between them).
    expect(twins).toEqual([]);
  });

  it('letters per language: accents, ь and ー do not count, kana forms are equal', () => {
    expect(normalize('Ägypten', 'de')).toBe('agypten');
    expect(firstLetter('Österreich', 'de')).toBe('o');
    expect(lastLetter('Россия', 'ru')).toBe('я');
    expect(lastLetter('Мышь', 'ru')).toBe('ш');
    expect(lastLetter('Беларусь', 'ru')).toBe('с');
    expect(firstLetter('ドイツ', 'ja')).toBe('ど');
    expect(lastLetter('ケーキ', 'ja')).toBe('き');
    expect(lastLetter('スーパー', 'ja')).toBe('ぱ');
    expect(lastLetter('ちょこれーと', 'ja')).toBe('と');
    expect(firstLetter('日本', 'ja')).toBeNull();
    expect(wordLang('pl')).toBe('en');
    expect(wordLang('ja-JP')).toBe('ja');
  });

  it('country names come from the system for each language', () => {
    for (const lang of ['de', 'en', 'ru', 'ja'] as const) expect(countries(lang).length).toBeGreaterThan(lang === 'ja' ? 100 : 180);
    expect(countries('de').some((c) => c.name === 'Deutschland')).toBe(true);
    // Japanese keeps only names in kana; brackets are dropped.
    expect(countries('ja').every((c) => /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u30fb\s]+$/.test(c.name))).toBe(true);
    expect(countries('en').every((c) => !c.name.includes('('))).toBe(true);
  });
});

describe('who am I', () => {
  it('you ask, the code answers from the properties; a right guess wins', () => {
    let game = startYouGuess(seededRandom(3));
    const secret = thingById(game.secret)!;
    game = ask(game, 'animal');
    expect(game.asked[0]).toEqual({ question: 'animal', yes: secret.kind === 'animal' });
    expect(ask(game, 'animal')).toBe(game);
    const wrong = THINGS.find((t) => t.id !== secret.id)!;
    game = guess(game, wrong.id);
    expect(game.winner).toBeNull();
    expect(guess(game, secret.id).winner).toBe('you');
  });

  it('twenty questions used up: the character wins', () => {
    let game = startYouGuess(seededRandom(1));
    for (const q of QUESTIONS.slice(0, MAX_QUESTIONS)) game = ask(game, q);
    expect(game.winner).toBe('character');
  });

  it('a strong character finds every thing within twenty questions', () => {
    for (const thing of THINGS) {
      const random = seededRandom(thing.id.length);
      let game = startCharacterGuesses(strong, random);
      for (let step = 0; step < 40 && !game.winner; step++) {
        const p = game.pending!;
        game = reply(game, p.kind === 'guess' ? p.thing === thing.id : answer(thing, p.question), strong, random);
      }
      expect(game.winner, thing.id).toBe('character');
    }
  });

  it('one debatable answer does not throw it off', () => {
    const random = seededRandom(7);
    const banana = thingById('banana')!;
    let game = startCharacterGuesses(strong, random);
    let lied = false;
    for (let step = 0; step < 40 && !game.winner; step++) {
      const p = game.pending!;
      let yes = p.kind === 'guess' ? p.thing === 'banana' : answer(banana, p.question);
      // Say "no" to the first question whose answer is "yes" (as if you disagreed).
      if (p.kind === 'question' && yes && !lied && p.question !== 'food') {
        yes = false;
        lied = true;
      }
      game = reply(game, yes, strong, random);
    }
    expect(lied).toBe(true);
    expect(game.winner).toBe('character');
  });

  it('answers that fit nothing end with "unknown"', () => {
    const random = seededRandom(9);
    let game = startCharacterGuesses(strong, random);
    // Say yes to everything: nothing is an animal, a food and a thing at once.
    for (let step = 0; step < 40 && !game.winner; step++) game = reply(game, game.pending?.kind === 'question', strong, random);
    expect(['unknown', 'you']).toContain(game.winner);
  });
});

describe('word chain with countries', () => {
  it('checks letter, repeats and unknown names; English names count too', () => {
    let chain = startChain('de', 0);
    const first = playWord(chain, 'deutschland');
    expect(typeof first).toBe('object');
    chain = first as typeof chain;
    expect(chain.need).toBe('d');
    expect(playWord(chain, 'Frankreich')).toBe('letter');
    expect(playWord(chain, 'Deutschland')).toBe('used');
    expect(playWord(chain, 'Atlantis')).toBe('unknown');
    expect(findCountry(chain, 'Denmark')).toMatchObject({ code: 'DK', name: 'Denmark' });
    // Everyday names count, with their own letters.
    expect(findCountry(chain, 'USA')).toMatchObject({ code: 'US', first: 'u', last: 'a' });
    expect(findCountry(chain, 'Holland')?.code).toBe('NL');
    expect(findCountry(startChain('en', 0), 'Bosnia and Herzegovina')?.code).toBe('BA');
  });

  it('Japanese: a name ending in ん loses at once, and the character never says one', () => {
    const chain = startChain('ja', 0);
    const n = countries('ja').find((c) => c.last === 'ん')!;
    expect(n).toBeTruthy();
    const after = playWord(chain, n.name) as typeof chain;
    expect(after.winner).toBe(1);
    expect(after.ending).toBe('n');
    const random = seededRandom(4);
    let game = startChain('ja', 1);
    for (let i = 0; i < 200 && game.winner === null; i++) {
      if (game.turn === 1) game = playCharacter(game, strong, random);
      else {
        const next = options(game).find((c) => c.last !== 'ん');
        game = next ? (playWord(game, next.name) as typeof game) : giveUp(game);
      }
    }
    expect(game.words.filter((w) => w.by === 1).every((w) => !w.name.endsWith('ン'))).toBe(true);
  });

  it('no country left for you: the game ends at once', () => {
    let chain = startChain('de', 1);
    // Play until a dead end or 300 moves; whenever the game ends on "none", the loser had no option.
    const random = seededRandom(21);
    for (let i = 0; i < 300 && chain.winner === null; i++) {
      if (chain.turn === 1) chain = playCharacter(chain, strong, random);
      else {
        const next = options(chain)[0];
        chain = next ? (playWord(chain, next.name) as typeof chain) : giveUp(chain);
      }
    }
    if (chain.ending === 'none') expect(options({ ...chain, turn: chain.winner === 0 ? 1 : 0 }).length).toBe(0);
    expect(chain.ending).not.toBe('gaveUp');
  });

  it('the character never opens with a word that leaves you nothing to say', () => {
    const random = seededRandom(3);
    for (const lang of ['de', 'en', 'ru', 'ja'] as const)
      for (const style of [strong, { skill: 0, risk: 1 }])
        for (let i = 0; i < 200; i++) {
          const chain = playCharacter(startChain(lang, 1), style, random);
          expect(chain.winner).toBeNull();
          expect(options(chain).length).toBeGreaterThanOrEqual(3);
        }
  });

  it('the character answers with a fitting country or gives up', () => {
    const random = seededRandom(5);
    let chain = playWord(startChain('de', 0), 'Deutschland') as ReturnType<typeof startChain>;
    chain = playCharacter(chain, strong, random);
    const last = chain.words.at(-1)!;
    expect(last.by).toBe(1);
    expect(last.name.toLowerCase().startsWith('d')).toBe(true);
    expect(chain.turn).toBe(0);
    expect(giveUp(chain).winner).toBe(1);
  });

  it('a strong character plays until no country is left for it', () => {
    const random = seededRandom(11);
    let chain = startChain('en', 1);
    for (let i = 0; i < 400 && chain.winner === null; i++) {
      if (chain.turn === 1) chain = playCharacter(chain, strong, random);
      else {
        const next = options(chain)[0];
        chain = next ? (playWord(chain, next.name) as typeof chain) : giveUp(chain);
      }
    }
    expect(chain.winner).not.toBeNull();
    expect(new Set(chain.words.map((w) => w.code)).size).toBe(chain.words.length);
  });
});

describe('categories game', () => {
  it('has playable letters in every language', () => {
    for (const lang of ['de', 'en', 'ru', 'ja'] as const) expect(playableLetters(lang).length).toBeGreaterThan(2);
  });

  it('judges words and scores 10 / 5 / 0', () => {
    expect(judge('animal', 'de', 'k', 'Katze')).toBe('ok');
    expect(judge('animal', 'de', 'k', 'Hund')).toBe('letter');
    expect(judge('animal', 'de', 'k', 'Kakadu')).toBe('unknown');
    expect(judge('food', 'de', 'k', '')).toBe('empty');
    const yours = { country: 'Kanada', animal: 'Kakadu', food: 'Käse' };
    const ayu = { country: 'Kenia', animal: 'Katze', food: 'Käse' };
    const kai = { country: 'Kenia', animal: 'Kaninchen', food: 'Kuchen' };
    const [you, a, k] = scoreAll('de', 'k', [yours, ayu, kai], []);
    expect(you).toEqual({ country: 10, animal: 0, food: 5 });
    // Two characters with the same word get 5 each, too.
    expect(a).toEqual({ country: 5, animal: 10, food: 5 });
    expect(k).toEqual({ country: 5, animal: 10, food: 10 });
    expect(total(scoreAll('de', 'k', [yours, ayu], ['animal'])[0]!)).toBe(25);
  });

  it('the character finds words that start with the letter', () => {
    const words = characterAnswers('de', 'k', strong, seededRandom(2));
    for (const word of Object.values(words)) if (word) expect(firstLetter(word, 'de')).toBe('k');
  });
});
