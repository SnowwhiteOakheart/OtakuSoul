// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addAlarm,
  alarmText,
  alarmWords,
  loadAlarms,
  MAX_ALARMS,
  nextAt,
  parseClock,
  parseMinutes,
  putBack,
  saveAlarms,
  takeDue,
  takeStoredDue,
  type PetAlarm,
} from '../components/companion/petAlarms';

// Local times throughout: the tests hold in every time zone.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, day, hour, minute).getTime();
const t = (key: string, vars: Record<string, string | number> = {}) => [key, ...Object.values(vars)].join('|');

describe('what the user types', () => {
  it('reads a while', () => {
    const cases: [string, number | null][] = [
      ['25', 25], ['90 min', 90], [' 5 Minuten', 5], ['1:30', 90], ['1 h 30', 90], ['1,5 h', 90], ['2 Std.', 120], ['1440', 1440],
      ['', null], ['0', null], ['1441', null], ['abc', null], ['1:75', null], ['-5', null],
    ];
    for (const [text, minutes] of cases) expect([text, parseMinutes(text)]).toEqual([text, minutes]);
  });

  it('reads a time of day', () => {
    const cases: [string, [number, number] | null][] = [
      ['7:30', [7, 30]], ['7.05', [7, 5]], ['0730', [7, 30]], ['7', [7, 0]], ['7 Uhr', [7, 0]], ['18:30 Uhr', [18, 30]], ['0:00', [0, 0]],
      ['7:30 pm', [19, 30]], ['12 am', [0, 0]], ['12:15 p.m.', [12, 15]], ['7時30分', [7, 30]],
      ['24:00', null], ['7:60', null], ['13 pm', null], ['morgen', null], ['', null], ['7:3', null],
    ];
    for (const [text, time] of cases) {
      expect([text, parseClock(text)]).toEqual([text, time && { hour: time[0], minute: time[1] }]);
    }
  });

  it('keeps the words to one line without tags', () => {
    expect(alarmText('  Pizza\n raus! [emotion: sad] *lacht* ')).toBe('Pizza raus! emotion: sad lacht');
    expect(alarmText('x'.repeat(500))).toHaveLength(120);
  });
});

describe('alarms', () => {
  it('a time that has passed today means tomorrow, also over a month', () => {
    const time = { hour: 7, minute: 30 };
    expect(nextAt(time, at(10, 6))).toBe(at(10, 7, 30));
    expect(nextAt(time, at(10, 7, 30))).toBe(at(11, 7, 30));
    expect(nextAt(time, at(30, 8))).toBe(new Date(2026, 6, 1, 7, 30).getTime());
  });

  it('several run side by side and ring one after the other', () => {
    let list = addAlarm([], { minutes: 10 }, 'Tee', at(10, 12), 'a');
    list = addAlarm(list, { minutes: 5 }, 'Pizza', at(10, 12), 'b');
    list = addAlarm(list, { clock: { hour: 12, minute: 5 }, daily: false }, '', at(10, 12), 'c');
    expect(takeDue(list, at(10, 12, 4)).due).toBeNull();
    const rung: string[] = [];
    for (;;) {
      const next = takeDue(list, at(10, 12, 20));
      if (!next.due) break;
      rung.push(next.due.id);
      list = next.list;
    }
    expect(rung).toEqual(['b', 'c', 'a']);
    expect(list).toEqual([]);
  });

  it('a daily one goes on, and rings once after days off', () => {
    const list = addAlarm([], { clock: { hour: 7, minute: 0 }, daily: true }, 'Aufstehen', at(10, 6), 'a');
    const first = takeDue(list, at(10, 7));
    expect(first.due?.id).toBe('a');
    expect(first.list[0]!.at).toBe(at(11, 7));
    const later = takeDue(first.list, at(15, 12));
    expect(later.list[0]!.at).toBe(at(16, 7));
    expect(takeDue(later.list, at(15, 12)).due).toBeNull();
  });

  it('takes no more than fit', () => {
    let list: PetAlarm[] = [];
    for (let i = 0; i < MAX_ALARMS + 3; i += 1) list = addAlarm(list, { minutes: 5 }, '', 0, String(i));
    expect(list).toHaveLength(MAX_ALARMS);
  });

  it('says the user’s words, its own without any, and since when it is late', () => {
    const alarm: PetAlarm = { id: 'a', at: at(10, 7, 30), clock: { hour: 7, minute: 30 }, daily: false, text: '' };
    expect(alarmWords({ ...alarm, text: 'Pizza' }, alarm.at, t, 'de')).toBe('Pizza');
    expect(alarmWords(alarm, alarm.at, t, 'de')).toBe('pet.alarmDone|07:30');
    expect(alarmWords({ ...alarm, clock: null }, alarm.at, t, 'de')).toBe('pet.timerDone');
    expect(alarmWords({ ...alarm, text: 'Pizza' }, at(10, 9), t, 'de')).toBe('pet.alarmLate|heute 07:30|Pizza');
    expect(alarmWords(alarm, at(11, 9), t, 'de')).toBe('pet.alarmLate|gestern 07:30|pet.alarmYours');
    // An app language that is no locale of the browser.
    expect(alarmWords(alarm, alarm.at, t, 'mein_dialekt!')).toContain('30');
  });
});

describe('the stored list', () => {
  beforeEach(() => localStorage.clear());

  it('takes a due one out, so that only one window rings', () => {
    saveAlarms(addAlarm([], { minutes: 5 }, 'Tee', 0, 'a'));
    expect(takeStoredDue(299_999)).toBeNull();
    expect(takeStoredDue(300_000)?.text).toBe('Tee');
    expect(takeStoredDue(300_000)).toBeNull();
    expect(loadAlarms()).toEqual([]);
  });

  it('keeps one that could not be told, without holding up the others', () => {
    saveAlarms(addAlarm(addAlarm([], { minutes: 5 }, 'Tee', 0, 'a'), { minutes: 6 }, 'Kuchen', 0, 'b'));
    const tea = takeStoredDue(900_000)!;
    putBack(tea);
    expect(loadAlarms().map(({ id }) => id)).toEqual(['a', 'b']);
    const skip = (alarm: PetAlarm) => alarm.id === 'a';
    expect(takeStoredDue(900_000, skip)?.id).toBe('b');
    expect(takeStoredDue(900_000, skip)).toBeNull();
    // The pet opens: it rings after all.
    expect(takeStoredDue(900_000)?.text).toBe('Tee');
  });

  it('takes over the single timer of older versions, but not a pomodoro', () => {
    localStorage.setItem('otakusoul.desktopPetTimer', JSON.stringify({ phase: 'timer', endsAt: 1234, pomodoro: false }));
    expect(loadAlarms()).toEqual([{ id: 'timer', at: 1234, clock: null, daily: false, text: '' }]);
    expect(localStorage.getItem('otakusoul.desktopPetTimer')).toBeNull();
    expect(loadAlarms()).toHaveLength(1);
    localStorage.setItem('otakusoul.desktopPetTimer', JSON.stringify({ phase: 'work', endsAt: 99, pomodoro: true }));
    expect(loadAlarms()).toHaveLength(1);
    expect(localStorage.getItem('otakusoul.desktopPetTimer')).not.toBeNull();
  });

  it('drops what it cannot read', () => {
    localStorage.setItem('otakusoul.desktopPetAlarms', JSON.stringify([null, 5, { id: 'x' }, { id: 'a', at: 5, clock: null, daily: true, text: '' }]));
    expect(loadAlarms()).toEqual([{ id: 'a', at: 5, clock: null, daily: false, text: '' }]);
    localStorage.setItem('otakusoul.desktopPetAlarms', '{kaputt');
    expect(loadAlarms()).toEqual([]);
  });
});
