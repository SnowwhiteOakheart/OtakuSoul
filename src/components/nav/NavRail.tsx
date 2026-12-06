import { Fragment } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { APP_NAME } from '../../constants/branding';
import { NAV_GROUPS } from '../navigation';
import { navShortcut, useNavShortcuts } from '../../hooks/useNavShortcuts';
import glowIconUrl from '../../assets/illustrations/icon-glow.webp';

/**
 * Navigation of the Glow style: a slim glass rail with icons only. Every entry keeps its name as
 * hidden text (screen readers, tests that click by text) and shows it with the shortcut as tooltip.
 * Settings sit at the bottom, apart from the rest.
 */
export const NavRail = () => {
  const { t } = useTranslation();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  useNavShortcuts();

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.tab !== 'settings'),
  })).filter((group) => group.items.length > 0);
  const settings = NAV_GROUPS.flatMap((group) => group.items).find((item) => item.tab === 'settings');

  const entry = (item: (typeof NAV_GROUPS)[number]['items'][number]) => {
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
        className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-control outline-hidden transition-all focus-visible:ring-2 focus-visible:ring-accent-400 ${
          isActive
            ? 'bg-accent-500/25 text-accent-100 ui-glow'
            : 'text-slate-400 hover:bg-accent-500/10 hover:text-slate-100'
        }`}
      >
        <Icon className="h-5 w-5" aria-hidden />
        <span className="sr-only">{t(item.label)}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label={t('nav.main')}
      data-nav-variant="rail"
      className="relative z-40 flex w-[4.5rem] shrink-0 flex-col items-center gap-1.5 border-r border-white/6 bg-white/3 py-3 backdrop-blur-xl"
    >
      <button
        type="button"
        onClick={() => setActiveTab('chat')}
        aria-label={t('header.home')}
        title={APP_NAME}
        className="mb-3 grid h-11 w-11 place-items-center rounded-control outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400"
      >
        <img src={glowIconUrl} alt="" className="h-10 w-10 rounded-xl drop-shadow-[0_0_14px_var(--theme-accent)]" />
      </button>
      <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden px-1.5">
        {groups.map((group, index) => (
          <Fragment key={group.label}>
            {index > 0 && <span className="my-1.5 h-px w-6 shrink-0 bg-white/10" aria-hidden />}
            {group.items.map(entry)}
          </Fragment>
        ))}
      </div>
      {settings && entry(settings)}
    </nav>
  );
};
