import type { TranslationKey } from '../../../i18n';
import type { TimerPhase } from '../petTimer';
import type { TouchReaction } from '../petBehavior';

/**
 * The pet's fixed lines for being touched and for its timer, with the mood they are said in. Both
 * windows use them: the pet shows and asks for them, the main window prepares their audio.
 */
const TOUCH: Record<TouchReaction, { keys: TranslationKey[]; mood: string }> = {
  blush: { keys: ['pet.headpatReply1', 'pet.headpatReply2'], mood: 'blush' },
  melt: { keys: ['pet.patMelt1', 'pet.patMelt2'], mood: 'blush' },
  startle: { keys: ['pet.pokeReply1', 'pet.pokeReply2'], mood: 'surprised' },
  annoyed: { keys: ['pet.pokeAnnoyed1', 'pet.pokeAnnoyed2'], mood: 'angry' },
  sulk: { keys: ['pet.pokeSulk1', 'pet.pokeSulk2'], mood: 'angry' },
  woken: { keys: ['pet.wokenTouch1', 'pet.wokenTouch2'], mood: 'relaxed' },
};
const TIMER: Record<TimerPhase, TranslationKey> = {
  work: 'pet.pomodoroBreak',
  break: 'pet.pomodoroWork',
};

type Translate = (key: TranslationKey) => string;

export interface FixedLine {
  /** For the bubble. */
  text: string;
  /** For the voice: with its mood as a tag (never shown or read). */
  spoken: string;
}

const line = (text: string, mood: string): FixedLine => ({ text, spoken: `${text} [emotion: ${mood}]` });

export function touchLine(took: TouchReaction, t: Translate, pick = Math.random()): FixedLine {
  const { keys, mood } = TOUCH[took];
  return line(t(keys[Math.min(keys.length - 1, Math.floor(pick * keys.length))]!), mood);
}

/** What it says when this phase of the timer has ended. */
export const timerLine = (finished: TimerPhase, t: Translate) => line(t(TIMER[finished]), 'happy');

/** What it says when one of the user's alarms rings. */
export const alarmLine = (text: string) => line(text, 'happy');

export const allFixedLines = (t: Translate): FixedLine[] => [
  ...Object.values(TOUCH).flatMap(({ keys, mood }) => keys.map((key) => line(t(key), mood))),
  ...(Object.keys(TIMER) as TimerPhase[]).map((phase) => timerLine(phase, t)),
  alarmLine(t('pet.timerDone')),
];
