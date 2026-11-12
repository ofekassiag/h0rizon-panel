import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/**
 * Picks an option in a DS Select (shadcn/ui, Radix), the replacement for `user.selectOptions` on a native
 * select. `trigger` is the combobox (e.g. `screen.getByRole('combobox', { name: 'Format' })`).
 */
export async function pickOption(user: UserEvent, trigger: HTMLElement, option: string | RegExp) {
  await user.click(trigger);
  const list = await screen.findByRole('listbox');
  await user.click(within(list).getByRole('option', { name: option }));
}

/** Opens a DS Select and returns the visible option labels (then closes it with Escape). */
export async function optionLabels(user: UserEvent, trigger: HTMLElement): Promise<string[]> {
  await user.click(trigger);
  const list = await screen.findByRole('listbox');
  const labels = within(list)
    .getAllByRole('option')
    .map((o) => o.textContent ?? '');
  await user.keyboard('{Escape}');
  return labels;
}
