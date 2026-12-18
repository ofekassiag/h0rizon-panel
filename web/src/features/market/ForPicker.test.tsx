import type { ApiServer } from '@h0/core/api/types';
import type { MarketTarget } from '@h0/core/marketCompat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ForPicker } from './ForPicker';
import { MarketImage } from './Fused';
import type { useMarketTarget } from './target';

const server = { uuid_short: '10000000', name: 'Survival' } as ApiServer;
const target: MarketTarget = {
  server: server.uuid_short,
  serverName: server.name,
  instance: null,
  name: 'Survival',
  root: '/',
  software: 'paper',
  version: '1.21.4',
  active: true,
};
const instance: MarketTarget = { ...target, instance: 'creative', name: 'Creative' };

function picker(overrides: Partial<ReturnType<typeof useMarketTarget>> = {}) {
  const set = vi.fn();
  const retry = vi.fn();
  const queryClient = new QueryClient();
  queryClient.setQueryData(['market', 'targets', server.uuid_short], [target, instance]);
  render(
    <QueryClientProvider client={queryClient}>
      <ForPicker
        t={{
          servers: [server],
          server,
          targets: [target, instance],
          target,
          loading: false,
          error: null,
          set,
          retry,
          ...overrides,
        }}
      />
    </QueryClientProvider>,
  );
  return { set, retry };
}

it('moves focus into the server menu, navigates by keyboard and returns focus when selecting or escaping', async () => {
  const user = userEvent.setup();
  const { set } = picker();
  const trigger = screen.getByRole('button', { name: /For Survival/ });
  trigger.focus();
  await user.keyboard('{Enter}');
  const [survival, creative] = screen.getAllByRole('menuitemradio');
  expect(survival).toHaveFocus();
  await user.keyboard('{End}');
  expect(creative).toHaveFocus();
  await user.keyboard('{Home}{ArrowDown}');
  expect(creative).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(set).toHaveBeenCalledWith({ server: server.uuid_short, instance: 'creative' });
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();

  await user.keyboard('{ArrowUp}');
  expect(screen.getAllByRole('menuitemradio')[1]).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});

it('offers retry when the selected installation target is unavailable', async () => {
  const user = userEvent.setup();
  const { retry } = picker({ target: null, error: new Error('Unavailable') });
  const trigger = screen.getByRole('button', { name: /Target unavailable/ });
  await user.click(trigger);
  await user.click(screen.getByRole('menuitem', { name: 'Retry' }));
  expect(retry).toHaveBeenCalledOnce();
  expect(trigger).toHaveFocus();
});

it('replaces a failed catalog image with the supplied fallback', () => {
  render(
    <MarketImage
      src="https://example.test/missing.png"
      alt="Cover"
      fallback={<span>Cover unavailable</span>}
    />,
  );
  fireEvent.error(screen.getByRole('img', { name: 'Cover' }));
  expect(screen.getByText('Cover unavailable')).toBeInTheDocument();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
});
