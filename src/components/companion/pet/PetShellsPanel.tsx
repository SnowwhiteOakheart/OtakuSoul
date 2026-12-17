import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { X } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import type { MotionRole } from '../../../utils/avatarGestures';
import { CUPS, CUP_TIP, FLOOR_CUPS, PLACE_MS, applySwap, handHeight, placeMotion, planShuffle, swapMotion, type HandSpot, type ShellsPlan, type Swap } from '../../../games/shells';
import { addToRecord, loadRecord } from '../../../games/gamePrefs';
import { playStyle } from '../../../games/playStyle';
import type { Nature } from './petTemperament';
import cupImage from '../../../assets/games/shells-cup.webp';
import ballImage from '../../../assets/games/shells-ball.webp';

const GAME = 'shells';
const START = [0, 1, 2];
/** The picked cup wobbles this long before it lifts (ms). */
export const SHELLS_SUSPENSE_MS = 900;
/** Missed: the empty cup first, then the one with the ball after this (ms). */
export const SHELLS_SHOW_BALL_MS = 600;
/** On the ground: it sits down first, then sets the cups down (ms after the game opened). */
export const SHELLS_SET_DOWN_MS = 1400;
/** How long the pet keeps its face after a round (ms). */
const REACT_FACE_MS = 4000;

const LINES = {
  found: ['pet.shells.found', 'pet.shells.found2'],
  missed: ['pet.shells.missed', 'pet.shells.missed2'],
  tease: ['pet.shells.tease1', 'pet.shells.tease2'],
} satisfies Record<string, TranslationKey[]>;

/** Where the ground is in the pet window: top of the head and the feet line (shares), its height (px). */
export interface ShellsFloor {
  headTop: number;
  feetLine: number;
  height: number;
}

/** The hands: seconds per swap (null puts them down) and, on the ground, the swap they carry. */
/** How often the figure gives itself away when the pointer is over the cup with the ball. */
const TELL_SHARE = 0.5;

export type ShuffleHands = (pace: number | null, floor?: { swap: Swap | null; step: number; ball?: { slot: number; hold: boolean } }) => void;

interface PetShellsPanelProps {
  characterId: string;
  characterName: string;
  nature: Nature;
  playGesture: (role: MotionRole) => void;
  /** The pet's face for a while (VRM expression; null: back to its own). */
  showFace?: (face: string | null, ms?: number) => void;
  /** Says a line of the game out loud in the character's voice (where it has one). */
  speak?: (text: string) => void;
  /** The figure's hands shuffling. */
  shuffleHands?: ShuffleHands;
  /** The figure glances at the cup standing at this place (0 … 2, from the left; null: done). */
  glanceAt?: (slot: number | null) => void;
  /**
   * The figure sits on the ground and the cups stand in front of it (a VRM that can sit there);
   * null: the cups stay in this panel and the hands shuffle in the air.
   */
  floor?: ShellsFloor | null;
  onClose: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

type Phase =
  | { kind: 'show' }
  /** On the ground: the hand puts the ball under its cup (since `at`), then the shuffle starts. */
  | { kind: 'place'; at: number }
  /** `step`: the swap that runs now (`plan.swaps[step]`), started at `at` (ms, performance clock). */
  | { kind: 'shuffle'; plan: ShellsPlan; step: number; at: number }
  | { kind: 'guess' }
  | { kind: 'lift'; picked: number }
  | { kind: 'reveal'; picked: number; ball: boolean };

/**
 * The shell game with the desktop pet: it shows the ball, swaps the three cups with its hands
 * (faster and more often the more skilled its temperament), teasing halfway, and you point at a
 * cup. The picked cup wobbles a moment before it lifts; missed, the ball's cup follows. It
 * reacts with its face, a gesture and (with a voice) out loud: impressed when you find the ball,
 * gleeful when you miss.
 *
 * A VRM figure on the ground sits down cross-legged, sets the cups down in front of it and
 * carries them past each other with its own hands (`swapMotion`: cups and hands share one path);
 * the cups are then pointed at on the ground. Other figures play it in this panel.
 */
export const PetShellsPanel: React.FC<PetShellsPanelProps> = ({
  characterId,
  characterName,
  nature,
  playGesture,
  showFace,
  speak,
  shuffleHands,
  glanceAt,
  floor,
  onClose,
  t,
}) => {
  const [record, setRecord] = useState(() => loadRecord(GAME, characterId));
  const [ball] = useState(() => Math.floor(Math.random() * CUPS));
  /** `slots[cup]`: where each cup stands (before the swap that runs now). */
  const [slots, setSlots] = useState(START);
  const [phase, setPhase] = useState<Phase>({ kind: 'show' });
  const [line, setLine] = useState(() => t(floor ? 'pet.shells.promptHand' : 'pet.shells.prompt'));
  /** On the ground the cups are set down a moment after it sat down. */
  const [set, setSet] = useState(!floor);
  const callbacks = useRef({ playGesture, showFace, speak, shuffleHands, glanceAt, t });
  useEffect(() => {
    callbacks.current = { playGesture, showFace, speak, shuffleHands, glanceAt, t };
  });
  const onFloor = !!floor;
  /** The cups already hovered in this guess (a tell is rolled once each). */
  const seen = useRef<{ phase: Phase | null; cups: Set<number> }>({ phase: null, cups: new Set() });

  // On the ground: sits down, then sets the cups down with both hands. Its own face again when
  // the game closes, the hands down.
  useEffect(() => {
    const timer = onFloor
      ? setTimeout(() => setSet(true), SHELLS_SET_DOWN_MS)
      : undefined;
    return () => {
      clearTimeout(timer);
      callbacks.current.showFace?.(null);
      callbacks.current.shuffleHands?.(null);
    };
  }, [onFloor]);

  const say = (text: string) => {
    setLine(text);
    callbacks.current.speak?.(text);
  };
  const pickLine = (kind: keyof typeof LINES) => {
    const pool = LINES[kind];
    return callbacks.current.t(pool[Math.floor(Math.random() * pool.length)]!);
  };

  // On the ground, waiting to start: it holds the ball up in its hand for you to see.
  const ballSlot = slots[ball]!;
  useEffect(() => {
    if (onFloor && set && phase.kind === 'show') callbacks.current.shuffleHands?.(0.5, { swap: null, step: -2, ball: { slot: ballSlot, hold: true } });
  }, [onFloor, set, phase.kind, ballSlot]);

  useEffect(() => {
    const { t: tr, shuffleHands: hands, showFace: face, playGesture: gesture } = callbacks.current;
    if (phase.kind === 'place') {
      hands?.(0.5, { swap: null, step: -1, ball: { slot: ballSlot, hold: false } });
      const timer = setTimeout(() => {
        const plan = planShuffle(playStyle(nature, 'nature'), Math.random, true);
        setPhase({ kind: 'shuffle', plan, step: 0, at: performance.now() });
        callbacks.current.showFace?.('relaxed', plan.stepMs * (plan.swaps.length + 1));
      }, PLACE_MS);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'shuffle') {
      const swap = phase.plan.swaps[phase.step];
      if (!swap) {
        // Done: on the ground the hands wait beside the cups, in the air they go down.
        if (onFloor) hands?.(phase.plan.stepMs / 1000, { swap: null, step: phase.step });
        else hands?.(null);
        setPhase({ kind: 'guess' });
        setLine(tr('pet.shells.guess'));
        return undefined;
      }
      if (onFloor) hands?.(phase.plan.stepMs / 1000, { swap, step: phase.step });
      const timer = setTimeout(() => {
        // Halfway it teases.
        if (phase.step === Math.floor(phase.plan.swaps.length / 2)) say(pickLine('tease'));
        setSlots((s) => applySwap(s, swap));
        setPhase({ ...phase, step: phase.step + 1, at: performance.now() });
      }, phase.plan.stepMs);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'lift') {
      const timer = setTimeout(() => {
        const found = phase.picked === ball;
        setPhase({ kind: 'reveal', picked: phase.picked, ball: found });
        if (found) {
          say(pickLine('found'));
          face?.('surprised', REACT_FACE_MS);
          gesture('surprised');
        }
      }, SHELLS_SUSPENSE_MS);
      return () => clearTimeout(timer);
    }
    if (phase.kind === 'reveal' && !phase.ball) {
      const timer = setTimeout(() => {
        setPhase({ ...phase, ball: true });
        say(pickLine('missed'));
        face?.('happy', REACT_FACE_MS);
        gesture('happy');
      }, SHELLS_SHOW_BALL_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
    // `say` and `pickLine` only read the refs; `ball` stays the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const start = () => {
    if (!set) return;
    if (onFloor) {
      // First the ball goes under its cup, by hand.
      setPhase({ kind: 'place', at: performance.now() });
      say(t('pet.shells.watch'));
      return;
    }
    const plan = planShuffle(playStyle(nature, 'nature'), Math.random);
    setPhase({ kind: 'shuffle', plan, step: 0, at: performance.now() });
    say(t('pet.shells.watch'));
    callbacks.current.shuffleHands?.(plan.stepMs / 1000);
    callbacks.current.showFace?.('relaxed', plan.stepMs * (plan.swaps.length + 1));
  };
  /**
   * The user's pointer over a cup while guessing: the figure's eyes follow it, and over the right
   * one it gives itself away now and then (a start), over a wrong one it looks pleased.
   */
  const hover = (cup: number | null) => {
    if (phase.kind !== 'guess') return;
    callbacks.current.glanceAt?.(cup === null ? null : slots[cup]!);
    if (cup === null) return;
    // Once per cup and round: sweeping over the cups again and again gives nothing more away.
    if (seen.current.phase !== phase) seen.current = { phase, cups: new Set() };
    if (seen.current.cups.has(cup)) return;
    seen.current.cups.add(cup);
    if (cup === ball && Math.random() < TELL_SHARE) callbacks.current.showFace?.('surprised', 700);
    else if (cup !== ball && Math.random() < TELL_SHARE / 2) callbacks.current.showFace?.('happy', 700);
  };
  const pick = (cup: number) => {
    if (phase.kind !== 'guess') return;
    callbacks.current.glanceAt?.(null);
    setRecord(addToRecord(GAME, characterId, cup !== ball));
    setPhase({ kind: 'lift', picked: cup });
    setLine(t('pet.shells.suspense'));
  };
  const again = () => {
    setPhase({ kind: 'show' });
    setLine(t(onFloor ? 'pet.shells.promptHand' : 'pet.shells.prompt'));
    callbacks.current.showFace?.(null);
  };

  const shuffling = phase.kind === 'shuffle';
  const swapNow = shuffling ? (phase.plan.swaps[phase.step] ?? null) : null;
  const lifted = (cup: number) =>
    phase.kind === 'show' ? !onFloor && cup === ball : phase.kind === 'reveal' && (cup === phase.picked || (phase.ball && cup === ball));
  const duration = shuffling ? phase.plan.stepMs * 0.85 : 250;
  const cupLook = (cup: number) =>
    `${lifted(cup) ? '-translate-y-6' : ''} ${phase.kind === 'lift' && cup === phase.picked ? 'pet-shells-wobble' : ''} ${
      (phase.kind === 'reveal' || phase.kind === 'lift') && cup === phase.picked ? 'drop-shadow-[0_0_6px_rgb(216_180_254)]' : ''
    }`;

  return (
    <>
      <div
        data-pet-solid
        data-pet-shells
        data-pet-shells-phase={phase.kind}
        data-pet-shells-floor={onFloor || undefined}
        className="absolute top-2 inset-x-2 space-y-1 rounded-2xl bg-app/95 border border-accent-500/40 p-2 shadow-xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5">
          <p className="flex-1 text-xs text-slate-100" aria-live="polite" data-pet-shells-line>
            {line}
          </p>
          <button
            type="button"
            onClick={onClose}
            title={t('common.close')}
            aria-label={t('common.close')}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        {!onFloor && (
          <div className="relative h-14">
            {START.map((cup) => {
              // The swap that runs now: the cup already slides to where it goes.
              const at = swapNow ? applySwap(slots, swapNow)[cup]! : slots[cup]!;
              return (
                <button
                  key={cup}
                  type="button"
                  disabled={phase.kind !== 'guess'}
                  onClick={() => pick(cup)}
                  onPointerEnter={() => hover(cup)}
                  onPointerLeave={() => hover(null)}
                  aria-label={t('pet.shells.cup', { n: at + 1 })}
                  data-pet-shells-cup={cup}
                  data-pet-shells-slot={at}
                  className="absolute top-0 flex h-14 w-1/3 flex-col items-center justify-end disabled:cursor-default"
                  style={{ left: `${(at * 100) / CUPS}%`, transition: `left ${duration}ms ease-in-out` }}
                >
                  {cup === ball && lifted(cup) && <img src={ballImage} alt="" className="absolute bottom-0 z-10 h-3.5 w-3.5" data-pet-shells-ball draggable={false} />}
                  <img src={cupImage} alt="" draggable={false} className={`block h-10 w-auto transition-transform duration-200 ${cupLook(cup)}`} />
                </button>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-2">
          {(phase.kind === 'show' || (phase.kind === 'reveal' && phase.ball)) && (
            <button
              type="button"
              onClick={phase.kind === 'show' ? start : again}
              disabled={!set}
              data-pet-shells-start
              className="rounded-lg bg-accent-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-accent-500 disabled:opacity-50"
            >
              {phase.kind === 'show' ? t('pet.shells.start') : t('games.again')}
            </button>
          )}
          <p className="text-[10px] text-slate-400" data-pet-shells-score>
            {t('pet.shells.score', { you: record.lost, name: characterName, pet: record.won })}
          </p>
        </div>
      </div>
      {floor && set && (
        <FloorCups
          floor={floor}
          slots={slots}
          swap={swapNow}
          swapAt={shuffling ? phase.at : 0}
          swapMs={shuffling ? phase.plan.stepMs : 0}
          ballHand={phase.kind === 'show' ? { slot: ballSlot, at: 0 } : phase.kind === 'place' ? { slot: ballSlot, at: phase.at } : null}
          ball={ball}
          lifted={lifted}
          look={cupLook}
          canPick={phase.kind === 'guess'}
          onPick={pick}
          onHover={hover}
          t={t}
        />
      )}
    </>
  );
};

interface FloorCupsProps {
  floor: ShellsFloor;
  slots: number[];
  swap: Swap | null;
  swapAt: number;
  swapMs: number;
  /** The ball in its hand: held up (`at` 0) or being put under the cup at `slot` since `at`. */
  ballHand: { slot: number; at: number } | null;
  ball: number;
  lifted: (cup: number) => boolean;
  look: (cup: number) => string;
  canPick: boolean;
  onPick: (cup: number) => void;
  /** The pointer over a cup (null: off it). */
  onHover: (cup: number | null) => void;
  t: PetShellsPanelProps['t'];
}

/**
 * The cups on the ground in front of the seated figure, where its hands carry them: each frame
 * of a swap from `swapMotion`, the same path the 3D hands follow (sizes in `FLOOR_CUPS`). The
 * frames only run during a swap; standing still nothing repaints.
 */
function FloorCups({ floor, slots, swap, swapAt, swapMs, ballHand, ball, lifted, look, canPick, onPick, onHover, t }: FloorCupsProps) {
  const [progress, setProgress] = useState(0);
  // A swap or putting the ball down runs: a frame each time; standing still nothing repaints.
  const runFrom = swap ? swapAt : ballHand?.at || 0;
  const runMs = swap ? swapMs : ballHand?.at ? PLACE_MS : 0;
  useEffect(() => {
    if (!runFrom || runMs <= 0) return undefined;
    let frame = 0;
    const step = () => {
      const share = Math.min(1, (performance.now() - runFrom) / runMs);
      setProgress(share);
      if (share < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [runFrom, runMs]);
  const motion = swapMotion(swap, swap ? progress : 0);
  const placing = ballHand && !swap ? placeMotion(ballHand.slot, ballHand.at ? progress : 0) : null;
  const figure = (floor.feetLine - floor.headTop) * floor.height;
  const cupHeight = FLOOR_CUPS.height * figure;
  const ballSize = cupHeight * 0.45;
  /** The ball where the hand holds it (or on the ground): the same height the 3D hand goes to. */
  const ballAt = (spot: HandSpot): React.CSSProperties => ({
    left: `calc(50% + ${Math.round((spot.x - 1) * FLOOR_CUPS.gap * figure)}px)`,
    top: `calc(${floor.feetLine * 100}% - ${Math.round(Math.max(0, handHeight(spot.lift)) * figure)}px)`,
    width: ballSize,
    height: ballSize,
    transform: `translate(-50%, -100%) scale(${1 + 0.12 * spot.depth})`,
  });
  return (
    <div className="pointer-events-none absolute inset-0" data-pet-shells-ground>
      {placing?.ball && <img src={ballImage} alt="" className="absolute" style={{ ...ballAt(placing.ball), zIndex: progress >= 0.6 && ballHand?.at ? 0 : 20 }} data-pet-shells-ball data-pet-shells-hand-ball draggable={false} />}
      {START.map((cup) => {
        const spot = motion.cups[slots[cup]!]!;
        // Tipped up for the ball to go under it.
        const tip = placing && cup === ball ? placing.cupUp * CUP_TIP * cupHeight : 0;
        // Towards the user: a little lower and larger; away: higher and smaller.
        const scale = 1 + 0.12 * spot.depth;
        return (
          <button
            key={cup}
            type="button"
            data-pet-solid
            disabled={!canPick}
            onClick={() => onPick(cup)}
            onPointerEnter={() => onHover(cup)}
            onPointerLeave={() => onHover(null)}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={t('pet.shells.cup', { n: slots[cup]! + 1 })}
            data-pet-shells-cup={cup}
            data-pet-shells-slot={slots[cup]}
            className="pet-shells-set pointer-events-auto absolute flex flex-col items-center justify-end disabled:cursor-default"
            style={{
              left: `calc(50% + ${Math.round((spot.x - 1) * FLOOR_CUPS.gap * figure)}px)`,
              top: `${floor.feetLine * 100}%`,
              height: cupHeight * 1.9,
              width: cupHeight * 1.2,
              zIndex: spot.depth > 0 ? 2 : 1,
              // Seen nearly level: towards the user barely lower, away a little higher.
              transform: `translate(-50%, calc(-100% + ${Math.round(spot.depth * (spot.depth > 0 ? 0.02 : 0.06) * figure - tip)}px)) scale(${scale})`,
            }}
          >
            {cup === ball && lifted(cup) && (
              <img src={ballImage} alt="" className="absolute bottom-0 z-10" style={{ height: ballSize }} data-pet-shells-ball draggable={false} />
            )}
            <img
              src={cupImage}
              alt=""
              draggable={false}
              className={`block w-auto transition-transform duration-200 ${look(cup)}`}
              style={{ height: cupHeight }}
            />
          </button>
        );
      })}
    </div>
  );
}
