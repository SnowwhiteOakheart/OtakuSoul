import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Opens a DropdownMenu by its trigger's name and returns the item (menuitem, -checkbox, -radio) with the given label. */
export async function openMenuItem(user: UserEvent, trigger: string, item: string) {
  await user.click(screen.getByRole('button', { name: trigger }));
  const menu = await screen.findByRole('menu');
  const button = within(menu).getByText(item).closest('button');
  if (!button) throw new Error(`Menüpunkt ${item} fehlt`);
  return button;
}

/** Opens a DropdownMenu and clicks one of its items. */
export async function pickMenuItem(user: UserEvent, trigger: string, item: string) {
  await user.click(await openMenuItem(user, trigger, item));
}
