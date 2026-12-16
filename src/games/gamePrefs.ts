import { DIFFICULTIES, type Difficulty } from './playStyle';

/**
 * The user's choices for the mini-games and the record per character. Both stay on this device
 * (localStorage); nothing goes into the chat or its memory.
 */
const PREFS_KEY = 'otakusoul.gamePrefs';
const RECORD_KEY = 'otakusoul.gameRecord';

export interface GamePrefs {
  /** Comments worded by the chat model (one request each); otherwise fixed lines. */
  aiRemarks: boolean;
  difficulty: Difficulty;
}

const DEFAULT_PREFS: GamePrefs = { aiRemarks: false, difficulty: 'nature' };

export function loadGamePrefs(): GamePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<GamePrefs>;
    return {
      aiRemarks: raw.aiRemarks === true,
      difficulty: DIFFICULTIES.includes(raw.difficulty as Difficulty) ? (raw.difficulty as Difficulty) : DEFAULT_PREFS.difficulty,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveGamePrefs(prefs: GamePrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

/** Finished games of one character in one game, seen from the character. */
export interface GameRecord {
  won: number;
  lost: number;
  drawn: number;
}

const recordKey = (game: string, charId: string) => `${game}:${charId}`;

function loadAll(): Record<string, GameRecord> {
  try {
    const all = JSON.parse(localStorage.getItem(RECORD_KEY) ?? '{}');
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}

export function loadRecord(game: string, charId: string): GameRecord {
  const entry = loadAll()[recordKey(game, charId)];
  return {
    won: Number(entry?.won) || 0,
    lost: Number(entry?.lost) || 0,
    drawn: Number(entry?.drawn) || 0,
  };
}

/** Adds one finished game: `characterWon` true/false, or null for a draw. */
export function addToRecord(game: string, charId: string, characterWon: boolean | null): GameRecord {
  const all = loadAll();
  const record = loadRecord(game, charId);
  if (characterWon === null) record.drawn += 1;
  else if (characterWon) record.won += 1;
  else record.lost += 1;
  all[recordKey(game, charId)] = record;
  localStorage.setItem(RECORD_KEY, JSON.stringify(all));
  return record;
}

/** A round counted for the character turns out lost (it cheated and was caught). */
export function overturnWin(game: string, charId: string): GameRecord {
  const all = loadAll();
  const record = loadRecord(game, charId);
  if (record.won > 0) record.won -= 1;
  record.lost += 1;
  all[recordKey(game, charId)] = record;
  localStorage.setItem(RECORD_KEY, JSON.stringify(all));
  return record;
}
