import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { SHORTCUT_TABS } from '../components/navigation';
import type { useTranslation } from '../i18n';

/** Ctrl+1…9 opens the tabs in navigation order, Ctrl+, the settings – in every interface style. */
export function useNavShortcuts() {
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key === ',') {
        event.preventDefault();
        setActiveTab('settings');
        return;
      }
      const tab = SHORTCUT_TABS[Number(event.key) - 1];
      if (tab && /^[1-9]$/.test(event.key)) {
        event.preventDefault();
        setActiveTab(tab);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab]);
}

/** Tooltip text of a navigation entry, with its keyboard shortcut if it has one. */
export function navShortcut(tab: string, t: ReturnType<typeof useTranslation>['t']) {
  if (tab === 'settings') return t('nav.shortcut', { key: ',' });
  const index = SHORTCUT_TABS.indexOf(tab as (typeof SHORTCUT_TABS)[number]);
  return index >= 0 && index < 9 ? t('nav.shortcut', { key: index + 1 }) : '';
}
