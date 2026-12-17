/**
 * Checks what a game script gives back (B17, step 2). Nothing from the sandbox is trusted: sizes
 * are capped, the player numbers must fit, a move counts only when it is one of the script's own
 * legal moves, and every text is plain, short text (the card shows it as a text node).
 */
import type { GameMoment } from '../../types/generated/GameMoment';

export const VIEW_LIMITS = { side: 20, label: 2, text: 160, button: 40, buttons: 6, legal: 1000, name: 60, hint: 160 } as const;

export type Localized = string | Record<string, string>;

export interface ScriptMeta {
  id: string;
  name: Localized;
  hint: Localized;
}

export type BoardTone = 'wood' | 'green' | 'blue' | 'slate';
export type CellMark = 'last' | 'win' | 'hint';

export interface ViewCell {
  piece?: 0 | 1;
  label?: string;
  mark?: CellMark;
  tone?: 'light' | 'dark';
  /** Index into the snapshot's `legal` (only legal moves are clickable). */
  move?: number;
}

export interface ScriptView {
  cols: number;
  rows: number;
  tone: BoardTone;
  cells: ViewCell[];
  text?: string;
  buttons: { label: string; move: number }[];
}

export interface ScriptSnapshot {
  state: unknown;
  /** Whose turn (0/1), `null` once the game is over. */
  current: 0 | 1 | null;
  legal: unknown[];
  result: { winner: 0 | 1 | null } | null;
  /** What the move that led here meant (from the mover's view). */
  event: Exclude<GameMoment, 'start'>;
  view: ScriptView;
}

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Moves are compared by their JSON text. */
export const moveKey = (move: unknown) => JSON.stringify(move) ?? 'undefined';

/** One line of plain text, cut to `max` characters (code points). */
export function plainText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  // Control characters (line breaks included) become spaces.
  // oxlint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return text ? Array.from(text).slice(0, max).join('') : undefined;
}

function localized(value: unknown, max: number): Localized | null {
  const single = plainText(value, max);
  if (single) return single;
  if (!isRecord(value)) return null;
  const out: Record<string, string> = {};
  for (const [lang, text] of Object.entries(value).slice(0, 40)) {
    const clean = plainText(text, max);
    if (clean && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(lang)) out[lang] = clean;
  }
  return Object.keys(out).length ? out : null;
}

/** The text for `lang`: that language, then English, then German, then any. */
export function pickText(value: Localized, lang: string): string {
  if (typeof value === 'string') return value;
  const base = lang.split('-')[0] ?? lang;
  return value[lang] ?? value[base] ?? value.en ?? value.de ?? Object.values(value)[0] ?? '';
}

export function checkMeta(raw: unknown): Checked<ScriptMeta> {
  if (!isRecord(raw)) return fail('game gives no description');
  const id = raw.id;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id)) return fail('game.id must be 1–40 lower-case letters, digits, - or _');
  if (raw.players !== undefined && raw.players !== 2) return fail('only games for two players (you and the character) are supported');
  const name = localized(raw.name, VIEW_LIMITS.name);
  if (!name) return fail('game.name is missing');
  return { ok: true, value: { id, name, hint: localized(raw.hint, VIEW_LIMITS.hint) ?? '' } };
}

const player = (v: unknown): v is 0 | 1 => v === 0 || v === 1;
const MOMENTS: readonly string[] = ['move', 'threat', 'block', 'strong', 'hit', 'sunk'];
const TONES: readonly string[] = ['wood', 'green', 'blue', 'slate'];
const MARKS: readonly string[] = ['last', 'win', 'hint'];

export function checkSnapshot(raw: unknown): Checked<ScriptSnapshot> {
  if (!isRecord(raw)) return fail('the game gave back nothing');
  let result: ScriptSnapshot['result'] = null;
  if (raw.result !== null && raw.result !== undefined) {
    if (!isRecord(raw.result)) return fail('result(state) must be null or { winner }');
    const winner = raw.result.winner ?? null;
    if (winner !== null && !player(winner)) return fail('result(state).winner must be 0, 1 or null');
    result = { winner };
  }
  let current: 0 | 1 | null = null;
  let legal: unknown[] = [];
  if (!result) {
    if (!player(raw.current)) return fail('current(state) must be 0 or 1');
    current = raw.current;
    if (!Array.isArray(raw.legal) || raw.legal.length === 0) return fail('legalMoves(state) is empty, but result(state) says the game goes on');
    if (raw.legal.length > VIEW_LIMITS.legal) return fail(`more than ${VIEW_LIMITS.legal} legal moves`);
    legal = raw.legal;
  }
  const index = new Map(legal.map((move, i) => [moveKey(move), i] as const));
  const view = checkView(raw.view, index);
  if (!view.ok) return view;
  const event: ScriptSnapshot['event'] = result
    ? result.winner === null
      ? 'draw'
      : 'win'
    : typeof raw.event === 'string' && MOMENTS.includes(raw.event)
      ? (raw.event as ScriptSnapshot['event'])
      : 'move';
  return { ok: true, value: { state: raw.state, current, legal, result, event, view: view.value } };
}

function checkView(raw: unknown, legal: Map<string, number>): Checked<ScriptView> {
  if (!isRecord(raw)) return fail('view(state) gives back nothing');
  const { cols, rows } = raw;
  const side = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= VIEW_LIMITS.side;
  if (!side(cols) || !side(rows)) return fail(`view: cols and rows must be whole numbers from 1 to ${VIEW_LIMITS.side}`);
  if (!Array.isArray(raw.cells) || raw.cells.length !== cols * rows) return fail(`view: cells must have rows × cols (${rows * cols}) entries`);
  const cells = raw.cells.map((cell): ViewCell => {
    if (!isRecord(cell)) return {};
    const out: ViewCell = {};
    if (player(cell.piece)) out.piece = cell.piece;
    const label = plainText(cell.label, VIEW_LIMITS.label);
    if (label) out.label = label;
    if (typeof cell.mark === 'string' && MARKS.includes(cell.mark)) out.mark = cell.mark as CellMark;
    if (cell.tone === 'light' || cell.tone === 'dark') out.tone = cell.tone;
    if (cell.move !== undefined) {
      const move = legal.get(moveKey(cell.move));
      if (move !== undefined) out.move = move;
    }
    return out;
  });
  const buttons = (Array.isArray(raw.buttons) ? raw.buttons : []).slice(0, VIEW_LIMITS.buttons).flatMap((button) => {
    if (!isRecord(button)) return [];
    const label = plainText(button.label, VIEW_LIMITS.button);
    const move = legal.get(moveKey(button.move));
    return label && move !== undefined ? [{ label, move }] : [];
  });
  const text = plainText(raw.text, VIEW_LIMITS.text);
  const tone = typeof raw.tone === 'string' && TONES.includes(raw.tone) ? (raw.tone as BoardTone) : 'slate';
  return { ok: true, value: { cols, rows, tone, cells, buttons, ...(text ? { text } : {}) } };
}

/** The move the game AI chose, if it is legal; else `null` (the caller plays a random legal one). */
export function checkAiMove(raw: unknown, legal: unknown[]): number | null {
  if (!isRecord(raw)) return null;
  const key = moveKey(raw.move);
  const index = legal.findIndex((move) => moveKey(move) === key);
  return index >= 0 ? index : null;
}
