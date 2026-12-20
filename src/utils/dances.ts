/** A dance the figure can play: its clip (file or animation of the model) and its length (s). */
export interface DanceClip {
  name: string;
  seconds: number;
}

/** The dance the user asked for: one clip, or any (`null`). `id` makes asking again count. */
export interface DanceRequest {
  clip: string | null;
  id: number;
}

/** Without music a dance of the user's choice lasts at least this long, and ends with its clip (s). */
const DANCE_MIN_S = 30;
/** A whole song's choreography is danced to the end, but nothing goes on forever (s). */
const DANCE_MAX_S = 300;
/** "Any" lasts this long: time for a few changes (s). */
const ANY_DANCE_S = 60;

/** How long an asked dance goes on (ms): whole rounds of its clip. */
export function danceMs(clip: DanceClip | null): number {
  if (!clip || !(clip.seconds > 0)) return ANY_DANCE_S * 1000;
  const rounds = Math.max(1, Math.ceil(DANCE_MIN_S / clip.seconds));
  return Math.min(DANCE_MAX_S, rounds * clip.seconds) * 1000;
}

/** A clip's name as the menu shows it: `ual_dance.vrma` → "Dance", `Hip_Hop-Dancing.fbx` → "Hip Hop Dancing". */
export function danceLabel(name: string): string {
  const words = name
    .replace(/\.(vrma|fbx|vmd)$/i, '')
    .replace(/^ual_/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
}
