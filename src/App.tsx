import { HomeView } from './components/HomeView';
import { lazy, Suspense, useState } from 'react';
import { Header } from './components/Header';
import { NavRail } from './components/nav/NavRail';
import { SafetyCountdownBanner } from './components/companion/SafetyCountdownBanner';
import { useAppStore } from './store/useAppStore';
import { useTabHistory } from './hooks/useTabHistory';
import { useAppStartup } from './hooks/useAppStartup';
import { useCloseToTray } from './hooks/useCloseToTray';
import { useWindowShown } from './hooks/useWindowShown';
import { useSyncUpdateCheck } from './hooks/useSyncUpdateCheck';
import { useProactiveMessages } from './hooks/useProactiveMessages';
import { useJournal } from './hooks/useJournal';
import { useDesktopPetBridge } from './hooks/useDesktopPetBridge';
import { useDesktopPetGuestBridge } from './hooks/useDesktopPetGuestBridge';
import { useOverlayBridge } from './hooks/useOverlayBridge';
import { useMobileBridge } from './hooks/useMobileBridge';
import { IS_PET_BALL, IS_PET_PICKER, isPetWindow } from './services/desktopPet';
import { useTranslation } from './i18n';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { FeedbackHost } from './components/ui/feedback';
import { Live2dZipPickerHost } from './components/avatars/Live2dZipPickerModal';
import { TextContextMenu } from './components/ui/TextContextMenu';
import { CommandPalette } from './components/CommandPalette';
import { ViewSkeleton } from './components/ui';
import './App.css';

const ChatView = lazy(() => import('./components/chat/ChatView').then((module) => ({ default: module.ChatView })));
const CharacterLibraryView = lazy(() => import('./components/characters/CharacterLibraryView').then((module) => ({ default: module.CharacterLibraryView })));
const AvatarManagerView = lazy(() => import('./components/avatars/AvatarManagerView').then((module) => ({ default: module.AvatarManagerView })));
const LorebookView = lazy(() => import('./components/lorebook/LorebookView').then((module) => ({ default: module.LorebookView })));
const SettingsView = lazy(() => import('./components/settings/SettingsView').then((module) => ({ default: module.SettingsView })));
const StageView = lazy(() => import('./components/stage/StageView').then((module) => ({ default: module.StageView })));
const CompanionView = lazy(() => import('./components/companion/CompanionView').then((module) => ({ default: module.CompanionView })));
const HubView = lazy(() => import('./components/hub/HubView').then((module) => ({ default: module.HubView })));
const SongStudioView = lazy(() => import('./components/studio/SongStudioView').then((module) => ({ default: module.SongStudioView })));
const GamesView = lazy(() => import('./components/games/GamesView').then((module) => ({ default: module.GamesView })));
const ImageStudioView = lazy(() => import('./components/studio/ImageStudioView').then((module) => ({ default: module.ImageStudioView })));
const PetBall = lazy(() => import('./components/companion/PetBall').then((module) => ({ default: module.PetBall })));
const PetAreaPicker = lazy(() => import('./components/companion/PetAreaPicker').then((module) => ({ default: module.PetAreaPicker })));
const DesktopPet = lazy(() => import('./components/companion/DesktopPet').then((module) => ({ default: module.DesktopPet })));
const CharacterAiAssistantModal = lazy(() => import('./components/characters/CharacterAiAssistantModal').then((module) => ({ default: module.CharacterAiAssistantModal })));
const LogViewerModal = lazy(() => import('./components/logging/LogViewerModal').then((module) => ({ default: module.LogViewerModal })));
const FirstRunWizard = lazy(() => import('./components/onboarding/FirstRunWizard').then((module) => ({ default: module.FirstRunWizard })));
const PersonaManagerModal = lazy(() => import('./components/characters/PersonaManagerModal').then((module) => ({ default: module.PersonaManagerModal })));
const UpdaterModal = lazy(() => import('./components/updater/UpdaterModal').then((module) => ({ default: module.UpdaterModal })));

export function App() {
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const activeTab = useAppStore((s) => s.activeTab);
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  const uiStyle = useAppStore((s) => s.uiStyle);
  const isPersonaManagerOpen = useAppStore((s) => s.isPersonaManagerOpen);
  const setIsPersonaManagerOpen = useAppStore((s) => s.setIsPersonaManagerOpen);
  const { t } = useTranslation();
  const isPet = isPetWindow();
  useAppStartup(!isPet);
  useTabHistory(!isPet);
  useCloseToTray(!isPet);
  useWindowShown(!isPet);
  useProactiveMessages(!isPet);
  useJournal(!isPet);
  useDesktopPetBridge(!isPet);
  useDesktopPetGuestBridge(!isPet);
  useOverlayBridge(!isPet);
  useMobileBridge(!isPet);
  useSyncUpdateCheck(!isPet && onboardingCompleted);

  if (isPet) {
    return (
      <Suspense fallback={null}>
        {IS_PET_PICKER ? <PetAreaPicker /> : IS_PET_BALL ? <PetBall /> : <DesktopPet />}
      </Suspense>
    );
  }

  const header = <Header variant={uiStyle} onOpenCommandPalette={() => setIsCommandPaletteOpen(true)} />;
  const content = (
      <main className="app-main flex-1 flex min-w-0 overflow-hidden">
        <ErrorBoundary resetKey={activeTab}>
          <Suspense fallback={<ViewSkeleton label={t('common.loadingView')} />}>
            {activeTab === 'home' && <HomeView />}
            {activeTab === 'chat' && <ChatView />}
            {activeTab === 'characters' && <CharacterLibraryView />}
            {activeTab === 'hub' && <HubView />}
            {activeTab === 'avatars' && <AvatarManagerView />}
            {activeTab === 'lorebooks' && <LorebookView />}
            {activeTab === 'stage' && <StageView />}
            {activeTab === 'companion' && <CompanionView />}
            {activeTab === 'music' && <SongStudioView />}
            {activeTab === 'images' && <ImageStudioView />}
            {activeTab === 'games' && <GamesView />}
            {activeTab === 'settings' && <SettingsView />}
          </Suspense>
        </ErrorBoundary>
      </main>
  );

  return (
    // Glow and Pop show the style's backdrop (body) through the shell and the views (App.css).
    // One tree for both styles: Glow only adds the rail in front. Swapping trees when the saved
    // style arrives after start would remount the open view (and lose what was typed into it).
    <div className="app-shell flex flex-row w-screen h-screen text-slate-100 overflow-hidden font-sans relative">
      {uiStyle === 'glow' && <NavRail />}
      <div className="flex min-w-0 flex-1 flex-col">
        {header}
        <div className="flex-1 flex min-h-0">{content}</div>
      </div>
      <SafetyCountdownBanner />
      <Suspense fallback={null}>
        <CharacterAiAssistantModal />
        <LogViewerModal />
        <UpdaterModal />
        {isPersonaManagerOpen && <PersonaManagerModal onClose={() => setIsPersonaManagerOpen(false)} />}
        {!onboardingCompleted && <FirstRunWizard />}
      </Suspense>
      <FeedbackHost />
      <Live2dZipPickerHost />
      <TextContextMenu />
      <CommandPalette
        open={isCommandPaletteOpen}
        onOpen={() => setIsCommandPaletteOpen(true)}
        onClose={() => setIsCommandPaletteOpen(false)}
      />
    </div>
  );
}

export default App;
