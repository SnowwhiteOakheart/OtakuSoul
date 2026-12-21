import type React from 'react';
import { DRAW_S, heartAt, KNOCK_HITS_S, SIP_EVERY_S, type PetHands } from '../../avatar/handTimeline';
import type { PetWeather } from '../../../services/desktopPet';
import { BallPicture } from '../PetBall';
import { BUILD_MS, type PetBuild, type PetFx } from '../petBehavior';

/**
 * Things around the figure, drawn by the pet window for every model format: effects (hearts,
 * stars, sparkles, confetti, a thought), what the hands hold (a letter, a book), a night cap, an
 * umbrella or a scarf with the weather, and a sandcastle beside it. Inside the figure's box, so
 * hops and the sitting drop move them along; positions are shares of the window's height.
 *
 * Every animation runs once (see `App.css`, `.pet-fx-*`): no endless repainting.
 */
interface PetPropsProps {
  /** Top of the head and its lower end, and where the feet stand (shares of the window height). */
  headTop: number;
  headEnd: number;
  feetLine: number;
  /** Window height (logical px): sizes follow the figure. */
  height: number;
  fx: PetFx | null;
  hands: PetHands | null;
  /** Which way the figure is turned (rad, + right). */
  turn?: number;
  build: PetBuild | null;
  /** Night cap (props on, at night, upright). */
  nightCap: boolean;
  /** Weather props (umbrella, scarf); null without weather. */
  sky: PetWeather['sky'] | null;
  /** It has poses to hold a cup in (VRM); others keep theirs on the ground beside them. */
  holds?: boolean;
  /** Seated on a window's edge: nothing beside it to put a cup on. */
  onEdge?: boolean;
  /** What it thinks of when hungry (its favourite food, if known). */
  foodGlyph: string;
  /** Smileys of what it says right now (taken out of the speech bubble), shown beside the head. */
  smileys?: string[];
  /** A new value pops them in again (a new sentence). */
  smileysKey?: string;
}

/** Where the knocking hand meets the glass: window heights from the middle, and below the top of the head. */
const KNOCK_SPOT = { x: -0.088, below: 0.1 };

/** The cup in its hand: to the side, before the body and below the chest line, and how far a sip lifts it. */
const CUP = { x: -0.045, front: 0.12, y: -0.075, lift: 0.045 };

const CHATTER = ['🍰', '🎮', '🌙', '🎵', '🐱', '⭐', '☕', '🌸'];

/** The heart as a path, the way the finger goes (x to the right as the user sees it). */
const HEART = Array.from({ length: 41 }, (_, i) => heartAt(i / 40))
  .map(({ x, y }, i) => `${i ? 'L' : 'M'}${(x * 0.85).toFixed(3)} ${(-y * 0.85).toFixed(3)}`)
  .join(' ');

const pct = (share: number) => `${share * 100}%`;

/** A spot at `x` (window heights from the middle) and `y` (share from the top). */
const at = (x: number, y: number, height: number): React.CSSProperties => ({
  left: `calc(50% + ${Math.round(x * height)}px)`,
  top: pct(y),
});

function Effect({ fx, headTop, height, foodGlyph }: { fx: PetFx; headTop: number; height: number; foodGlyph: string }) {
  const size = Math.max(14, Math.round(height * 0.05));
  const above = headTop - 0.04;
  switch (fx.kind) {
    case 'hearts':
      return (
        <>
          {[-0.05, 0.03, 0.08, -0.02].map((x, i) => (
            <span
              key={`${fx.id}-${i}`}
              className="pet-fx pet-fx-rise"
              style={{ ...at(x, above + 0.02, height), fontSize: size * (i % 2 ? 0.8 : 1), animationDelay: `${i * 0.25}s`, ['--pet-fx-dx' as string]: `${x * 60}px` }}
            >
              {i % 2 ? '💗' : '💕'}
            </span>
          ))}
        </>
      );
    case 'dizzy':
      return (
        <>
          {['💫', '⭐', '💫'].map((glyph, i) => (
            <span
              key={`${fx.id}-${i}`}
              className="pet-fx pet-fx-orbit"
              style={{
                ...at(0, above + 0.03, height),
                fontSize: size * 0.8,
                animationDelay: `${-i * 0.33}s`,
                ['--pet-fx-r' as string]: `${Math.round(height * 0.06)}px`,
              }}
            >
              {glyph}
            </span>
          ))}
        </>
      );
    case 'sparkle':
      return (
        <>
          {[
            [-0.12, 0.45],
            [0.11, 0.35],
            [0.02, 0.2],
          ].map(([x, y], i) => (
            <span
              key={`${fx.id}-${i}`}
              className="pet-fx pet-fx-pop"
              style={{ ...at(x!, y!, height), fontSize: size, animationDelay: `${i * 0.12}s` }}
            >
              ✨
            </span>
          ))}
        </>
      );
    case 'confetti':
      return (
        <>
          <span className="pet-fx pet-fx-pop" style={{ ...at(0.1, above, height), fontSize: size * 1.2 }}>
            🎉
          </span>
          {Array.from({ length: 10 }, (_, i) => (
            <span
              key={`${fx.id}-${i}`}
              className="pet-fx pet-fx-fall"
              style={{
                ...at(((i % 5) - 2) * 0.05, above - 0.02, height),
                width: 5,
                height: 8,
                borderRadius: 2,
                background: ['#f472b6', '#facc15', '#38bdf8', '#4ade80', '#c084fc'][i % 5],
                animationDelay: `${(i % 4) * 0.12}s`,
                ['--pet-fx-dx' as string]: `${((i * 37) % 60) - 30}px`,
                ['--pet-fx-spin' as string]: `${i % 2 ? 260 : -200}deg`,
              }}
            />
          ))}
        </>
      );
    case 'knock':
      // Rings on the glass where it knocks, one per knock.
      return (
        <>
          {KNOCK_HITS_S.map((hit) => (
            <span
              key={`${fx.id}-${hit}`}
              className="pet-fx pet-fx-knock"
              data-pet-knock
              style={{ ...at(KNOCK_SPOT.x, headTop + KNOCK_SPOT.below, height), width: size * 2.2, height: size * 2.2, animationDelay: `${hit}s` }}
            />
          ))}
        </>
      );
    case 'breath':
      // The breath on the pane, and the heart the finger draws into it.
      return (
        <svg
          key={fx.id}
          className="pet-fx pet-fx-fog"
          data-pet-breath
          style={{ ...at(KNOCK_SPOT.x, headTop + KNOCK_SPOT.below + 0.04, height), width: height * 0.24, height: height * 0.2 }}
          viewBox="-2 -1.7 4 3.4"
        >
          <defs>
            <radialGradient id="pet-fog">
              <stop offset="0" stopColor="#f1f5f9" stopOpacity=".85" />
              <stop offset=".6" stopColor="#e2e8f0" stopOpacity=".6" />
              <stop offset="1" stopColor="#e2e8f0" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse rx="2" ry="1.65" fill="url(#pet-fog)" />
          <path
            className="pet-fx-draw"
            d={HEART}
            pathLength={1}
            fill="none"
            stroke="#ec4899"
            strokeWidth=".17"
            strokeLinecap="round"
            style={{ animationDelay: `${DRAW_S[0]}s`, animationDuration: `${DRAW_S[1] - DRAW_S[0]}s` }}
          />
        </svg>
      );
    case 'notes':
      // Music only the two of them hear.
      return (
        <>
          {[-0.14, 0.13, -0.1, 0.16, -0.15, 0.11].map((x, i) => (
            <span
              key={`${fx.id}-${i}`}
              className="pet-fx pet-fx-rise text-pink-200 [text-shadow:0_0_4px_rgba(0,0,0,0.8)]"
              style={{ ...at(x, above + 0.12, height), fontSize: size, animationDelay: `${i * 1.6}s`, ['--pet-fx-dx' as string]: `${x * 90}px` }}
            >
              {i % 2 ? '♫' : '♪'}
            </span>
          ))}
        </>
      );
    case 'nose':
      // Its breath fogs the pane under the flat nose.
      return (
        <span
          key={fx.id}
          className="pet-fx pet-fx-fog pet-fx-nose"
          data-pet-nose
          style={{ ...at(0, headTop + 0.135, height), width: height * 0.13, height: height * 0.06 }}
        />
      );
    case 'chatter':
      // What it is talking about with the other pet.
      return (
        <span
          key={fx.id}
          className="pet-fx pet-fx-pop-long rounded-full bg-white/90 px-1.5 py-1 shadow"
          data-pet-chatter
          style={{ ...at(0, above - 0.03, height), fontSize: size * 0.85 }}
        >
          {CHATTER[fx.id % CHATTER.length]}
        </span>
      );
    case 'thinkFood':
    case 'thinkPlay':
      return (
        <span
          key={fx.id}
          className="pet-fx pet-fx-think flex items-center gap-0.5 rounded-full bg-white/90 px-1.5 py-1 shadow"
          style={{ ...at(0.12, above - 0.02, height), fontSize: size * 0.85 }}
        >
          <span aria-hidden>💭</span>
          <span aria-hidden>{fx.kind === 'thinkFood' ? foodGlyph : '🎈'}</span>
        </span>
      );
    default:
      return null;
  }
}

/** A night cap drawn over the head top (an SVG: there is no such emoji). */
function NightCap({ headTop, height }: { headTop: number; height: number }) {
  const width = Math.round(height * 0.17);
  return (
    <svg
      className="pet-fx"
      style={{ ...at(0.015, headTop + 0.005, height), width, height: width, transform: 'translate(-50%, -62%) rotate(14deg)' }}
      viewBox="0 0 40 40"
      aria-hidden
    >
      <path d="M4 30 Q12 6 30 4 Q26 16 34 26 Z" fill="#6366f1" />
      <path d="M2 30 Q20 24 36 28 L36 33 Q20 29 2 35 Z" fill="#e0e7ff" />
      <circle cx="31" cy="5" r="4" fill="#fde68a" />
    </svg>
  );
}

export function PetProps({
  headTop,
  headEnd,
  feetLine,
  height,
  fx,
  hands,
  turn = 0,
  build,
  nightCap,
  sky,
  onEdge = false,
  holds = true,
  foodGlyph,
  smileys = [],
  smileysKey = '',
}: PetPropsProps) {
  const size = Math.max(16, Math.round(height * 0.06));
  const chest = headEnd + 0.13;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" data-pet-props>
      {nightCap && <NightCap headTop={headTop} height={height} />}
      {(sky === 'rain' || sky === 'storm') && (
        <span className="pet-fx pet-prop-in" style={{ ...at(-0.04, headTop - 0.08, height), fontSize: size * 1.8 }}>
          ☂️
        </span>
      )}
      {sky === 'snow' && (
        <span className="pet-fx pet-prop-in" style={{ ...at(0, headEnd + 0.025, height), fontSize: size * 0.9 }}>
          🧣
        </span>
      )}
      {hands?.kind === 'carry' && hands.item !== 'cup' && (
        <span className="pet-fx pet-prop-in" style={{ ...(hands.item === 'ball' ? at(-0.045 * Math.cos(turn) + 0.17 * Math.sin(turn), chest - 0.04, height) : at(-0.07, chest, height)), fontSize: size }}>
          {hands.item === 'ball' ? <BallPicture size={size * 1.15} /> : '✉️'}
        </span>
      )}
      {hands?.kind === 'carry' && hands.item === 'cup' && (
        <>
          <span
            className={`pet-fx ${holds ? 'pet-sip' : 'pet-prop-in'}`}
            data-pet-cup
            style={{
              ...(!holds ? at(turn < 0 ? 0.1 : -0.1, feetLine - 0.03, height) : at(CUP.x * Math.cos(turn) + CUP.front * Math.sin(turn), chest + CUP.y, height)),
              fontSize: size * 0.9,
              ['--pet-sip-ms' as string]: `${SIP_EVERY_S * 1000}ms`,
              ['--pet-sip-y' as string]: `${-Math.round(height * CUP.lift)}px`,
            }}
          >
            ☕
          </span>
          {/* The other one is for the user, in front of it (nothing to stand on beside a window's edge). */}
          {!onEdge && (
            <span className="pet-fx pet-prop-in" data-pet-cup="user" style={{ ...at(turn < 0 ? -0.07 : 0.07, feetLine - 0.03, height), fontSize: size * 1.2 }}>
              ☕
            </span>
          )}
        </>
      )}
      {hands?.kind === 'read' && (
        <span className="pet-fx pet-prop-in" style={{ ...at(0, chest + 0.02, height), fontSize: size * 1.1 }}>
          📖
        </span>
      )}
      {build && (
        <span
          key={build.id}
          className="pet-fx pet-build"
          style={{ ...at(build.side * 0.2, feetLine, height), fontSize: size * 1.3, ['--pet-build-ms' as string]: `${BUILD_MS}ms` }}
        >
          🏰
        </span>
      )}
      {fx && <Effect key={fx.id} fx={fx} headTop={headTop} height={height} foodGlyph={foodGlyph} />}
      {smileys.length > 0 && (
        // Beside the head like a manga emote, one under the other.
        <div
          key={smileysKey}
          className="pet-fx pet-prop-in flex flex-col items-start gap-0.5"
          data-pet-smileys
          style={{ ...at(0.11, (headTop + headEnd) / 2, height), transform: 'translate(0, -50%)', fontSize: size * 0.75 }}
        >
          {smileys.map((smiley, i) => (
            <span key={i} className="whitespace-nowrap font-semibold text-white [text-shadow:0_0_3px_rgba(0,0,0,0.9),0_0_1px_rgba(0,0,0,0.9)]">
              {smiley}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
