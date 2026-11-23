import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { server as msw } from '@/test/msw';
import { type Row, useServerActions } from '../serverFleet';
import type { FleetStatus } from './data';
import { FocusSheet } from './FocusSheet';
import { demoRows, renderInRouter } from './testkit';
import { usePendingPower } from './usePendingPower';

const T = { timeout: 4000 };

const status = new Map<string, FleetStatus>([
  [
    'survival-uuid',
    {
      uuid: 'survival-uuid',
      reachable: true,
      players_online: 12,
      players_max: 40,
      version: 'Paper 1.21.4',
      has_icon: false,
      checked_at: 1,
    },
  ],
]);

function Harness({ rows, start }: { rows: Row[]; start: string }) {
  const [open, setOpen] = useState<string | null>(start);
  const pending = usePendingPower(rows);
  const actions = useServerActions(false, () => {}, pending.run);
  return (
    <div className="h0-shad" data-testid="harness">
      <p data-testid="open">{open ?? 'none'}</p>
      <FocusSheet
        rows={rows}
        openId={open}
        onOpenId={setOpen}
        status={status}
        actions={actions}
        pending={pending.pending}
      />
      {actions.dialogs}
    </div>
  );
}

function mount(rows: Row[], start: string) {
  const r = renderInRouter(() => <Harness rows={rows} start={start} />);
  return r;
}

describe('FocusSheet', () => {
  beforeEach(() => {
    msw.use(
      http.get('*/api/admin/nodes', () =>
        HttpResponse.json({ nodes: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.get('*/mcjars.app/api/v2/types', () => HttpResponse.json({ success: true, types: {} })),
      http.get('*/api/client/servers/:id/resources', () =>
        HttpResponse.json({
          resources: {
            state: 'running',
            cpu_absolute: 37,
            memory_bytes: 2 * 1024 ** 3,
            disk_bytes: 8 * 1024 ** 3,
            uptime: (3 * 24 + 4) * 3_600_000,
          },
        }),
      ),
    );
  });

  it('tells what a running server is doing', async () => {
    mount(demoRows(), 'survival-uuid');
    const sheet = await screen.findByRole('complementary', { name: 'survival' }, T);
    expect(within(sheet).getByText('1 of 4')).toBeInTheDocument();
    await waitFor(() =>
      expect(sheet.textContent).toContain('Running for 3d 4h with 12 of 40 players on node1.'),
    );
    expect(within(sheet).getByText('Usage · last 10 min')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Restart' })).toBeInTheDocument();
  });

  it('moves with the arrow keys and stops at the ends', async () => {
    mount(demoRows(), 'survival-uuid');
    await screen.findByRole('complementary', { name: 'survival' }, T);
    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getByTestId('open')).toHaveTextContent('survival-uuid');
    await userEvent.keyboard('{ArrowDown}');
    expect(await screen.findByRole('complementary', { name: 'skyblock' }, T)).toBeInTheDocument();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(screen.getByTestId('open')).toHaveTextContent('lobby-uuid');
  });

  it('offers Start for a stopped server and no usage', async () => {
    mount(demoRows(), 'creative-uuid');
    const sheet = await screen.findByRole('complementary', { name: 'creative' }, T);
    expect(within(sheet).getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(within(sheet).queryByText('Usage · last 10 min')).toBeNull();
  });

  it('shows the one fix for a server that needs you', async () => {
    mount(demoRows(), 'lobby-uuid');
    const sheet = await screen.findByRole('complementary', { name: 'lobby' }, T);
    expect(within(sheet).getByText('lobby didn’t install.')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'See the log' })).toBeInTheDocument();
  });

  it('closes with Esc', async () => {
    mount(demoRows(), 'survival-uuid');
    await screen.findByRole('complementary', { name: 'survival' }, T);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('open')).toHaveTextContent('none');
  });

  it('closes when its server leaves the list', async () => {
    const { rerender } = mount(demoRows(), 'survival-uuid');
    await screen.findByRole('complementary', { name: 'survival' }, T);
    rerender(<></>);
    const r2 = renderInRouter(() => <Harness rows={demoRows().slice(1)} start="survival-uuid" />);
    await r2.findByTestId('harness', {}, T);
    expect(r2.getAllByTestId('open').at(-1)).toHaveTextContent('none');
  });
});
