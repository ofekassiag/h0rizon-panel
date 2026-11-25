import type { AdminServer } from '@h0/core/api/types';
import { setAccountPermissions } from '@h0/core/permissions';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { server as msw } from '@/test/msw';
import { useServerActions } from '../serverFleet';
import { PillBar } from './PillBar';
import { renderInRouter, server } from './testkit';

const T = { timeout: 4000 };

const next = (number: number) => ({
  slug: 'main',
  type: 'PAPER',
  software: 'paper',
  version: '1.21.4',
  build: number * 10,
  number,
});
const updates = vi.hoisted(() => ({ list: [] as { uuid: string; next: unknown }[] }));
const updateServer = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./data', async (orig) => ({
  ...(await orig<typeof import('./data')>()),
  useUpdates: () => updates.list,
}));
vi.mock('./UpdateButton', async (orig) => ({
  ...(await orig<typeof import('./UpdateButton')>()),
  updateServer,
}));

function Harness({
  selected,
  onClear = () => {},
  live,
}: {
  selected: AdminServer[];
  onClear?: () => void;
  live?: Set<string>;
}) {
  const actions = useServerActions(false, () => {});
  return (
    <div className="h0-shad" data-testid="harness">
      <PillBar selected={selected} onClear={onClear} actions={actions} live={live} />
      {actions.dialogs}
    </div>
  );
}

describe('PillBar', () => {
  beforeEach(() => {
    updates.list = [];
    updateServer.mockClear();
    setAccountPermissions({ admin: true });
    msw.use(
      http.get('*/api/admin/nodes', () =>
        HttpResponse.json({ nodes: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
    );
  });

  it('is hidden until a server is selected', async () => {
    renderInRouter(() => <Harness selected={[]} />);
    await screen.findByTestId('harness', {}, T);
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create server' })).toBeNull();
  });

  it('turns into the bulk bar with rows selected', async () => {
    const onClear = vi.fn();
    renderInRouter(() => <Harness selected={[server('a'), server('b'), server('c')]} onClear={onClear} />);
    const bar = await screen.findByRole('toolbar', { name: 'Selected servers' }, T);
    expect(within(bar).getByText('3 selected')).toBeInTheDocument();
    await userEvent.click(within(bar).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('dialog', {}, T)).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(bar).getByRole('button', { name: 'Clear selection' }));
    expect(onClear).toHaveBeenCalled();
  });

  it('updates the selected servers that have a newer build, in the tray, starting running ones again', async () => {
    const a = server('a');
    const b = server('b');
    const c = server('c');
    updates.list = [
      { uuid: a.uuid, next: next(262) },
      { uuid: c.uuid, next: next(90) },
    ];
    renderInRouter(() => <Harness selected={[a, b, c]} live={new Set([a.uuid])} />);
    const bar = await screen.findByRole('toolbar', { name: 'Selected servers' }, T);
    await userEvent.click(within(bar).getByRole('button', { name: /Update 2 servers/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Update 2 servers to their newest builds?' }, T);
    expect(dialog).toHaveTextContent('a → build 262, c → build 90');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(updateServer).toHaveBeenCalledTimes(2), T);
    expect(updateServer).toHaveBeenCalledWith(a, next(262), true, expect.any(Function));
    expect(updateServer).toHaveBeenCalledWith(c, next(90), false, expect.any(Function));
  });

  it('offers no Update when nothing selected has a newer build', async () => {
    renderInRouter(() => <Harness selected={[server('a')]} />);
    const bar = await screen.findByRole('toolbar', { name: 'Selected servers' }, T);
    expect(within(bar).queryByRole('button', { name: /Update/ })).toBeNull();
  });
});
