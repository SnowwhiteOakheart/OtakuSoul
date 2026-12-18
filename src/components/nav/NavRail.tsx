import { Fragment } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { APP_NAME } from '../../constants/branding';
import { NAV_GROUPS } from '../navigation';
import { navShortcut, useNavShortcuts } from '../../hooks/useNavShortcuts';
import { useNavExpansion } from '../../hooks/useNavExpansion';
import { navModeOf } from '../../utils/navMode';
import glowIconUrl from '../../assets/illustrations/icon-glow.webp';

/**
 * Navigation of the Glow style: a slim glass rail. It shows icons only, or the names next to them:
 * pinned (pushes the content aside) or while the pointer is over it (lies over the content, so
 * nothing jumps). Icons keep their place in every state. Every entry keeps its name as (hidden)
 * text and as tooltip with the shortcut. Settings sit at the bottom, apart from the rest.
 */
export const NavRail = () => {
  const { t } = useTranslation();
  const { activeTab, setActiveTab, navPinned, navHover, setNavPinned } = useStoreFields(
    'activeTab', 'setActiveTab', 'navPinned', 'navHover', 'setNavPinned',
  );
  useNavShortcuts();
  const { expanded: overlay, close, handlers } = useNavExpansion(navHover && !navPinned);
  const wide = navPinned || overlay;
  // The chosen view is what matters now: the open rail gets out of its way.
  const open = (tab: typeof activeTab) => {
    setActiveTab(tab);
    close();
  };

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.tab !== 'settings'),
  })).filter((group) => group.items.length > 0);
  const settings = NAV_GROUPS.flatMap((group) => group.items).find((item) => item.tab === 'settings');
  const rowWidth = wide ? 'w-[10.25rem]' : 'w-11';

  const entry = (item: (typeof NAV_GROUPS)[number]['items'][number]) => {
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
        className={`relative flex h-11 ${rowWidth} shrink-0 items-center rounded-control text-left outline-hidden transition-all motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-accent-400 ${
          isActive
            ? 'bg-accent-500/25 text-accent-100 ui-glow'
            : 'text-slate-400 hover:bg-accent-500/10 hover:text-slate-100'
        }`}
      >
        <Icon className="mx-3 h-5 w-5 shrink-0" aria-hidden />
        <span className={wide ? 'line-clamp-2 min-w-0 pr-2 text-sm font-medium leading-tight' : 'sr-only'}>{t(item.label)}</span>
      </button>
    );
  };

  const PinIcon = navPinned ? PinOff : Pin;
  return (
    <nav
      aria-label={t('nav.main')}
      data-nav-variant="rail"
      data-nav-mode={navModeOf(navPinned, navHover)}
      data-nav-expanded={wide}
      {...handlers}
      // Open over the content it also covers the header next to it (z-49), but no dialog or menu:
      // those have z-50 as well and come later in the document.
      className={`relative shrink-0 ${navPinned ? 'w-48' : 'w-[4.5rem]'} ${overlay ? 'z-50' : 'z-40'}`}
    >
      <div
        className={`absolute inset-y-0 left-0 flex flex-col gap-1.5 overflow-hidden border-r py-3 backdrop-blur-xl transition-[width] duration-200 motion-reduce:transition-none ${
          wide ? 'w-48' : 'w-[4.5rem]'
        } ${overlay ? 'nav-overlay shadow-2xl shadow-black/20' : 'border-white/6 bg-white/3'}`}
      >
        <button
          type="button"
          onClick={() => open('chat')}
          aria-label={t('header.home')}
          title={APP_NAME}
          className={`ml-3.5 flex h-11 ${rowWidth} shrink-0 items-center gap-2.5 rounded-control outline-hidden focus-visible:ring-2 focus-visible:ring-accent-400`}
        >
          <img src={glowIconUrl} alt="" className="ml-0.5 h-10 w-10 shrink-0 rounded-xl drop-shadow-[0_0_14px_var(--theme-accent)]" />
          {wide && <span className="truncate font-display text-base font-bold text-slate-100" aria-hidden>{APP_NAME}</span>}
        </button>
        <button
          type="button"
          data-nav-pin
          onClick={() => setNavPinned(!navPinned)}
          aria-label={navPinned ? t('nav.unpin') : t('nav.pin')}
          title={navPinned ? t('nav.unpin') : t('nav.pin')}
          className={`mb-0.5 ml-3.5 flex h-6 ${rowWidth} shrink-0 items-center rounded-control text-xs text-slate-400 outline-hidden transition-colors hover:bg-accent-500/10 hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-400`}
        >
          <PinIcon className="mx-[0.9375rem] h-3.5 w-3.5 shrink-0" aria-hidden />
          {wide && <span className="truncate pr-3" aria-hidden>{navPinned ? t('nav.unpinShort') : t('nav.pinShort')}</span>}
        </button>
        {/* Padding on top and bottom leaves room for the glow and focus ring at the edges. */}
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overflow-x-hidden py-0.5 pl-3.5">
          {groups.map((group, index) => (
            <Fragment key={group.label}>
              {index > 0 && <span className={`my-1.5 ml-2.5 h-px shrink-0 bg-white/10 ${wide ? 'w-36' : 'w-6'}`} aria-hidden />}
              {group.items.map(entry)}
            </Fragment>
          ))}
        </div>
        {settings && <div className="ml-3.5 shrink-0">{entry(settings)}</div>}
      </div>
    </nav>
  );
};
