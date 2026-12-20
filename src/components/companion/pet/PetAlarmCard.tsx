import { useEffect, useState } from 'react';
import type React from 'react';
import { AlarmClock, Repeat, Timer, X } from 'lucide-react';
import type { TranslationKey } from '../../../i18n';
import {
  ALARM_TEXT_MAX,
  clockLabel,
  MAX_ALARMS,
  parseClock,
  parseMinutes,
  whenLabel,
  wishAt,
  type AlarmWish,
  type PetAlarm,
} from '../petAlarms';
import { minutesLeft, type PetTimerState } from '../petTimer';
import { PetCard } from './PetCardShell';
import { petChip } from './petChip';

export interface PetAlarmCardProps {
  alarms: PetAlarm[];
  pomodoro: PetTimerState | null;
  language: string;
  onSet: (wish: AlarmWish, text: string) => void;
  onRemove: (id: string) => void;
  onStopPomodoro: () => void;
}

interface PlacedProps extends PetAlarmCardProps {
  left: number;
  width: number;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  onBack: () => void;
  onClose: () => void;
}

type Mode = 'in' | 'at' | 'daily';
const MODES: { mode: Mode; label: TranslationKey }[] = [
  { mode: 'in', label: 'pet.alarmIn' },
  { mode: 'at', label: 'pet.alarmAt' },
  { mode: 'daily', label: 'pet.alarmDaily' },
];

const FIELD =
  'w-full rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-accent-500 focus:outline-hidden';
const ROW = 'flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-slate-800/60';
const REMOVE = 'shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100';

function wishOf(mode: Mode, when: string): AlarmWish | null {
  if (mode === 'in') {
    const minutes = parseMinutes(when);
    return minutes === null ? null : { minutes };
  }
  const clock = parseClock(when);
  return clock && { clock, daily: mode === 'daily' };
}

/** Setting alarms (after a while, at a time, daily; with words of one's own) and the list of them. */
export const PetAlarmCard: React.FC<PlacedProps> = ({
  alarms,
  pomodoro,
  language,
  onSet,
  onRemove,
  onStopPomodoro,
  left,
  width,
  t,
  onBack,
  onClose,
}) => {
  const [mode, setMode] = useState<Mode>('in');
  const [when, setWhen] = useState('');
  const [text, setText] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const wish = wishOf(mode, when);
  const full = alarms.length >= MAX_ALARMS;
  const example = t(mode === 'in' ? 'pet.alarmMinutes' : 'pet.alarmTime');
  let note = '';
  if (full) note = t('pet.alarmFull', { count: MAX_ALARMS });
  else if (wish) note = t('pet.alarmPreview', { when: whenLabel(wishAt(wish, now), now, language) });
  else if (when.trim()) note = example;

  return (
    <PetCard title={t('pet.alarms')} left={left} width={width} t={t} onBack={onBack} onClose={onClose}>
      <form
        className="space-y-1.5 px-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!wish || full) return;
          onSet(wish, text);
          setWhen('');
          setText('');
        }}
      >
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t('pet.alarmNew')}>
          {MODES.map(({ mode: option, label }) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={mode === option}
              onClick={() => setMode(option)}
              className={petChip(mode === option)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <input
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened on purpose to type right away
          autoFocus
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          placeholder={example}
          aria-label={example}
          aria-invalid={when.trim() !== '' && !wish}
          className={FIELD}
        />
        <input
          value={text}
          maxLength={ALARM_TEXT_MAX}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('pet.alarmText')}
          aria-label={t('pet.alarmText')}
          className={FIELD}
        />
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-[11px] text-slate-400" aria-live="polite">
            {note}
          </p>
          <button type="submit" disabled={!wish || full} className="rounded-lg bg-accent-600 px-2.5 py-1 text-white disabled:opacity-40">
            {t('pet.alarmSet')}
          </button>
        </div>
      </form>

      <ul className="space-y-0.5">
        {pomodoro && (
          <li className={ROW}>
            <Repeat className="h-3.5 w-3.5 shrink-0 text-accent-300" aria-hidden />
            <span className="min-w-0 flex-1 text-slate-200">
              {t('pet.timerRunning', {
                phase: t(`pet.timerPhase.${pomodoro.phase}` as TranslationKey),
                minutes: minutesLeft(pomodoro, now),
              })}
            </span>
            <button type="button" onClick={onStopPomodoro} title={t('pet.timerStop')} aria-label={t('pet.timerStop')} className={REMOVE}>
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </li>
        )}
        {alarms.map((alarm) => {
          const time = alarm.daily
            ? t('pet.alarmEveryDay', { time: clockLabel(alarm.at, language) })
            : whenLabel(alarm.at, now, language);
          const Icon = alarm.clock ? AlarmClock : Timer;
          const label = t('pet.alarmRemove', { name: alarm.text || time });
          return (
            <li key={alarm.id} className={ROW} data-pet-alarm={alarm.id}>
              <Icon className="h-3.5 w-3.5 shrink-0 text-accent-300" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-slate-200">{time}</span>
                {alarm.text && <span className="block break-words text-[11px] text-slate-400">{alarm.text}</span>}
              </span>
              <button type="button" onClick={() => onRemove(alarm.id)} title={label} aria-label={label} className={REMOVE}>
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          );
        })}
        {alarms.length === 0 && !pomodoro && <li className="px-1.5 text-slate-400">{t('pet.alarmNone')}</li>}
      </ul>
      <p className="px-1.5 text-[11px] text-slate-400">{t('pet.alarmHint')}</p>
    </PetCard>
  );
};
