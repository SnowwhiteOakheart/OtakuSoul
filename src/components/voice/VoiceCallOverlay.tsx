import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Captions, CaptionsOff, Ear, Eye, Maximize2, Mic, Minimize2, PhoneOff } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation, type TranslationKey } from '../../i18n';
import { audioPlayer } from '../../services/audioPlayer';
import { usePersistentFlag } from '../../hooks/usePersistentFlag';
import { CallLookBadge, CallLookPanel } from './CallLookPanel';
import type { CallLook, LookWindow } from './useCallLook';
import { chatSpeakers, presentedAs } from '../../utils/groupChat';

const SAMPLES = 48;

/**
 * A live waveform: the microphone level while the user speaks, the voice's loudness while the
 * character answers. Drawn on a canvas only when a new sample arrives (no endless animation).
 */
function CallWaveform({ level, listening, className }: { level: number; listening: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const samples = useRef<number[]>(Array.from({ length: SAMPLES }, () => 0));
  const listeningRef = useRef(listening);
  useEffect(() => {
    listeningRef.current = listening;
  }, [listening]);

  const draw = () => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const { width, height } = el;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = getComputedStyle(el).color;
    const bar = width / SAMPLES;
    samples.current.forEach((value, i) => {
      const h = Math.max(2, Math.min(1, value) * height);
      ctx.fillRect(i * bar + bar * 0.2, (height - h) / 2, bar * 0.6, h);
    });
  };
  const push = (value: number) => {
    samples.current.push(value);
    samples.current.shift();
    draw();
  };

  // Microphone: each level from the capture is one sample.
  useEffect(() => {
    if (listening) push(level);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- one sample per level update
  }, [level, listening]);

  // The character's voice: frames from the playback analyser.
  useEffect(() => audioPlayer.onAudioFrame((amplitude) => {
    if (!listeningRef.current) push(Math.min(1, amplitude * 2.5));
  }), []);

  useEffect(draw, []);
  return <canvas ref={canvas} width={SAMPLES * 6} height={48} className={className} aria-hidden="true" data-call-waveform />;
}

/** Wake word of the call: on/off, an own phrase (empty = the names), and whether it was just said. */
export interface CallWakeWord {
  on: boolean;
  phrase: string;
  /** The word shown in the hint (own phrase or the character's name). */
  word: string;
  armed: boolean;
  setOn: (on: boolean) => void;
  setPhrase: (phrase: string) => void;
}

interface VoiceCallOverlayProps {
  stateLabel: TranslationKey;
  state: string;
  level: number;
  micLabel: TranslationKey;
  micDisabled: boolean;
  onMic: () => void;
  onEnd: () => void;
  wake?: CallWakeWord;
  /** Showing the character a window or oneself. */
  look?: CallLook;
}

/**
 * Call mode: a calm full view while a voice call runs – the character in focus, a live waveform,
 * the conversation as captions that can be hidden, and a small dock to keep chatting beside it.
 */
export function VoiceCallOverlay({ stateLabel, state, level, micLabel, micDisabled, onMic, onEnd, wake, look }: VoiceCallOverlayProps) {
  const { t } = useTranslation();
  const [choosing, setChoosing] = useState(false);
  const pick = (target: LookWindow | 'webcam') => {
    setChoosing(false);
    void look?.show(target);
  };
  const [minimized, setMinimized] = usePersistentFlag('otakusoul.call.minimized', false);
  const [captions, setCaptions] = usePersistentFlag('otakusoul.call.captions', true);
  const {
    activeChatId, chatSessions, activeCharacter, availableCharacters, generationSpeakerId, replyLanguage, activePersona, storedMessages,
    streamingText: streaming,
  } = useStoreFields(
    'activeChatId', 'chatSessions', 'activeCharacter', 'availableCharacters', 'generationSpeakerId', 'replyLanguage', 'activePersona',
    'storedMessages', 'streamingText',
  );
  const speakers = chatSpeakers(activeCharacter, chatSessions.find((c) => c.id === activeChatId), availableCharacters);
  const speaker = (speakers.find((p) => p.id === generationSpeakerId) ?? speakers[0])?.character ?? activeCharacter;
  const recent = storedMessages.filter((m) => m.role !== 'system').slice(-4);
  const userName = activePersona.name;
  const nameOf = (speakerId: string) => {
    const character = speakerId ? availableCharacters.find((c) => c.id === speakerId) : activeCharacter;
    return character ? presentedAs(character, replyLanguage).name : '';
  };
  const name = speaker ? presentedAs(speaker, replyLanguage).name : '';

  // Escape shrinks the full view to the dock (the call goes on; hanging up stays a button).
  useEffect(() => {
    if (minimized) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        // First the list of what to show, then the view.
        if (choosing) setChoosing(false);
        else setMinimized(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [minimized, setMinimized, choosing]);
  const listening = state === 'listening';
  const status = t(stateLabel);
  // While listening with a wake word: say who has to be addressed.
  const wakeHint = wake?.on && listening
    ? t(wake.armed ? 'voice.wake.armed' : 'voice.wake.waiting', { word: wake.word })
    : null;

  const controls = (compact: boolean) => (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onMic}
        disabled={micDisabled}
        aria-label={t(micLabel)}
        title={t(micLabel)}
        className={`${compact ? 'p-2' : 'p-3'} rounded-full border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-40`}
      >
        <Mic className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
      </button>
      {look && (
        <button
          type="button"
          onClick={() => setChoosing(!choosing)}
          aria-expanded={choosing}
          aria-label={t('voice.look.title')}
          title={t('voice.look.title')}
          data-call-look-toggle
          className={`${compact ? 'p-2' : 'p-3'} rounded-full border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700`}
        >
          <Eye className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
        </button>
      )}
      {!compact && (
        <button
          type="button"
          onClick={() => setCaptions(!captions)}
          aria-pressed={captions}
          aria-label={t(captions ? 'voice.call.hideCaptions' : 'voice.call.showCaptions')}
          title={t(captions ? 'voice.call.hideCaptions' : 'voice.call.showCaptions')}
          data-call-captions-toggle
          className="p-3 rounded-full border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700"
        >
          {captions ? <Captions className="w-5 h-5" /> : <CaptionsOff className="w-5 h-5" />}
        </button>
      )}
      <button
        type="button"
        onClick={() => setMinimized(!minimized)}
        aria-label={t(minimized ? 'voice.call.expand' : 'voice.call.minimize')}
        title={t(minimized ? 'voice.call.expand' : 'voice.call.minimize')}
        data-call-minimize
        className={`${compact ? 'p-2' : 'p-3'} rounded-full border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700`}
      >
        {minimized ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-5 h-5" />}
      </button>
      <button
        type="button"
        onClick={onEnd}
        aria-label={t('voice.endCall')}
        title={t('voice.endCall')}
        data-call-end
        className={`${compact ? 'p-2' : 'p-3'} rounded-full bg-rose-700 text-white hover:bg-rose-600`}
      >
        <PhoneOff className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
      </button>
    </div>
  );

  if (minimized) {
    return createPortal(
      <div
        role="region"
        aria-label={t('voice.call.title', { name })}
        data-call-overlay="dock"
        className="fixed bottom-24 right-4 z-[55] flex items-center gap-3 rounded-2xl border border-cyan-500/40 bg-slate-950/95 px-3 py-2 shadow-2xl"
      >
        {speaker?.avatar_data_url && <img src={speaker.avatar_data_url} alt="" className="w-9 h-9 rounded-full object-cover" />}
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-100">{name}</p>
          <p className="text-[11px] text-cyan-200" role="status">{wakeHint ?? status}</p>
        </div>
        <CallWaveform level={level} listening={listening} className="h-6 w-24 text-cyan-400" />
        {controls(true)}
        {look && (
          <div className="absolute bottom-full right-0 mb-2 flex flex-col items-end gap-2">
            {choosing && <CallLookPanel onPick={pick} className="w-72" />}
            <CallLookBadge look={look} />
          </div>
        )}
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="false"
      aria-label={t('voice.call.title', { name })}
      data-call-overlay="full"
      className="fixed inset-0 z-[55] flex flex-col items-center justify-center gap-5 bg-slate-950/92 backdrop-blur-md p-6"
    >
      <p className="text-sm text-slate-300">{t('voice.call.title', { name })}</p>
      {speaker?.avatar_data_url ? (
        <img
          src={speaker.avatar_data_url}
          alt={name}
          className={`h-48 w-48 rounded-full object-cover border-4 ${state === 'speaking' ? 'border-cyan-400' : 'border-slate-700'}`}
        />
      ) : (
        <div className="flex h-48 w-48 items-center justify-center rounded-full border-4 border-slate-700 text-5xl font-bold text-slate-300">
          {name.slice(0, 1)}
        </div>
      )}
      <p className="text-base font-semibold text-cyan-200" role="status" data-call-status>{status}</p>
      {wakeHint && <p className="-mt-3 text-sm text-slate-300" data-call-wake-hint>{wakeHint}</p>}
      <CallWaveform level={level} listening={listening} className="h-12 w-72 max-w-full text-cyan-400" />
      {captions && (
        <div className="w-full max-w-xl max-h-[30vh] overflow-y-auto space-y-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-sm" data-call-transcript aria-live="polite">
          {recent.length === 0 && !streaming && <p className="text-slate-400">{t('voice.call.noCaptions')}</p>}
          {recent.map((m) => (
            <p key={m.id} className="text-slate-200">
              <span className="font-semibold text-slate-400">{m.role === 'user' ? userName : nameOf(m.speaker_id ?? '')}: </span>
              {m.content}
            </p>
          ))}
          {streaming && (
            <p className="text-slate-300">
              <span className="font-semibold text-slate-400">{name}: </span>
              {streaming}
            </p>
          )}
        </div>
      )}
      {look && <CallLookBadge look={look} />}
      <div className="relative">
        {controls(false)}
        {look && choosing && <CallLookPanel onPick={pick} className="absolute bottom-full left-1/2 mb-2 w-80 -translate-x-1/2" />}
      </div>
      {wake && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300">
          <button
            type="button"
            onClick={() => wake.setOn(!wake.on)}
            aria-pressed={wake.on}
            title={t('voice.wake.hint')}
            data-call-wake
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold ${wake.on ? 'border-cyan-400 bg-cyan-900/50 text-cyan-100' : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'}`}
          >
            <Ear className="w-3.5 h-3.5" aria-hidden="true" /> {t('voice.wake.toggle')}
          </button>
          {wake.on && (
            <input
              value={wake.phrase}
              onChange={(e) => wake.setPhrase(e.target.value)}
              aria-label={t('voice.wake.phrase')}
              placeholder={t('voice.wake.phrasePlaceholder')}
              data-call-wake-phrase
              className="w-56 rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
            />
          )}
        </div>
      )}
      <p className="text-xs text-slate-400">{t(wake?.on ? 'voice.wake.callHint' : 'voice.call.hint')}</p>
    </div>,
    document.body,
  );
}
