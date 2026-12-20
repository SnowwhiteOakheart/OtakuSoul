import { useMemo } from 'react';
import { currentMonitor, getCurrentWindow, LogicalSize, PhysicalPosition } from '@tauri-apps/api/window';
import type { TranslationKey } from '../../../i18n';
import { within } from './petConstants';
import { buildPetMenu, type PetMenuArgs, type PetMenuItem } from './petMenuModel';
import { PetRadialMenu } from './PetRadialMenu';
import { PetAlarmCard, type PetAlarmCardProps } from './PetAlarmCard';
import { PetSettingsCard } from './PetSettingsCard';
import { openArc, radialRings, type VisibleBox } from './radialLayout';

/** The settings card wants at least this much window width (logical px). */
export const SETTINGS_WIDTH = 300;
/** The settings card is at most this wide (logical px). */
export const SETTINGS_CARD_MAX = 284;

/** The window as the menu widened it: its width and height and the part on the screen (logical px). */
export interface MenuSpread {
  /** The pet's own width before; the figure keeps it, centred. */
  baseWidth: number;
  width: number;
  height: number;
  visible: VisibleBox;
}

/**
 * Widens (or narrows) the window to `target` around its middle, keeping its height, so the
 * figure stays where it is on the screen. Not kept inside the work area (like peeking): the part
 * off the screen is reported instead, and the ring opens towards the rest.
 */
export async function spreadWindow(target: number): Promise<Omit<MenuSpread, 'baseWidth'>> {
  const win = getCurrentWindow();
  const [position, size, factor, monitor] = await within(
    Promise.all([win.outerPosition(), win.innerSize(), win.scaleFactor(), currentMonitor().catch(() => null)]),
  );
  const width = size.width / factor;
  const height = size.height / factor;
  const shift = Math.round(((target - width) / 2) * factor);
  if (Math.abs(target - width) >= 1) {
    await within(win.setSize(new LogicalSize(target, height)));
    await within(win.setPosition(new PhysicalPosition(position.x - shift, position.y)));
  }
  const x = position.x - shift;
  let visible: VisibleBox = { left: 0, top: 0, right: target, bottom: height };
  if (monitor) {
    const { position: at, size: extent } = monitor.workArea;
    visible = {
      left: Math.max(0, (at.x - x) / factor),
      top: Math.max(0, (at.y - position.y) / factor),
      right: Math.min(target, (at.x + extent.width - x) / factor),
      bottom: Math.min(height, (at.y + extent.height - position.y) / factor),
    };
  }
  return { width: target, height, visible };
}

/** The ring or one of its cards over the widened window (geometry from its size and the screen). */
export function PetMenuLayer({
  overlay,
  spread,
  args,
  alarmCard,
  t,
  onRun,
  onBack,
  onClose,
}: {
  overlay: 'radial' | 'settings' | 'alarms';
  spread: MenuSpread;
  args: PetMenuArgs;
  alarmCard: PetAlarmCardProps;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  onRun: (item: PetMenuItem) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const model = buildPetMenu(args);
  const rings = useMemo(() => radialRings(spread.height, spread.width / 2), [spread.height, spread.width]);
  const arc = useMemo(() => (rings ? openArc(rings, spread.visible) : null), [rings, spread.visible]);
  if (overlay !== 'radial') {
    // Centred on the figure, kept on the visible part of the window.
    const width = Math.min(SETTINGS_CARD_MAX, spread.width - 16);
    const low = Math.max(8, spread.visible.left + 8);
    const high = Math.max(low, Math.min(spread.width - width - 8, spread.visible.right - width - 8));
    const left = Math.min(high, Math.max(low, (spread.width - width) / 2));
    if (overlay === 'alarms') return <PetAlarmCard {...alarmCard} left={left} width={width} t={t} onBack={onBack} onClose={onClose} />;
    return <PetSettingsCard model={model} left={left} width={width} t={t} onBack={onBack} onClose={onClose} />;
  }
  if (!rings || !arc) return null;
  return (
    <PetRadialMenu
      items={model.actions}
      rings={rings}
      arc={arc}
      title={model.title}
      ariaLabel={t('pet.menuLabel')}
      onRun={onRun}
      onClose={onClose}
    />
  );
}
