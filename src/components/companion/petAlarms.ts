import type { TranslationKey } from '../../i18n';

/**
 * The user's alarms at the pet: after a while or at a time of day, also daily, with words of their
 * own, several at once. Pure and time-injected; the list lives in the shared webview storage, so
 * alarms survive closing the pet (the main window then rings, `useDesktopPetBridge`). They are
 * not the character's intentions (`memory/intentions.rs`): no model sees or changes them.
 */
export interface PetAlarm {
  id: string;
  /** When it rings next (ms since epoch). */
  at: number;
  /** Set for a time of day (local); null: for a while from then on. */
  clock: ClockTime | null;
  /** Rings every day at `clock`. */
  daily: boolean;
  /** What the pet says ('' = its usual line). */
  text: string;
}

export interface ClockTime {
  hour: number;
  minute: number;
}

/** What the user asked for. */
export type AlarmWish = { minutes: number } | { clock: ClockTime; daily: boolean };

type Translate = (key: TranslationKey, vars?: Record<string, string | number>) => string;

export const MAX_ALARMS = 20;
export const ALARM_TEXT_MAX = 120;
const MIN_MS = 60_000;
/** Longest timer (minutes): beyond a day a time of day is meant. */
const MAX_MINUTES = 24 * 60;
/** Rung later than this after its time (ms), it says when it was meant for. */
const LATE_MS = 2 * MIN_MS;

const KEY = 'otakusoul.desktopPetAlarms';
/** Until 0.8.4 the one timer shared this key with the pomodoro. */
const LEGACY_KEY = 'otakusoul.desktopPetTimer';

/** A while as typed: `25`, `90 min`, `1:30`, `1 h 30`, `1,5 h` (minutes); null when it is none. */
export function parseMinutes(input: string): number | null {
  const text = input.trim().toLowerCase();
  const colon = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  const hours = /^(\d{1,2}(?:[.,]\d+)?)\s*(?:h|std|ч|時間)\D*(?:(\d{1,2})\D*)?$/.exec(text);
  const plain = /^(\d{1,4})\s*(?:(?:m|м|分)\D*)?$/.exec(text);
  let minutes: number;
  if (colon) minutes = Number(colon[1]) * 60 + Number(colon[2]);
  else if (hours) minutes = Math.round(Number(hours[1]!.replace(',', '.')) * 60) + Number(hours[2] ?? 0);
  else if (plain) minutes = Number(plain[1]);
  else return null;
  return minutes >= 1 && minutes <= MAX_MINUTES ? minutes : null;
}

/** A time of day as typed: `7:30`, `7.30`, `0730`, `7 Uhr`, `7:30 pm`; null when it is none. */
export function parseClock(input: string): ClockTime | null {
  const text = input.trim().toLowerCase();
  const match =
    /^(\d{2})(\d{2})$/.exec(text) ?? /^(\d{1,2})(?:\s*[:.h時]\s*(?:(\d{2})分?)?)?\s*(uhr|a\.?m\.?|p\.?m\.?)?$/.exec(text);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const half = match[3]?.[0];
  if (half === 'a' || half === 'p') {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === 'p' ? 12 : 0);
  }
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

/** The next time it is this late, after `now` (calendar days, so a clock change does not shift it). */
export function nextAt({ hour, minute }: ClockTime, now: number): number {
  const today = new Date(now);
  const on = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour, minute).getTime();
  return on(0) > now ? on(0) : on(1);
}

export const wishAt = (wish: AlarmWish, now: number) =>
  'minutes' in wish ? now + wish.minutes * MIN_MS : nextAt(wish.clock, now);

/** The user's words, fit for bubble and voice: one line, no mood tags or action marks. */
export const alarmText = (text: string) =>
  text
    .replace(/[[\]*_`~<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ALARM_TEXT_MAX)
    .trim();

const sorted = (list: PetAlarm[]) => [...list].sort((a, b) => a.at - b.at);

/** Adds one; a full list stays as it is. */
export function addAlarm(
  list: PetAlarm[],
  wish: AlarmWish,
  text: string,
  now: number,
  id: string = crypto.randomUUID(),
): PetAlarm[] {
  if (list.length >= MAX_ALARMS) return list;
  const clock = 'clock' in wish ? wish.clock : null;
  return sorted([
    ...list,
    { id, at: wishAt(wish, now), clock, daily: 'clock' in wish && wish.daily, text: alarmText(text) },
  ]);
}

/**
 * The alarm that is due first, if any, and the list without it; a daily one moves on to its next
 * day (however many days passed, it rings once). Several due ones come one per call.
 */
export function takeDue(list: PetAlarm[], now: number): { list: PetAlarm[]; due: PetAlarm | null } {
  const due = sorted(list)[0];
  if (!due || due.at > now) return { list, due: null };
  const rest = list.filter((alarm) => alarm !== due);
  return { list: due.daily && due.clock ? sorted([...rest, { ...due, at: nextAt(due.clock, now) }]) : rest, due };
}

/** A time of day in the app's language (a community language may have no such locale). */
export function clockLabel(at: number, lang: string): string {
  const options = { hour: '2-digit', minute: '2-digit' } as const;
  try {
    return new Date(at).toLocaleTimeString(lang, options);
  } catch {
    return new Date(at).toLocaleTimeString([], options);
  }
}

/** "today 07:30", "tomorrow 07:30", else with the date. */
export function whenLabel(at: number, now: number, lang: string): string {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  const days = day(at) - day(now);
  const time = clockLabel(at, lang);
  try {
    if (Math.abs(days) <= 1) return `${new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(days, 'day')} ${time}`;
    return `${new Date(at).toLocaleDateString(lang, { day: 'numeric', month: 'short' })} ${time}`;
  } catch {
    return new Date(at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  }
}

/** What is said when it rings. */
export function alarmWords(alarm: PetAlarm, now: number, t: Translate, lang: string): string {
  if (now - alarm.at > LATE_MS) {
    return t('pet.alarmLate', { when: whenLabel(alarm.at, now, lang), text: alarm.text || t('pet.alarmYours') });
  }
  return alarm.text || (alarm.clock ? t('pet.alarmDone', { time: clockLabel(alarm.at, lang) }) : t('pet.timerDone'));
}

function valid(raw: Partial<PetAlarm> | null): raw is PetAlarm {
  return (
    !!raw &&
    typeof raw.id === 'string' &&
    Number.isFinite(raw.at) &&
    typeof raw.text === 'string' &&
    (raw.clock === null || (Number.isInteger(raw.clock?.hour) && Number.isInteger(raw.clock?.minute)))
  );
}

export function loadAlarms(): PetAlarm[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    const list = Array.isArray(raw)
      ? raw.filter(valid).map((a): PetAlarm => ({ ...a, daily: a.daily === true && a.clock !== null }))
      : [];
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null') as { phase?: string; endsAt?: number } | null;
    if (old?.phase === 'timer' && Number.isFinite(old.endsAt)) {
      list.push({ id: 'timer', at: old.endsAt!, clock: null, daily: false, text: '' });
      saveAlarms(sorted(list));
      localStorage.removeItem(LEGACY_KEY);
    }
    return sorted(list);
  } catch {
    return [];
  }
}

export function saveAlarms(list: PetAlarm[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // The alarms then only live until the pet closes.
  }
}

/** Calls back when the other window changed the list. */
export function watchAlarms(changed: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) changed();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** The one that is due now, taken out of the stored list (null: none). Read fresh: both windows write it. */
export function takeStoredDue(now: number, skip?: (alarm: PetAlarm) => boolean): PetAlarm | null {
  const all = loadAlarms();
  const left = skip ? all.filter(skip) : [];
  const { list, due } = takeDue(skip ? all.filter((alarm) => !left.includes(alarm)) : all, now);
  if (due) saveAlarms(sorted([...list, ...left]));
  return due;
}

/** It could not be told: back into the list as it was, for the pet to ring later. */
export function putBack(alarm: PetAlarm) {
  saveAlarms(sorted([...loadAlarms().filter(({ id }) => id !== alarm.id), alarm]));
}
