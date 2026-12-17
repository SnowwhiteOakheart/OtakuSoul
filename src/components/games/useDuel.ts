import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import type { GameDef, MoveEvent } from '../../games/types';
import type { GameId } from '../../games/gameStore';
import type { CharacterProfile } from '../../types';
import { useGameTable } from './useGameTable';

interface DuelOptions {
  /** How long the character "thinks" before its move (ms). */
  thinkMs?: number;
  /** How often a moment gets a comment (0..1); default: ordinary moves 0.2, the rest always. */
  remarkChance?: (moment: MoveEvent) => number;
}

const defaultChance = (moment: MoveEvent) => (moment === 'move' ? 0.2 : 1);

/**
 * How long the character thinks before a move, like a person: never the same pause twice, a
 * little longer when there is more to weigh (`options` moves). At most 1.4 × `base` plus 400 ms.
 */
export function humanPause(options: number, base = 650): number {
  return Math.round(base * (0.6 + Math.random() * 0.8) + Math.min(400, Math.max(0, options - 1) * 25));
}

/**
 * A two-player game against the chat's character: who starts changes every game (the starter is
 * player 0), the character moves after a short pause, the end counts in the record, and moments
 * get a comment. The card only draws the board and calls `play`.
 */
export function useDuel<S, M>(game: GameId, def: GameDef<S, M>, character: CharacterProfile, options: DuelOptions = {}) {
  const { thinkMs = 650, remarkChance = defaultChance } = options;
  const table = useGameTable(game);
  const { comment, styleOf } = table;
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(game, character.id));
  const [humanStarts, setHumanStarts] = useState(true);
  const [state, setState] = useState<S>(() => def.init(2, Math.random));
  const human = humanStarts ? 0 : 1;
  const result = def.result(state);
  const characterTurn = !result && def.current(state) !== human;

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  }, [comment, character, record]);

  const play = (move: M) => {
    const before = state;
    if (def.result(before)) return;
    const byCharacter = def.current(before) !== human;
    const after = def.apply(before, move);
    if (after === before) return;
    const moment = def.describe(before, move, after);
    let recordNow = record;
    const end = def.result(after);
    if (end) {
      recordNow = addToRecord(game, character.id, end.winner === null ? null : end.winner !== human);
      setRecord(recordNow);
    }
    setState(after);
    if (Math.random() < remarkChance(moment)) comment({ moment, speaker: character, byCharacter, record: recordNow });
  };

  const characterMove = useEffectEvent(() => play(def.chooseMove(state, styleOf(character), Math.random)));
  useEffect(() => {
    if (!characterTurn) return;
    const timer = setTimeout(characterMove, Math.round(thinkMs * (0.6 + Math.random() * 0.8)));
    return () => clearTimeout(timer);
  }, [characterTurn, state, thinkMs]);

  const again = () => {
    setHumanStarts((h) => !h);
    setState(def.init(2, Math.random));
    comment({ moment: 'start', speaker: character, byCharacter: true, record });
  };

  return { ...table, state, human, result, characterTurn, play, again, record };
}
