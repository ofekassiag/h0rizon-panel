import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { server as msw } from '@/test/msw';
import { type Row, useServerActions } from '../serverFleet';
import type { FleetStatus } from './data';
import { FleetTable } from './FleetTable';
import { EMPTY_QUERY, type ViewQuery } from './fleetView';
import { demoRows, renderInRouter, row, server } from './testkit';
import { usePendingPower } from './usePendingPower';

const T = { timeout: 4000 };

function Harness({
  rows,
  query = EMPTY_QUERY,
  onQuery = () => {},
  fleetSize,
  openId = null,
}: {
  rows: Row[];
  query?: ViewQuery;
  onQuery?: (q: ViewQuery) => void;
  fleetSize?: number;
  openId?: string | null;
}) {
  const pending = usePendingPower(rows);
  const actions = useServerActions(false, () => {}, pending.run);
  const [sel, setSel] = useState(new Set<string>());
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
  return (
    <div className="h0-shad" data-testid="harness">
      <FleetTable
        rows={rows}
        fleet={demoRows()}
        fleetSize={fleetSize ?? rows.length}
        query={query}
        onQuery={onQuery}
        selected={sel}
        onSelect={setSel}
        openId={openId}
        onOpen={() => {}}
        sheetOpen={false}
        status={status}
        actions={actions}
        pending={pending.pending}
        onCreate={() => {}}
      />
      {actions.dialogs}
    </div>
  );
}

describe('FleetTable', () => {
  it('turns to the page of the open server (the sheet stepped past this page)', async () => {
    const many = Array.from({ length: 30 }, (_, k) => row(server(`srv-${String(k + 1).padStart(2, '0')}`)));
    const { rerender } = renderInRouter(() => <Harness rows={many} openId={null} />);
    await screen.findByTestId('harness', {}, T);
    expect(screen.queryByRole('row', { name: /srv-27/ })).toBeNull();
    rerender(<></>);
    const r2 = renderInRouter(() => <Harness rows={many} openId={many[26]?.s.uuid ?? null} />);
    await r2.findByTestId('harness', {}, T);
    expect(await screen.findByRole('row', { name: /srv-27/ }, T)).toBeInTheDocument();
  });

  beforeEach(() => {
    msw.use(
      http.get('*/mcjars.app/api/v2/types', () => HttpResponse.json({ success: true, types: {} })),
      http.get('*/api/admin/nodes', () =>
        HttpResponse.json({ nodes: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
    );
  });

  it('shows players, software and an owner card', async () => {
    renderInRouter(() => <Harness rows={demoRows()} />);
    await screen.findByTestId('harness', {}, T);
    const r = screen.getByRole('row', { name: /survival/ });
    expect(within(r).getByText('12 / 40')).toBeInTheDocument();
    expect(within(r).getByText('Paper 1.21.4')).toBeInTheDocument();
    expect(
      within(screen.getByRole('row', { name: /creative/ })).getByText('—', {
        selector: '[data-col=players]',
      }),
    ).toBeInTheDocument();
    await userEvent.hover(within(screen.getByRole('row', { name: /skyblock/ })).getByText('alex'));
    expect(await screen.findByText('alex@example.com', {}, T)).toBeInTheDocument();
    expect(screen.getByText('1 server')).toBeInTheDocument();
  });

  it('opens the row menu on right-click and shows the restart right away', async () => {
    let release: () => void = () => {};
    msw.use(
      http.post(
        '*/api/admin/nodes/:node/servers/power',
        () =>
          new Promise((r) => {
            release = () => r(HttpResponse.json({}));
          }),
      ),
    );
    renderInRouter(() => <Harness rows={demoRows()} />);
    await screen.findByTestId('harness', {}, T);
    fireEvent.contextMenu(screen.getByRole('row', { name: /survival/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Restart' }, T));
    expect(
      await within(screen.getByRole('row', { name: /survival/ })).findByText('Restarting…', {}, T),
    ).toBeInTheDocument();
    release();
  });

  it('puts the badge back when the power call fails', async () => {
    msw.use(
      http.post('*/api/admin/nodes/:node/servers/power', () =>
        HttpResponse.json({ errors: ['node down'] }, { status: 502 }),
      ),
    );
    renderInRouter(() => <Harness rows={demoRows()} />);
    await screen.findByTestId('harness', {}, T);
    fireEvent.contextMenu(screen.getByRole('row', { name: /survival/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Stop' }, T));
    expect(await screen.findByText('That didn’t work', {}, T)).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /survival/ })).getByText('Running')).toBeInTheDocument();
    expect(screen.queryByText('Stopping…')).toBeNull();
  });

  it('says what the filters asked for when nothing matches', async () => {
    const onQuery = vi.fn();
    const q = { ...EMPTY_QUERY, bucket: 'stopped' as const, nodes: ['node2'], sort: 'memory' as const };
    renderInRouter(() => <Harness rows={[]} fleetSize={4} query={q} onQuery={onQuery} />);
    await screen.findByTestId('harness', {}, T);
    expect(screen.getByText('No servers on node2 are stopped.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onQuery).toHaveBeenCalledWith({ ...EMPTY_QUERY, sort: 'memory' });
  });

  it('says so when there are no servers at all', async () => {
    renderInRouter(() => <Harness rows={[]} fleetSize={0} />);
    await screen.findByTestId('harness', {}, T);
    expect(screen.getByText('No servers yet.')).toBeInTheDocument();
  });

  it('keeps a very long name on one line with its full text in the title', async () => {
    const long = 'x'.repeat(300);
    renderInRouter(() => <Harness rows={[row(server(long))]} />);
    await screen.findByTestId('harness', {}, T);
    const name = screen.getByText(long);
    expect(name).toHaveAttribute('title', long);
    expect(name.className).toContain('truncate');
  });
});
