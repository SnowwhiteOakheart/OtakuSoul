import type { GameMoment } from '../types/generated/GameMoment';
import type { TranslationKey } from '../i18n/types';

/**
 * Fixed lines for the character's comments when no model words them (comments with the model off,
 * a reply still running, no model reachable). Keys `games.line.<moment>.<who><n>`.
 */
const LINES: Record<GameMoment, { character: TranslationKey[]; user: TranslationKey[] }> = {
  start: { character: ['games.line.start.1', 'games.line.start.2', 'games.line.start.3'], user: [] },
  threat: {
    character: ['games.line.threat.character1', 'games.line.threat.character2'],
    user: ['games.line.threat.user1', 'games.line.threat.user2'],
  },
  block: {
    character: ['games.line.block.character1', 'games.line.block.character2'],
    user: ['games.line.block.user1', 'games.line.block.user2'],
  },
  move: {
    character: ['games.line.move.character1', 'games.line.move.character2'],
    user: ['games.line.move.user1', 'games.line.move.user2'],
  },
  win: {
    character: ['games.line.win.character1', 'games.line.win.character2'],
    user: ['games.line.win.user1', 'games.line.win.user2'],
  },
  draw: { character: ['games.line.draw.1', 'games.line.draw.2'], user: [] },
  hit: {
    character: ['games.line.hit.character1', 'games.line.hit.character2'],
    user: ['games.line.hit.user1', 'games.line.hit.user2'],
  },
  sunk: {
    character: ['games.line.sunk.character1', 'games.line.sunk.character2'],
    user: ['games.line.sunk.user1', 'games.line.sunk.user2'],
  },
  caught: {
    character: ['games.line.caught.character1', 'games.line.caught.character2'],
    user: ['games.line.caught.user1', 'games.line.caught.user2'],
  },
  honest: {
    character: ['games.line.honest.character1', 'games.line.honest.character2'],
    user: ['games.line.honest.user1', 'games.line.honest.user2'],
  },
  maexchen: {
    character: ['games.line.maexchen.character1', 'games.line.maexchen.character2'],
    user: ['games.line.maexchen.user1', 'games.line.maexchen.user2'],
  },
  strong: {
    character: ['games.line.strong.character1', 'games.line.strong.character2'],
    user: ['games.line.strong.user1', 'games.line.strong.user2'],
  },
  miss: {
    character: ['games.line.miss.character1', 'games.line.miss.character2'],
    user: ['games.line.miss.user1', 'games.line.miss.user2'],
  },
  stuck: {
    character: ['games.line.stuck.character1', 'games.line.stuck.character2'],
    user: ['games.line.stuck.user1', 'games.line.stuck.user2'],
  },
};

/** A fixed line for this moment; `random` returns [0, 1). */
export function gameLineKey(moment: GameMoment, byCharacter: boolean, random: () => number = Math.random): TranslationKey {
  const set = LINES[moment];
  const pool = byCharacter || set.user.length === 0 ? set.character : set.user;
  return pool[Math.floor(random() * pool.length)]!;
}

/** The avatar's mood for a moment (GoEmotions name, see `manualEmotion`). */
export function gameEmotion(moment: GameMoment, byCharacter: boolean): string | null {
  switch (moment) {
    case 'win':
      return byCharacter ? 'pride' : 'disappointment';
    case 'threat':
      return byCharacter ? 'amusement' : 'surprise';
    case 'block':
      return byCharacter ? 'joy' : 'annoyance';
    case 'draw':
      return 'neutral';
    case 'start':
      return 'excitement';
    case 'hit':
      return byCharacter ? 'joy' : 'annoyance';
    case 'sunk':
      return byCharacter ? 'pride' : 'sadness';
    case 'caught':
      return byCharacter ? 'amusement' : 'embarrassment';
    case 'honest':
      return byCharacter ? 'pride' : 'surprise';
    case 'strong':
      return byCharacter ? 'pride' : 'annoyance';
    case 'maexchen':
      return byCharacter ? 'excitement' : 'nervousness';
    case 'miss':
      return byCharacter ? 'embarrassment' : 'amusement';
    case 'stuck':
      return byCharacter ? 'nervousness' : 'excitement';
    default:
      return null;
  }
}
