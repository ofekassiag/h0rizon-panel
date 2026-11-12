import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Menu } from './Menu';

describe('Menu', () => {
  it('opens, navigates with arrows, selects with Enter, closes with Escape', async () => {
    const start = vi.fn();
    const restart = vi.fn();
    render(
      <Menu
        label="Power"
        trigger={(p) => (
          <button type="button" {...p}>
            Open
          </button>
        )}
        entries={[
          { type: 'item', label: 'Start', onSelect: start },
          { type: 'sep' },
          { type: 'item', label: 'Restart', onSelect: restart },
        ]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(trigger);
    expect(screen.getByRole('menu', { name: 'Power' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // opened with the mouse, Radix focuses the menu itself: the first ArrowDown lands on Start
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await vi.waitFor(() => expect(restart).toHaveBeenCalledOnce());
    expect(start).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('Menu on touch', () => {
  it('opens on click (after the finger lifts), so the item under the finger is not selected', async () => {
    const pick = vi.fn();
    render(
      <Menu
        label="Row"
        trigger={(p) => (
          <button type="button" {...p}>
            Dots
          </button>
        )}
        entries={[{ type: 'item', label: 'Delete', onSelect: pick }]}
      />,
    );
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Dots' });
    await user.pointer({ keys: '[TouchA>]', target: trigger });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.pointer({ keys: '[/TouchA]', target: trigger });
    expect(await screen.findByRole('menu', { name: 'Row' })).toBeInTheDocument();
    expect(pick).not.toHaveBeenCalled();
  });
});
