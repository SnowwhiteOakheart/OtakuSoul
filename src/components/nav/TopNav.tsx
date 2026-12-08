import { Fragment } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { NAV_GROUPS } from '../navigation';
import { navShortcut, useNavShortcuts } from '../../hooks/useNavShortcuts';

/**
 * Navigation of the Pop style: one rounded tab bar in the header. The active tab always shows its
 * name, the others from wide windows on (2xl); below that their name is hidden text and tooltip.
 */
export const TopNav = () => {
  const { t } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useNavShortcuts();

  return (
    <nav
      aria-label={t('nav.main')}
      data-nav-variant="tabs"
      className="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-full ui-surface ui-press p-1.5 [scrollbar-width:none]"
    >
      {NAV_GROUPS.map((group, index) => (
        <Fragment key={group.label}>
          {index > 0 && <span className="mx-0.5 h-5 w-0.5 shrink-0 rounded-full bg-slate-700" aria-hidden />}
          {group.items.map((item) => {
            const isActive = activeTab === item.tab;
            const shortcut = navShortcut(item.tab, t);
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => setActiveTab(item.tab)}
                aria-current={isActive ? 'page' : undefined}
                title={shortcut ? `${t(item.label)} (${shortcut})` : t(item.label)}
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2 xl:px-2.5 text-sm font-bold outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-accent-400 ${
                  isActive ? 'bg-accent-solid text-white' : 'text-slate-400 hover:bg-accent-500/10 hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className={isActive ? 'whitespace-nowrap' : 'sr-only 2xl:not-sr-only 2xl:whitespace-nowrap'}>
                  {t(item.label)}
                </span>
              </button>
            );
          })}
        </Fragment>
      ))}
    </nav>
  );
};
