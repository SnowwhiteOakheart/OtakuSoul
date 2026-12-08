import type React from 'react';
import { EAT_BITES_S } from '../../avatar/eatTimeline';
import type { PetMeal } from './usePetFeeding';

/**
 * Food on the pet window: the piece following the pointer while it is fed, and the meal at the
 * mouth (the food comes up and shrinks; crumbs, drops for tea, fall at each bite).
 */
export function PetFoodLayer({ meal, feedView }: { meal: PetMeal | null; feedView: { emoji: string; x: number; y: number } | null }) {
  return (
    <>
      {meal && (
        <div
          key={meal.id}
          aria-hidden
          style={{ position: 'fixed', left: meal.x, top: meal.y, width: 0, height: 0, pointerEvents: 'none', zIndex: 20 }}
        >
          <span
            className="pet-eat-food"
            style={
              {
                position: 'absolute',
                left: 0,
                top: 0,
                fontSize: 26,
                lineHeight: 1,
                '--pet-eat-from-x': `${meal.fromX}px`,
                '--pet-eat-from-y': `${meal.fromY}px`,
              } as React.CSSProperties
            }
          >
            {meal.emoji}
          </span>
          {EAT_BITES_S.flatMap((bite, i) =>
            [-9, 3, 11].map((dx, j) => (
              <span
                key={`${i}-${j}`}
                className={`pet-eat-crumb ${meal.drink ? 'bg-sky-300' : 'bg-amber-200'}`}
                style={
                  {
                    left: dx * 0.4,
                    top: 8,
                    animationDelay: `${bite + j * 0.04}s`,
                    '--pet-crumb-x': `${dx}px`,
                  } as React.CSSProperties
                }
              />
            )),
          )}
        </div>
      )}
      {feedView && (
        <div
          aria-hidden
          style={{
            position: 'fixed',
            left: feedView.x,
            top: feedView.y,
            transform: 'translate(-50%, -50%)',
            fontSize: 28,
            pointerEvents: 'none',
            zIndex: 20,
          }}
        >
          {feedView.emoji}
        </div>
      )}
    </>
  );
}
