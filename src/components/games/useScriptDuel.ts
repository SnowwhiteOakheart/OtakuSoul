import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { addToRecord, loadRecord, type GameRecord } from '../../games/gamePrefs';
import { aiMove, playMove, startGame } from '../../games/script/runtime';
import type { ScriptGameInfo } from '../../games/script/catalog';
import type { ScriptSnapshot } from '../../games/script/validate';
import type { CharacterProfile } from '../../types';
import { useGameTable } from './useGameTable';
import { humanPause } from './useDuel';

/**
 * An own game (script) against the chat's character, like `useDuel` but every step goes through
 * the sandbox: start, each move, the character's choice. Who starts changes every game; the
 * character waits a little like someone thinking (longer when there is more to weigh); a broken
 * script stops the game with its error instead of freezing the card.
 */
export function useScriptDuel(game: ScriptGameInfo, title: string, character: CharacterProfile) {
  const table = useGameTable(game.id, title);
  const { comment, styleOf } = table;
  const [record, setRecord] = useState<GameRecord>(() => loadRecord(game.id, character.id));
  const [humanStarts, setHumanStarts] = useState(true);
  const [snapshot, setSnapshot] = useState<ScriptSnapshot | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const human = humanStarts ? 0 : 1;
  /** A newer game or a closed card drops answers still on their way. */
  const round = useRef(0);

  const begin = useCallback(
    async (nextRecord: GameRecord) => {
      const mine = ++round.current;
      const started = await startGame(game.code);
      if (mine !== round.current) return;
      setBusy(false);
      if (!started.ok) {
        setError(started.error);
        return;
      }
      setSnapshot(started.value);
      comment({ moment: 'start', speaker: character, byCharacter: true, record: nextRecord });
    },
    [game.code, comment, character],
  );

  // The first game starts with the card; a closed card drops what is still on its way.
  const first = useEffectEvent(() => void begin(record));
  useEffect(() => {
    first();
    return () => {
      round.current += 1;
    };
  }, []);

  const result = snapshot?.result ?? null;
  const characterTurn = !!snapshot && !result && snapshot.current !== human;

  const play = useCallback(
    async (before: ScriptSnapshot, move: number) => {
      if (before.result || move < 0 || move >= before.legal.length) return;
      const mine = round.current;
      const byCharacter = before.current !== human;
      setBusy(true);
      const after = await playMove(game.code, before, move);
      if (mine !== round.current) return;
      setBusy(false);
      if (!after.ok) {
        setError(after.error);
        return;
      }
      const next = after.value;
      let recordNow = record;
      if (next.result) {
        recordNow = addToRecord(game.id, character.id, next.result.winner === null ? null : next.result.winner !== human);
        setRecord(recordNow);
      }
      setSnapshot(next);
      if (next.event !== 'move' || Math.random() < 0.2) comment({ moment: next.event, speaker: character, byCharacter, record: recordNow });
    },
    [game.code, game.id, character, human, record, comment],
  );

  // The character's turn: think a moment, let the game AI choose, play it.
  useEffect(() => {
    if (!characterTurn || busy || error || !snapshot) return;
    const mine = round.current;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const move = await aiMove(game.code, snapshot, styleOf(character));
      if (cancelled || mine !== round.current) return;
      await play(snapshot, move);
    }, humanPause(snapshot.legal.length));
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [characterTurn, busy, error, snapshot, game.code, styleOf, character, play]);

  const again = () => {
    setHumanStarts((h) => !h);
    setSnapshot(null);
    setBusy(true);
    setError(null);
    void begin(record);
  };

  /** The user's move (`legal` index), only on the user's turn. */
  const move = (index: number) => {
    if (!snapshot || busy || characterTurn || error) return;
    void play(snapshot, index);
  };

  return { ...table, snapshot, human, result, characterTurn, busy, error, move, again, record };
}
