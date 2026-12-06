import type { UiStyle } from '../../services/theme';

const FILES = import.meta.glob<string>('../../assets/illustrations/{mascot,level}-*.webp', { eager: true, import: 'default' });

export type MascotPose = 'hello' | 'explain' | 'think' | 'wait' | 'cheer';

/** URL of an illustration in the style's variant; Classic uses the Glow pictures. */
export const illustration = (name: `mascot-${MascotPose}` | `level-${'beginner' | 'normal' | 'pro'}`, style: UiStyle) =>
  FILES[`../../assets/illustrations/${name}-${style === 'pop' ? 'pop' : 'glow'}.webp`] ?? '';
