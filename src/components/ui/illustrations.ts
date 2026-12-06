import type { UiStyle } from '../../services/theme';

const FILES = import.meta.glob<string>('../../assets/illustrations/{mascot,level,empty}-*.webp', { eager: true, import: 'default' });

export type MascotPose = 'hello' | 'explain' | 'think' | 'wait' | 'cheer' | 'oops' | 'sleep';

/** Pictures for empty views: the mascot with a prop that hints at what belongs there. */
export type EmptyScene = 'characters' | 'chats' | 'offline' | 'stories' | 'search' | 'songs' | 'images' | 'memory' | 'avatars' | 'lore';

export type IllustrationName = `mascot-${MascotPose}` | `level-${'beginner' | 'normal' | 'pro'}` | `empty-${EmptyScene}`;

/** URL of an illustration in the style's variant (Glow or Pop). */
export const illustration = (name: IllustrationName, style: UiStyle) =>
  FILES[`../../assets/illustrations/${name}-${style === 'pop' ? 'pop' : 'glow'}.webp`] ?? '';
