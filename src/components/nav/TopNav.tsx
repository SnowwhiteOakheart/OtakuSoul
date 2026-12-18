import { Fragment } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { NAV_GROUPS } from '../navigation';
import { navShortcut, useNavShortcuts } from '../../hooks/useNavShortcuts';
import { useNavExpansion } from '../../hooks/useNavExpansion';
import { navModeOf } from '../../utils/navMode';

/**
 * Navigation of the Pop style: one rounded tab bar in the header. The active tab always shows its
 * name, the others from wide windows on (2xl). Below that the names need more room:
 * - pinned: they stand under the icons, and the bar wraps instead of hiding tabs;
 * - on hover or keyboard focus: a panel with every name opens under the bar. Widening the bar
 *   itself would move the tabs away from under the pointer.
 */
export const TopNav = () => {
  const { t } = useTranslation();
  const { activeTab, setActiveTab, navPinned, navHover, setNavPinned } = useStoreFields(
    'activeTab', 'setActiveTab', 'navPinned', 'navHover', 'setNavPinned',
  );
  useNavShortcuts();
  const { expanded, close, handlers } = useNavExpansion(navHover && !navPinned);
  const open = (tab: typeof activeTab) => {
    setActiveTab(tab);
    close();
  };
  const PinIcon = navPinned ? PinOff : Pin;

  return (
    <div className="relative flex min-w-0" {...handlers}>
      <nav
        aria-label={t('nav.main')}
        data-nav-variant="tabs"
        data-nav-mode={navModeOf(navPinned, navHover)}
        data-nav-expanded={navPinned || expanded}
        className={`flex min-w-0 items-center gap-0.5 ui-surface ui-press p-1.5 ${
          navPinned ? 'flex-wrap justify-center rounded-card' : 'overflow-x-auto rounded-full [scrollbar-width:none]'
        }`}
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
                  onClick={() => open(item.tab)}
                  aria-current={isActive ? 'page' : undefined}
                  title={shortcut ? `${t(item.label)} (${shortcut})` : t(item.label)}
                  className={`flex shrink-0 items-center font-bold outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-accent-400 ${
                    navPinned
                      ? 'flex-col gap-0.5 rounded-control px-1.5 py-1 text-[11px] leading-tight 2xl:h-9 2xl:flex-row 2xl:gap-1.5 2xl:px-2.5 2xl:text-sm'
                      : 'h-9 gap-1.5 rounded-full px-2 text-sm xl:px-2.5'
                  } ${isActive ? 'bg-accent-solid text-white' : 'text-slate-400 hover:bg-accent-500/10 hover:text-slate-100'}`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className={isActive || navPinned ? 'whitespace-nowrap' : 'sr-only 2xl:not-sr-only 2xl:whitespace-nowrap'}>
                    {t(item.label)}
                  </span>
                </button>
              );
            })}
          </Fragment>
        ))}
        {/* Wide windows show every name anyway. */}
        <button
          type="button"
          data-nav-pin
          onClick={() => setNavPinned(!navPinned)}
          aria-label={navPinned ? t('nav.unpin') : t('nav.pin')}
          title={navPinned ? t('nav.unpin') : t('nav.pin')}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 outline-hidden transition-colors hover:bg-accent-500/10 hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-accent-400 2xl:hidden"
        >
          <PinIcon className="h-3.5 w-3.5" aria-hidden />
        </button>
      </nav>

      {/* The same tabs with their names, for mouse and eyes only: the bar above already carries
          them for keyboard and screen readers. The padding bridges the gap to the bar. */}
      {expanded && (
        <div aria-hidden data-nav-panel className="absolute left-1/2 top-full -translate-x-1/2 pt-2.5 2xl:hidden">
          <div className="flex gap-3 rounded-card border-2 nav-overlay ui-press p-3">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="flex min-w-36 flex-col gap-0.5">
                <span className="px-2.5 pb-1 text-xs font-bold text-slate-400">{t(group.label)}</span>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.tab}
                      type="button"
                      tabIndex={-1}
                      onClick={() => open(item.tab)}
                      className={`flex h-9 items-center gap-2.5 whitespace-nowrap rounded-control px-2.5 text-sm font-bold transition-colors ${
                        activeTab === item.tab ? 'bg-accent-solid text-white' : 'text-slate-300 hover:bg-accent-500/10 hover:text-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      {t(item.label)}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
