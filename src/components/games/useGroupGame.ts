import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import type { GameDef, MoveEvent } from '../../games/types';
import type { GameId } from '../../games/gameStore';
import type { CharacterProfile } from '../../types';
import { useGameTable } from './useGameTable';

/** The user is player 0, the characters follow in the order of the chat. */
export const HUMAN = 0;

interface GroupOptions<S, M> {
  thinkMs?: number;
  /** Whom a strong move hit (a player index), for the comment; null = nobody in particular. */
  victim?: (before: S, move: M, after: S) => number | null;
  /** How often a moment gets a comment (0..1); default: win and strong always, the rest never. */
  remarkChance?: (moment: MoveEvent) => number;
}

const defaultChance = (moment: MoveEvent) => (moment === 'win' || moment === 'strong' ? 1 : 0);

/**
 * A game of the user with every character of the chat: the characters take their turns step by
 * step, a win counts for the winner (the user's win as a loss for each character), and the one
 * who did something, or the one it happened to, comments on it.
 */
export function useGroupGame<S, M>(game: GameId, def: GameDef<S, M>, joined: CharacterProfile[], options: GroupOptions<S, M> = {}) {
  const { thinkMs = 700, victim, remarkChance = defaultChance } = options;
  const table = useGameTable(game);
  const { comment, styleOf, nameOf } = table;
  // The players of this game (the card starts over when they change).
  const [characters] = useState(joined);
  const players = characters.length + 1;
  const host = characters[0]!;
  const [round, setRound] = useState(0);
  const [state, setState] = useState<S>(() => def.init(players, Math.random));
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(game, host.id));
  const result = def.result(state);
  const current = def.current(state);
  const myTurn = !result && current === HUMAN;
  const charOf = (player: number) => characters[player - 1]!;

  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    comment({ moment: 'start', speaker: host, byCharacter: true, record });
  }, [comment, host, record]);

  const play = (move: M) => {
    const before = state;
    if (def.result(before)) return;
    const after = def.apply(before, move);
    if (after === before) return;
    const moment = def.describe(before, move, after);
    const records = new Map<string, GameRecord>();
    const end = def.result(after);
    if (end && end.winner !== null) {
      if (end.winner === HUMAN) for (const c of characters) records.set(c.id, addToRecord(game, c.id, false));
      else records.set(charOf(end.winner).id, addToRecord(game, charOf(end.winner).id, true));
      if (records.has(host.id)) setRecord(records.get(host.id)!);
    }
    setState(after);
    if (Math.random() >= remarkChance(moment)) return;
    const actor = end && end.winner !== null ? end.winner : def.current(before);
    const other = moment === 'strong' ? (victim?.(before, move, after) ?? null) : null;
    // The actor speaks if it is a character, else the one it happened to (or the first one).
    const speakerIndex = actor !== HUMAN ? actor : other !== null && other !== HUMAN ? other : 1;
    const counterpart = actor !== HUMAN ? other : actor;
    const speaker = charOf(speakerIndex);
    comment({
      moment,
      speaker,
      byCharacter: actor !== HUMAN,
      opponent: counterpart !== null && counterpart !== HUMAN && counterpart !== speakerIndex ? nameOf(charOf(counterpart)) : undefined,
      record: records.get(speaker.id) ?? loadRecord(game, speaker.id),
    });
  };

  const characterMove = useEffectEvent(() => play(def.chooseMove(state, styleOf(charOf(def.current(state))), Math.random)));
  useEffect(() => {
    if (result || current === HUMAN) return;
    const timer = setTimeout(characterMove, thinkMs);
    return () => clearTimeout(timer);
  }, [result, current, state, thinkMs]);

  const again = () => {
    const next = round + 1;
    setRound(next);
    setState(def.init(players, Math.random, next % players));
    comment({ moment: 'start', speaker: host, byCharacter: true, record });
  };

  const playerName = (player: number, you: string) => (player === HUMAN ? you : nameOf(charOf(player)));
  return { ...table, characters, players, host, state, result, current, myTurn, play, again, record, playerName };
}
