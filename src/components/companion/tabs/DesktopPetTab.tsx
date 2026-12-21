import { useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import { useAppStore, useStoreFields } from '../../../store/useAppStore';
import { useTranslation } from '../../../i18n';
import { Eye, EyeOff, Footprints, Hand, Keyboard, Mic, MousePointerClick, Move, Menu, Settings2, Tv } from 'lucide-react';
import { Toggle } from '../../ui/Toggle';
import { LIVELINESS } from '../pet/petTemperament';
import { PetFramePreview } from '../PetFramePreview';
import { AccessoryPicker } from '../../avatars/AccessoryPicker';
import { PetProfileDialog } from '../PetProfileDialog';
import { PetProfilePicker } from '../PetProfilePicker';
import { PetShortcutPicker } from '../PetShortcutPicker';
import { PetUnlockList } from '../PetUnlockList';
import { parseBond } from '../petBond';
import { isLocalStt } from '../../../services/petWake';
import { PROFILE_PREFS, profileOf } from '../../../services/petProfiles';
import { api } from '../../../services/api';
import { resolveGuest } from '../../../hooks/useDesktopPetGuestBridge';
import { petFigures } from '../../../hooks/useDesktopPetBridge';
import {
  clampPetHeight,
  formatAccelerator,
  FRAME_RATES,
  GUEST_FROM_GROUP,
  loadGuestCharacter,
  loadPetFraming,
  loadPetPlacement,
  loadPetPrefs,
  PET_HEIGHT_MAX,
  PET_HEIGHT_MIN,
  PET_GUEST_VISIBILITY_EVENT,
  PET_LABEL,
  PET_PREFS_EVENT,
  PET_PRESETS,
  PET_RESIZE_EVENT,
  isPet3dModel,
  PET_FIGURES,
  petFigurePath,
  petFigurePaths,
  petIsSetUp,
  petWindowSize,
  saveGuestCharacter,
  savePetPlacement,
  savePetPrefs,
  type PetPrefs,
  type PetSize,
} from '../../../services/desktopPet';

/** The pet's default shortcuts, shown until the backend has answered. */
const TOGGLE_KEYS = 'CommandOrControl+Alt+Shift+P';
const TALK_KEYS = 'CommandOrControl+Alt+Shift+M';

const SIZES: PetSize[] = ['small', 'medium', 'large'];
const SIZE_LABELS = { small: 'pet.sizeSmall', medium: 'pet.sizeMedium', large: 'pet.sizeLarge' } as const;

/**
 * Opens the desktop pet (the active avatar on the desktop), explains how to handle it and holds
 * the same switches as its right-click menu; changes reach an open pet at once.
 */
export const DesktopPetTab: React.FC = () => {
  const { t } = useTranslation();
  const store = useStoreFields(
    'toggleDesktopPet',
    'companionState',
    'activeCharacter',
    'scannedVrms',
    'activeVrmPath',
    'scannedLive2ds',
    'activeLive2dPath',
    'availableCharacters',
    'chatSessions',
    'activeChatId',
  );
  const { toggleDesktopPet, companionState, availableCharacters } = store;
  const open = !!companionState?.overlay_active;
  const [prefs, setPrefs] = useState<PetPrefs>(loadPetPrefs);
  const [height, setHeight] = useState(() => loadPetPlacement().height);

  // Changes in the pet's own menu (and its size by Ctrl+wheel) show up here.
  useEffect(() => {
    const stops = [
      listen<PetPrefs>(PET_PREFS_EVENT, ({ payload }) => setPrefs(payload)),
      listen<number>(PET_RESIZE_EVENT, ({ payload }) => setHeight(payload)),
    ];
    return () => stops.forEach((stop) => void stop.then((unlisten) => unlisten()));
  }, []);

  // The guest pet: a second, decorative figure (another character) next to the pet.
  const [guestOpen, setGuestOpen] = useState(false);
  const [guestChar, setGuestChar] = useState(loadGuestCharacter);
  useEffect(() => {
    const stop = listen<boolean>(PET_GUEST_VISIBILITY_EVENT, ({ payload }) => setGuestOpen(payload));
    return () => void stop.then((unlisten) => unlisten());
  }, []);
  // The guest lives next to the pet: with the pet gone the window is closed, so it shows as closed.
  const guestShown = guestOpen && open;
  const chooseGuest = (id: string) => {
    setGuestChar(id);
    saveGuestCharacter(id);
  };
  const toggleGuest = () => {
    if (guestShown) {
      void api.togglePetGuest(false);
      return;
    }
    const placement = loadPetPlacement(true);
    void api.togglePetGuest(true, { x: placement.x, y: placement.y, ...petWindowSize(placement.height) });
  };

  const update = (change: Partial<PetPrefs>) => {
    const next = { ...prefs, ...change };
    setPrefs(next);
    savePetPrefs(next);
    void emitTo(PET_LABEL, PET_PREFS_EVENT, next).catch(() => {});
  };

  // The first time, the user says how the pet should be; from the tray or the shortcut it just
  // opens (the main window may be hidden), and the profiles are offered here.
  const [asksProfile, setAsksProfile] = useState(false);
  const showOrHide = () => {
    if (!open && !petIsSetUp()) setAsksProfile(true);
    else void toggleDesktopPet(!open);
  };
  const openFirst = (change: Partial<PetPrefs>) => {
    update(change);
    setAsksProfile(false);
    void toggleDesktopPet(true);
  };
  const profile = profileOf(prefs);

  const pickHeight = (wanted: number) => {
    const next = clampPetHeight(wanted);
    setHeight(next);
    // An open pet resizes itself (feet stay where they stood) and saves the size, also for its model.
    if (open) void emitTo(PET_LABEL, PET_RESIZE_EVENT, next).catch(() => {});
    else savePetPlacement({ height: next });
  };

  // The global shortcuts in use, for the hints below (the pickers read and change them).
  const [shownShortcut, setShownShortcut] = useState(() => formatAccelerator(TOGGLE_KEYS));
  const [talkShortcut, setTalkShortcut] = useState(() => formatAccelerator(TALK_KEYS));
  // The wake word keeps the microphone open: only with speech recognition on this computer.
  const stt = useAppStore((s) => s.activeVoiceConfig?.stt);
  const wakeImpossible = prefs.wakeWord && stt && !isLocalStt(stt);

  // What the active character is as a pet: its 3D model unless the user chose another kind here.
  const { activeCharacter, scannedVrms, activeVrmPath, scannedLive2ds, activeLive2dPath } = store;
  const figures = useMemo(
    () => petFigures({ activeCharacter, scannedVrms, activeVrmPath, scannedLive2ds, activeLive2dPath }),
    [activeCharacter, scannedVrms, activeVrmPath, scannedLive2ds, activeLive2dPath],
  );
  const figurePaths = petFigurePaths(figures);
  const previewPath = petFigurePath(figures, prefs);
  const solid = isPet3dModel(previewPath);
  // What the bond with the active character has brought (the pet writes it while it is open).
  const bondOf = store.activeCharacter?.id ?? '';
  const [bondPoints, setBondPoints] = useState(0);
  useEffect(() => {
    if (!bondOf) return undefined;
    let live = true;
    const read = () => void api.getPetBond(bondOf).then((bond) => live && setBondPoints(parseBond(bond).points), () => {});
    read();
    window.addEventListener('focus', read);
    return () => {
      live = false;
      window.removeEventListener('focus', read);
    };
  }, [bondOf]);
  const previewFraming = useMemo(() => loadPetFraming(previewPath), [previewPath]);

  const hints = [
    { icon: Move, text: t('pet.hintDrag') },
    { icon: MousePointerClick, text: t('pet.hintClick') },
    { icon: Hand, text: t('pet.hintHands') },
    { icon: Menu, text: t('pet.hintMenu') },
    { icon: Eye, text: t('pet.hintClickThrough') },
    { icon: Keyboard, text: t('pet.hintShortcut', { shortcut: shownShortcut }) },
    { icon: Mic, text: t('pet.hintTalk', { shortcut: talkShortcut }) },
    { icon: Footprints, text: t('pet.hintCome') },
  ];

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${
      active ? 'border-accent-400 bg-accent-600 text-white' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
    }`;

  return (
    <div className="p-5 rounded-card ui-card shadow-xl space-y-5">
      <div className="border-b border-slate-800 pb-3">
        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
          <Tv className="w-4 h-4 text-blue-400" />
          {t('pet.tabTitle')}
        </h3>
        <p className="text-xs text-slate-400">{t('pet.tabIntro')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          id="setting-desktop-pet"
          onClick={showOrHide}
          aria-pressed={open}
          className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition flex items-center gap-1.5"
        >
          {open ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {t(open ? 'pet.hide' : 'pet.show')}
        </button>
      </div>
      <section className="space-y-2" aria-labelledby="pet-figure-title" data-pet-figures>
        <h4 id="pet-figure-title" className="text-xs font-bold text-slate-400">
          {t('pet.figureOf', { name: store.activeCharacter?.card?.data?.name ?? '' })}
        </h4>
        <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="pet-figure-title">
          {PET_FIGURES.map((kind) => (
            <button
              key={kind}
              id={`pet-figure-${kind}`}
              type="button"
              disabled={!figurePaths[kind]}
              aria-pressed={!!previewPath && figurePaths[kind] === previewPath}
              onClick={() => update({ figures: { ...prefs.figures, [figures.characterId]: kind } })}
              className={chip(!!previewPath && figurePaths[kind] === previewPath)}
            >
              {t(`pet.figure.${kind}`)}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">{t('pet.figureHint')}</p>
      </section>
      {asksProfile && (
        <PetProfileDialog
          onPick={(picked) => openFirst(PROFILE_PREFS[picked])}
          onLater={() => openFirst({})}
          onClose={() => setAsksProfile(false)}
        />
      )}

      <section className="space-y-2" aria-labelledby="pet-profile-title">
        <h4 id="pet-profile-title" className="text-xs font-bold text-slate-400">
          {t('pet.profile')}
          {!profile && <span className="font-normal"> · {t('pet.profile.own')}</span>}
        </h4>
        <PetProfilePicker active={profile} onPick={(picked) => update(PROFILE_PREFS[picked])} />
        <p className="text-xs text-slate-500">{t('pet.profileHint')}</p>
      </section>

      {solid && <AccessoryPicker key={previewPath} modelPath={previewPath} />}

      {previewPath && bondOf && (
        <section className="space-y-2" aria-labelledby="pet-unlocks-title" data-pet-unlocks>
          <h4 id="pet-unlocks-title" className="text-xs font-bold text-slate-400">
            {t('pet.unlock.title', { name: store.activeCharacter?.card?.data?.name ?? '' })}
          </h4>
          <PetUnlockList points={bondPoints} can={{ vrm: /\.vrm$/i.test(previewPath) || previewPath.startsWith('vroid:'), head: solid }} t={t} />
          <p className="text-xs text-slate-500">{t('pet.unlock.hint')}</p>
        </section>
      )}

      <section className="space-y-2" aria-labelledby="pet-guest-title">
        <h4 id="pet-guest-title" className="text-xs font-bold text-slate-400">
          {t('pet.guest')}
        </h4>
        <p className="text-xs text-slate-500">{t('pet.guestHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="pet-guest-figure"
            aria-label={t('pet.guestFigure')}
            value={guestChar}
            onChange={(e) => chooseGuest(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-100 max-w-[16rem]"
          >
            <option value="">{t('pet.guestNone')}</option>
            <option value={GUEST_FROM_GROUP}>{t('pet.guestGroup')}</option>
            {availableCharacters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.card.data.name}
              </option>
            ))}
          </select>
          <button
            id="pet-guest-toggle"
            onClick={toggleGuest}
            disabled={!open || !resolveGuest(store, guestChar)}
            aria-pressed={guestShown}
            className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-bold transition"
          >
            {t(guestShown ? 'pet.guestHide' : 'pet.guestShow')}
          </button>
        </div>
        {guestChar === GUEST_FROM_GROUP && <p className="text-xs text-slate-500">{t('pet.guestGroupHint')}</p>}
        <Toggle
          id="pet-guest-chat"
          label={t('pet.guestChat')}
          description={t('pet.guestChatHint')}
          checked={prefs.guestChat}
          onCheckedChange={(guestChat) => update({ guestChat })}
        />
      </section>

      <section className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4" aria-labelledby="pet-settings-title">
        <div className="space-y-4">
          <h4 id="pet-settings-title" className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
            <Settings2 className="w-3.5 h-3.5" aria-hidden />
            {t('pet.settingsTitle')}
          </h4>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-300">{t('pet.size')}</p>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('pet.size')}>
              {SIZES.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={height === PET_PRESETS[key]}
                  onClick={() => pickHeight(PET_PRESETS[key])}
                  className={chip(height === PET_PRESETS[key])}
                >
                  {t(SIZE_LABELS[key])}
                </button>
              ))}
            </div>
            <input
              id="pet-size"
              type="range"
              min={PET_HEIGHT_MIN}
              max={PET_HEIGHT_MAX}
              step={10}
              value={height}
              // Sent on release: each step would resize the open pet's window.
              onChange={(e) => setHeight(Number(e.target.value))}
              onPointerUp={(e) => pickHeight(Number(e.currentTarget.value))}
              onKeyUp={(e) => pickHeight(Number(e.currentTarget.value))}
              aria-label={t('pet.size')}
              aria-valuetext={t('pet.sizePixels', { height })}
              className="w-full accent-accent-500"
            />
            <p className="text-xs text-slate-500">{t('pet.sizeHint')}</p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-300">{t('pet.frameRate')}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('pet.frameRate')}>
              {FRAME_RATES.map((fps) => (
                <button
                  key={fps}
                  type="button"
                  aria-pressed={prefs.frameRate === fps}
                  onClick={() => update({ frameRate: fps })}
                  className={chip(prefs.frameRate === fps)}
                >
                  {t('pet.frameRateValue', { fps })}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">{t('pet.frameRateHint')}</p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-300">{t('pet.liveliness')}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('pet.liveliness')}>
              {LIVELINESS.map((liveliness) => (
                <button
                  key={liveliness}
                  type="button"
                  disabled={!prefs.idleActions}
                  aria-pressed={prefs.liveliness === liveliness}
                  onClick={() => update({ liveliness })}
                  className={`${chip(prefs.liveliness === liveliness)} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {t(`pet.liveliness.${liveliness}`)}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">{t('pet.livelinessHint')}</p>
          </div>

          <details className="group" data-pet-switches>
            <summary className="cursor-pointer rounded-lg py-1 text-xs font-semibold text-slate-300 hover:text-slate-100">
              {t('pet.allSwitches')}
            </summary>
            <div className="mt-2 space-y-4">
              <div className="rounded-xl border border-slate-800 bg-app p-1">
                <Toggle
                  id="pet-open-at-start"
                  label={t('pet.openAtStart')}
                  description={t('pet.openAtStartHint')}
                  checked={prefs.openAtStart}
                  onCheckedChange={(openAtStart) => update({ openAtStart })}
                />
                <Toggle id="pet-idle-actions" label={t('pet.idleActions')} checked={prefs.idleActions} onCheckedChange={(idleActions) => update({ idleActions })} />
                <Toggle id="pet-battery-saver" label={t('pet.batterySaver')} checked={prefs.batterySaver} onCheckedChange={(batterySaver) => update({ batterySaver })} />
                <Toggle id="pet-quiet-night" label={t('pet.quietAtNight')} checked={prefs.quietAtNight} onCheckedChange={(quietAtNight) => update({ quietAtNight })} />
                <Toggle id="pet-react-desktop" label={t('pet.reactToDesktop')} checked={prefs.reactToDesktop} onCheckedChange={(reactToDesktop) => update({ reactToDesktop })} />
                <Toggle id="pet-chat-bubbles" label={t('pet.chatBubbles')} checked={prefs.chatBubbles} onCheckedChange={(chatBubbles) => update({ chatBubbles })} />
                <Toggle id="pet-speak-remarks" label={t('pet.speakRemarks')} checked={prefs.speakRemarks} onCheckedChange={(speakRemarks) => update({ speakRemarks })} />
                <Toggle
                  id="pet-wake-word"
                  label={t('pet.wakeWord')}
                  description={t('pet.wakeWordHint')}
                  checked={prefs.wakeWord}
                  onCheckedChange={(wakeWord) => update({ wakeWord })}
                />
                {wakeImpossible && (
                  <p role="status" className="px-2 text-xs text-amber-400">{t('pet.wakeLocalOnly')}</p>
                )}
                {prefs.wakeWord && (
                  <label className="block px-2 pb-2 pt-1 text-xs text-slate-400" htmlFor="pet-wake-phrase">
                    {t('voice.wake.phrase')}
                    <input
                      id="pet-wake-phrase"
                      type="text"
                      maxLength={60}
                      autoComplete="off"
                      value={prefs.wakePhrase}
                      placeholder={t('voice.wake.phrasePlaceholder')}
                      onChange={(e) => update({ wakePhrase: e.target.value })}
                      className="mt-1 block w-full rounded-lg border border-slate-700 bg-app px-2 py-1 text-xs text-slate-200 placeholder:text-slate-500"
                    />
                  </label>
                )}
                <Toggle
                  id="pet-event-remarks"
                  label={t('pet.eventRemarks')}
                  checked={prefs.eventRemarks}
                  disabled={!prefs.chatBubbles}
                  onCheckedChange={(eventRemarks) => update({ eventRemarks })}
                />
                <Toggle
                  id="pet-comment-programs"
                  label={t('pet.commentPrograms')}
                  checked={prefs.commentPrograms}
                  disabled={!prefs.chatBubbles}
                  onCheckedChange={(commentPrograms) => update({ commentPrograms })}
                />
                <Toggle id="pet-physics" label={t('pet.physics')} checked={prefs.physics} onCheckedChange={(physics) => update({ physics })} />
                <Toggle
                  id="pet-ride-windows"
                  label={t('pet.rideWindows')}
                  checked={prefs.rideWindows}
                  disabled={!prefs.physics}
                  onCheckedChange={(rideWindows) => update({ rideWindows })}
                />
                <Toggle
                  id="pet-ragdoll"
                  label={t('pet.ragdoll')}
                  description={t('pet.ragdollHint')}
                  checked={prefs.ragdoll}
                  onCheckedChange={(ragdoll) => update({ ragdoll })}
                />
                <Toggle
                  id="pet-hide-fullscreen"
                  label={t('pet.hideInFullscreen')}
                  checked={prefs.hideInFullscreen}
                  onCheckedChange={(hideInFullscreen) => update({ hideInFullscreen })}
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-app p-1">
                <p className="px-2 pt-1.5 text-xs font-semibold text-slate-300">{t('pet.groupLife')}</p>
                <Toggle id="pet-needs" label={t('pet.needsPref')} checked={prefs.needs} onCheckedChange={(needs) => update({ needs })} />
                <Toggle
                  id="pet-knocks"
                  label={t('pet.knocks')}
                  description={t('pet.knocksHint')}
                  checked={prefs.knocks}
                  disabled={!prefs.idleActions}
                  onCheckedChange={(knocks) => update({ knocks })}
                />
                <Toggle
                  id="pet-knock-memories"
                  label={t('pet.knockMemories')}
                  description={t('pet.knockMemoriesHint')}
                  checked={prefs.knockMemories}
                  disabled={!prefs.idleActions || !prefs.knocks || !prefs.chatBubbles}
                  onCheckedChange={(knockMemories) => update({ knockMemories })}
                />
                <div className="space-y-1.5">
                  <label htmlFor="pet-sounds" className="flex justify-between text-xs font-semibold text-slate-300">
                    <span>{t('pet.sounds')}</span>
                    <span className="text-slate-500">{prefs.sounds === 0 ? t('pet.soundsOff') : `${prefs.sounds} %`}</span>
                  </label>
                  <input
                    id="pet-sounds"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={prefs.sounds}
                    onChange={(e) => update({ sounds: Number(e.target.value) })}
                    aria-valuetext={prefs.sounds === 0 ? t('pet.soundsOff') : `${prefs.sounds} %`}
                    className="w-full accent-accent-500"
                  />
                  <p className="text-xs text-slate-500">{t('pet.soundsHint')}</p>
                </div>
                <Toggle
                  id="pet-inner-life"
                  label={t('pet.innerLife')}
                  description={t('pet.innerLifeHint')}
                  checked={prefs.innerLife}
                  disabled={!prefs.idleActions}
                  onCheckedChange={(innerLife) => update({ innerLife })}
                />
                <Toggle
                  id="pet-thoughts"
                  label={t('pet.thoughts')}
                  description={t('pet.thoughtsHint')}
                  checked={prefs.thoughts}
                  disabled={!prefs.idleActions || !prefs.innerLife || !prefs.chatBubbles}
                  onCheckedChange={(thoughts) => update({ thoughts })}
                />
                <Toggle
                  id="pet-habits"
                  label={t('pet.habits')}
                  description={t('pet.habitsHint')}
                  checked={prefs.habits}
                  onCheckedChange={(habits) => update({ habits })}
                />
                <Toggle
                  id="pet-company"
                  label={t('pet.company')}
                  description={t('pet.companyHint')}
                  checked={prefs.company}
                  disabled={!prefs.physics || !prefs.idleActions}
                  onCheckedChange={(company) => update({ company })}
                />
                <Toggle
                  id="pet-break-reminder"
                  label={t('pet.breakReminder')}
                  checked={prefs.breakReminder}
                  onCheckedChange={(breakReminder) => update({ breakReminder })}
                />
                <Toggle id="pet-focus-mode" label={t('pet.focusMode')} checked={prefs.focusMode} onCheckedChange={(focusMode) => update({ focusMode })} />
                <Toggle
                  id="pet-chase-pointer"
                  label={t('pet.chasePointer')}
                  checked={prefs.chasePointer}
                  disabled={!prefs.physics}
                  onCheckedChange={(chasePointer) => update({ chasePointer })}
                />
                <Toggle id="pet-props" label={t('pet.propsPref')} checked={prefs.props} onCheckedChange={(props) => update({ props })} />
                <Toggle id="pet-traces" label={t('pet.traces')} checked={prefs.traces} onCheckedChange={(traces) => update({ traces })} />
                <Toggle
                  id="pet-nudge-windows"
                  label={t('pet.nudgeWindows')}
                  description={t('pet.nudgeWindowsHint')}
                  checked={prefs.nudgeWindows}
                  disabled={!prefs.physics}
                  onCheckedChange={(nudgeWindows) => update({ nudgeWindows })}
                />
                <Toggle
                  id="pet-weather"
                  label={t('pet.weather')}
                  description={t('pet.weatherHint')}
                  checked={prefs.weather}
                  onCheckedChange={(weather) => update({ weather })}
                />
                <label className="block px-2 pb-2 pt-1 text-xs text-slate-400" htmlFor="pet-weather-city">
                  {t('pet.weatherCity')}
                  <input
                    id="pet-weather-city"
                    type="text"
                    maxLength={80}
                    autoComplete="off"
                    value={prefs.weatherCity}
                    placeholder={t('pet.weatherCityPlaceholder')}
                    onChange={(e) => update({ weatherCity: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-700 bg-app px-2 py-1 text-xs text-slate-200 placeholder:text-slate-500"
                  />
                </label>
              </div>
            </div>
          </details>

          <PetShortcutPicker
            shortcutKey="toggle"
            label={t('pet.shortcut')}
            hint={t('pet.shortcutHint')}
            fallback={TOGGLE_KEYS}
            onKeys={setShownShortcut}
          />
          <PetShortcutPicker
            shortcutKey="talk"
            label={t('pet.talkShortcut')}
            hint={t('pet.talkShortcutHint')}
            fallback={TALK_KEYS}
            onKeys={setTalkShortcut}
          />
        </div>

        <figure className="space-y-1.5">
          <figcaption className="text-xs font-semibold text-slate-300">{t('pet.preview')}</figcaption>
          {previewPath ? (
            <PetFramePreview modelPath={previewPath} framing={previewFraming} pictures={figures.pictures} />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-app" style={petWindowSize(PET_PRESETS.small)} data-pet-preview>
              <p className="p-3 text-center text-xs text-slate-400">{t('pet.noModel')}</p>
            </div>
          )}
        </figure>
      </section>

      <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {hints.map(({ icon: Icon, text }) => (
          <li key={text} className="p-3 rounded-xl bg-app border border-slate-800 flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
            <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-cyan-400" aria-hidden />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">{t('pet.platformNote')}</p>
    </div>
  );
};
