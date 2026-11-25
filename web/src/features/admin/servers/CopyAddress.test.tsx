import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CopyAddress } from './CopyAddress';

describe('CopyAddress', () => {
  it('copies the address, says Copied, and keeps the click from reaching the row', async () => {
    const user = userEvent.setup();
    const row = vi.fn();
    render(
      // biome-ignore lint/a11y/useKeyWithClickEvents: test stand-in for a table row
      // biome-ignore lint/a11y/noStaticElementInteractions: test stand-in for a table row
      <div onClick={row} onDoubleClick={row}>
        <CopyAddress value="play.example.com:25565" />
      </div>,
    );
    await user.dblClick(screen.getByRole('button', { name: 'Copy address play.example.com:25565' }));
    expect(await navigator.clipboard.readText()).toBe('play.example.com:25565');
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    expect(row).not.toHaveBeenCalled();
  });
});
