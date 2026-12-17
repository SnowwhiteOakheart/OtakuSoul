import type { PlayStyle } from '../types';
import { QUESTIONS, THINGS, answer, type Question, type Thing } from './things';

/**
 * "Who am I?" / twenty questions (B17), both ways round, all in code: the answers come from the
 * properties in `things.ts`, the character's questions from splitting the things still possible.
 * The model only comments.
 */
export const MAX_QUESTIONS = 20;

export const thingById = (id: string): Thing | undefined => THINGS.find((t) => t.id === id);

export interface Asked {
  question: Question;
  yes: boolean;
}

/** You guess: the character thinks of `secret`. */
export interface YouGuess {
  secret: string;
  asked: Asked[];
  /** Your wrong guesses (thing ids). */
  wrong: string[];
  /** `you` guessed it, `character` when the questions ran out. */
  winner: 'you' | 'character' | null;
}

export function startYouGuess(random: () => number): YouGuess {
  return { secret: THINGS[Math.floor(random() * THINGS.length)]!.id, asked: [], wrong: [], winner: null };
}

/** Questions and wrong guesses both use up one of the twenty. */
export const used = (g: { asked: Asked[]; wrong: string[] }) => g.asked.length + g.wrong.length;

export function ask(game: YouGuess, question: Question): YouGuess {
  if (game.winner || game.asked.some((a) => a.question === question)) return game;
  const yes = answer(thingById(game.secret)!, question);
  const next = { ...game, asked: [...game.asked, { question, yes }] };
  return used(next) >= MAX_QUESTIONS ? { ...next, winner: 'character' } : next;
}

export function guess(game: YouGuess, thingId: string): YouGuess {
  if (game.winner) return game;
  if (thingId === game.secret) return { ...game, winner: 'you' };
  const next = { ...game, wrong: [...game.wrong, thingId] };
  return used(next) >= MAX_QUESTIONS ? { ...next, winner: 'character' } : next;
}

/** The character guesses: you think of a thing and answer its questions. */
export interface CharacterGuesses {
  /** Things not yet guessed wrong; which still fit comes from the answers (`fitting`). */
  candidates: string[];
  asked: Asked[];
  wrong: string[];
  /** What it asks or guesses now. */
  pending: { kind: 'question'; question: Question } | { kind: 'guess'; thing: string } | null;
  /** `unknown`: your answers fit no thing it knows. */
  winner: 'you' | 'character' | 'unknown' | null;
}

export function startCharacterGuesses(style: PlayStyle, random: () => number): CharacterGuesses {
  return step({ candidates: THINGS.map((t) => t.id), asked: [], wrong: [], pending: null, winner: null }, style, random);
}

/** How many of your answers a thing contradicts. */
const misses = (thing: Thing, asked: Asked[]) => asked.filter((a) => answer(thing, a.question) !== a.yes).length;

/**
 * The things that still fit your answers best. One answer may be "wrong" (people disagree
 * whether a tomato is red or a horse lives outdoors), so a thing that misses once stays in
 * play when none fits all answers; two misses rule a thing out.
 */
export function fitting(game: Pick<CharacterGuesses, 'candidates' | 'asked'>): Thing[] {
  const things = game.candidates.map((id) => thingById(id)!);
  const fewest = Math.min(...things.map((t) => misses(t, game.asked)));
  return fewest > 1 ? [] : things.filter((t) => misses(t, game.asked) === fewest);
}

/** The questions not yet asked, scored by how evenly they split the candidates. */
function splits(candidates: Thing[], asked: Asked[]) {
  return QUESTIONS.filter((q) => !asked.some((a) => a.question === q)).map((question) => {
    const yes = candidates.filter((t) => answer(t, question)).length;
    return { question, worst: Math.max(yes, candidates.length - yes), useful: yes > 0 && yes < candidates.length };
  });
}

/**
 * Its next step: a guess when one thing is left (or the questions are nearly used up), else a
 * question. A skilled character takes the question that halves the candidates; a weaker one
 * often just takes any useful question, and sometimes guesses early.
 */
function step(game: CharacterGuesses, style: PlayStyle, random: () => number): CharacterGuesses {
  if (game.winner) return { ...game, pending: null };
  const things = fitting(game);
  if (things.length === 0) return { ...game, pending: null, winner: 'unknown' };
  const left = MAX_QUESTIONS - used(game);
  const guessNow = things.length === 1 || left <= 1 || (things.length <= 3 && random() > 0.4 + style.skill * 0.6);
  const options = splits(things, game.asked).filter((s) => s.useful);
  if (guessNow || options.length === 0) {
    const thing = things[Math.floor(random() * things.length)]!.id;
    return { ...game, pending: { kind: 'guess', thing } };
  }
  options.sort((a, b) => a.worst - b.worst);
  const careful = random() < 0.3 + style.skill * 0.7;
  const pick = careful ? options[0]! : options[Math.floor(random() * options.length)]!;
  return { ...game, pending: { kind: 'question', question: pick.question } };
}

/** Your answer to its question (yes/no) or to its guess (right/wrong). */
export function reply(game: CharacterGuesses, yes: boolean, style: PlayStyle, random: () => number): CharacterGuesses {
  const pending = game.pending;
  if (!pending || game.winner) return game;
  if (pending.kind === 'guess') {
    if (yes) return { ...game, pending: null, winner: 'character' };
    const after = { ...game, wrong: [...game.wrong, pending.thing], candidates: game.candidates.filter((id) => id !== pending.thing) };
    if (used(after) >= MAX_QUESTIONS) return { ...after, pending: null, winner: 'you' };
    return step(after, style, random);
  }
  const asked = [...game.asked, { question: pending.question, yes }];
  const after = { ...game, asked };
  if (used(after) >= MAX_QUESTIONS) return { ...after, pending: null, winner: fitting(after).length ? 'you' : 'unknown' };
  return step(after, style, random);
}
