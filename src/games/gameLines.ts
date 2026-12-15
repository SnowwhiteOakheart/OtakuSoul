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
    default:
      return null;
  }
}
