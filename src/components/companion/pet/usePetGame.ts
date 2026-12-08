import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { api } from '../../../services/api';
import { IS_GUEST_PET, PET_REMARK_EVENT, type PetPrefs, type PetRemark, type PetScreen } from '../../../services/desktopPet';
import type { PetEvent } from '../../../types/generated/PetEvent';
import type { PetBehavior } from '../petBehavior';
import { gameLine } from './gameLines';
import { GameSession } from './gameSession';

/** How often the time played is looked at. */
const GAME_POLL_MS = 30_000;

interface UsePetGameArgs {
  behavior: PetBehavior;
  screen: PetScreen;
  /** The pet steps back now (not drawn). */
  away: boolean;
  prefsRef: React.RefObject<PetPrefs>;
  speakingRef: React.RefObject<boolean>;
  say: (text: string) => void;
}

/**
 * The pet and fullscreen games: shown over one (called there with its shortcut, or not hiding in
 * fullscreen) it keeps still and quiet; it greets the game once, suggests a break after long
 * play and asks how it went afterwards. With remarks on the model words that (the game's name
 * only with "comment programs"); a local model is not started for it while the game runs.
 */
export function usePetGame({ behavior, screen, away, prefsRef, speakingRef, say }: UsePetGameArgs): void {
  const inGame = !IS_GUEST_PET && !away && screen.fullscreen && !screen.locked;
  useEffect(() => {
    behavior.setGame(inGame, performance.now());
  }, [behavior, inGame]);

  const remark = useCallback(
    (event: PetEvent, minutes?: number) => {
      const prefs = prefsRef.current;
      if (IS_GUEST_PET || !prefs.chatBubbles || speakingRef.current) return;
      if (!prefs.eventRemarks) {
        const line = gameLine(event, minutes);
        if (line) say(line);
        return;
      }
      void api
        .getPetLastApp()
        .catch(() => '')
        .then((app) => {
          const ask: PetRemark = { event, minutes, quiet: event !== 'gameOver' };
          if (prefsRef.current.commentPrograms && app) ask.detail = app;
          return emitTo('main', PET_REMARK_EVENT, ask);
        })
        .catch(() => {});
    },
    [prefsRef, speakingRef, say],
  );

  // Called into a game with the shortcut: it says hello there once (not again after a short
  // look at the desktop; the wish outlasts it).
  const called = inGame && screen.summoned;
  const greeted = useRef(false);
  useEffect(() => {
    if (!screen.summoned) greeted.current = false;
    if (!called || greeted.current) return;
    greeted.current = true;
    remark('game');
  }, [called, screen.summoned, remark]);

  // The time played: a break after long play (only while shown), "how did it go?" afterwards.
  const stateRef = useRef({ fullscreen: false, shown: false, remark });
  useEffect(() => {
    stateRef.current = { fullscreen: screen.fullscreen && !screen.locked, shown: !away, remark };
  });
  useEffect(() => {
    if (IS_GUEST_PET) return undefined;
    const session = new GameSession();
    const look = () => {
      const { fullscreen, shown, remark: tell } = stateRef.current;
      const news = session.update(Date.now(), fullscreen, shown);
      if (news?.kind === 'long') tell('gameLong', news.minutes);
      else if (news?.kind === 'over' && shown) tell('gameOver', news.minutes);
    };
    const timer = window.setInterval(look, GAME_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);
}
