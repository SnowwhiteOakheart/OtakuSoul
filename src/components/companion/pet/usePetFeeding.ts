import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { TranslationKey } from '../../../i18n';
import { IS_GUEST_PET } from '../../../services/desktopPet';
import { EAT_TOTAL_S } from '../../avatar/eatTimeline';
import type { PetBehavior, PetHang } from '../petBehavior';
import { atMouth, EAT_DWELL_MS, FEED_TIMEOUT_MS, type PetFood } from '../petFood';
import type { PetLife } from './usePetLife';

interface UsePetFeedingArgs {
  behavior: PetBehavior;
  say: (text: string, ms?: number) => void;
  lifeRef: React.RefObject<PetLife>;
  tRef: React.RefObject<(key: TranslationKey) => string>;
  /** Where the head ends (share of the window height). */
  headEnd: () => number;
  /** Where the head is sideways (share of the width; it turns aside when it sits). */
  headSide: () => number;
  applyHormoneInteraction: (type: string) => Promise<void>;
  /** Held up: a meal being eaten is lost. */
  hang: PetHang | null;
}

/** The food being eaten, at the mouth (window px); a 3D figure's hand brings it up from below. */
export interface PetMeal {
  id: number;
  emoji: string;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  drink: boolean;
}

export interface PetFeeding {
  /** Food is on the pointer (the menu offers to stop). */
  isFeeding: boolean;
  /** The food on the pointer, where it is drawn. */
  feedView: { emoji: string; x: number; y: number } | null;
  meal: PetMeal | null;
  startFeeding: (food: PetFood) => void;
  stopFeeding: () => void;
  /** The figure eats what is on the pointer (nothing without food). */
  eatFood: () => void;
  /** Whether food is on the pointer right now (for callbacks that must not wait for a render). */
  hasFood: () => boolean;
  /** The pointer moved (window px): the food follows it; at the mouth for a moment, it is eaten. */
  feedPointer: (x: number, y: number, inside: boolean, away: boolean) => void;
}

/** Feeding (`petFood.ts`): food on the pointer, eaten at the mouth, and what the figure says after. */
export function usePetFeeding({ behavior, say, lifeRef, tRef, headEnd, headSide, applyHormoneInteraction, hang }: UsePetFeedingArgs): PetFeeding {
  /** The food on the pointer (null: not feeding), when it reached the mouth, and where it is drawn. */
  const feedRef = useRef<{ food: PetFood; until: number; atMouthSince: number | null } | null>(null);
  const [feedView, setFeedView] = useState<{ emoji: string; x: number; y: number } | null>(null);
  const [isFeeding, setFeeding] = useState(false);
  const stopFeeding = useCallback(() => {
    feedRef.current = null;
    setFeedView(null);
    setFeeding(false);
  }, []);
  const startFeeding = useCallback((food: PetFood) => {
    feedRef.current = { food, until: performance.now() + FEED_TIMEOUT_MS, atMouthSince: null };
    setFeeding(true);
  }, []);
  const [meal, setMeal] = useState<PetMeal | null>(null);
  const mealTimer = useRef<number | null>(null);
  /** Lifted while eating: the meal is gone (not drawn) and it says nothing about how it tasted. */
  const mealLost = useRef(false);
  const eatFood = useCallback(() => {
    const feeding = feedRef.current;
    if (!feeding) return;
    stopFeeding();
    const taste = lifeRef.current.meal(feeding.food.id);
    // A lost rock-paper-scissors match is paid with this snack.
    const paid = lifeRef.current.settleDebt();
    behavior.eat(performance.now(), taste);
    // At the mouth: just above where the head ends, a little to the figure's right hand (left on screen).
    const { innerWidth: width, innerHeight: height } = window;
    const hand = behavior.canHang;
    setMeal((was) => ({
      id: (was?.id ?? 0) + 1,
      emoji: feeding.food.emoji,
      x: width * headSide() - (hand ? 0.02 * height : 0),
      y: (headEnd() - 0.02) * height,
      fromX: hand ? -0.06 * height : 0,
      fromY: hand ? 0.28 * height : 0,
      drink: feeding.food.id === 'tea',
    }));
    if (mealTimer.current !== null) window.clearTimeout(mealTimer.current);
    mealLost.current = false;
    // When it has finished, it says how it liked it.
    mealTimer.current = window.setTimeout(() => {
      mealTimer.current = null;
      setMeal(null);
      if (IS_GUEST_PET || mealLost.current) return;
      const pick = Math.random() < 0.5;
      const key: TranslationKey = paid
        ? 'pet.rps.paid'
        : taste === 'favorite'
          ? pick ? 'pet.eatFavorite1' : 'pet.eatFavorite2'
          : taste === 'disliked'
            ? pick ? 'pet.eatDisliked1' : 'pet.eatDisliked2'
            : taste === 'again'
              ? 'pet.eatAgain'
              : pick ? 'pet.eatReply1' : 'pet.eatReply2';
      say(tRef.current(key));
    }, EAT_TOTAL_S * 1000);
    void applyHormoneInteraction('feed');
  }, [behavior, say, stopFeeding, applyHormoneInteraction, headEnd, headSide, lifeRef, tRef]);
  useEffect(
    () => () => {
      if (mealTimer.current !== null) window.clearTimeout(mealTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (hang) mealLost.current = true;
  }, [hang]);
  const hasFood = useCallback(() => feedRef.current !== null, []);
  const feedPointer = useCallback(
    (x: number, y: number, inside: boolean, away: boolean) => {
      const feeding = feedRef.current;
      if (!feeding) return;
      const at = performance.now();
      if (at > feeding.until || away) {
        stopFeeding();
      } else if (inside) {
        setFeedView({ emoji: feeding.food.emoji, x, y });
        if (atMouth(x, y, window.innerWidth, window.innerHeight, headEnd(), headSide())) {
          feeding.atMouthSince ??= at;
          if (at - feeding.atMouthSince >= EAT_DWELL_MS) eatFood();
        } else {
          feeding.atMouthSince = null;
        }
      } else {
        setFeedView(null);
        feeding.atMouthSince = null;
      }
    },
    [stopFeeding, eatFood, headEnd, headSide],
  );
  return { isFeeding, feedView, meal, startFeeding, stopFeeding, eatFood, hasFood, feedPointer };
}
