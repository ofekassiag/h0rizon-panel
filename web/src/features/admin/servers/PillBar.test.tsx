import type { AdminServer } from '@h0/core/api/types';
import { setAccountPermissions } from '@h0/core/permissions';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { server as msw } from '@/test/msw';
import { useServerActions } from '../serverFleet';
import { PillBar } from './PillBar';
import { renderInRouter, server } from './testkit';

const T = { timeout: 4000 };

function Harness({
  selected,
  attention = 2,
  onClear = () => {},
  onSaveView = async () => {},
}: {
  selected: AdminServer[];
  attention?: number;
  onClear?: () => void;
  onSaveView?: (name: string, shared: boolean) => Promise<void>;
}) {
  const actions = useServerActions(false, () => {});
  return (
    <div className="h0-shad" data-testid="harness">
      <PillBar
        selected={selected}
        onClear={onClear}
        attention={attention}
        onCreate={() => {}}
        onSearch={() => {}}
        onShowAttention={() => {}}
        onSaveView={onSaveView}
        viewsAvailable
        onCopyLink={() => {}}
        actions={actions}
      />
      {actions.dialogs}
    </div>
  );
}

describe('PillBar', () => {
  beforeEach(() => {
    setAccountPermissions({ admin: true });
    msw.use(
      http.get('*/api/admin/nodes', () =>
        HttpResponse.json({ nodes: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
    );
  });

  it('holds the page actions when nothing is selected', async () => {
    renderInRouter(() => <Harness selected={[]} />);
    const bar = await screen.findByRole('toolbar', { name: 'Page actions' }, T);
    for (const name of ['Create server', 'Search', 'Share'])
      expect(within(bar).getByRole('button', { name })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Needs you (2)' })).toBeInTheDocument();
  });

  it('offers Create server only to admins who may create servers', async () => {
    setAccountPermissions({
      admin: false,
      role: { admin_permissions: ['servers.read', 'servers.update', 'servers.delete'] },
    });
    renderInRouter(() => <Harness selected={[]} />);
    const bar = await screen.findByRole('toolbar', { name: 'Page actions' }, T);
    expect(within(bar).queryByRole('button', { name: 'Create server' })).toBeNull();
  });

  it('drops the count when nothing needs you', async () => {
    renderInRouter(() => <Harness selected={[]} attention={0} />);
    const bar = await screen.findByRole('toolbar', { name: 'Page actions' }, T);
    expect(within(bar).getByRole('button', { name: 'Needs you' })).toBeInTheDocument();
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

  it('saves the current filters as a view', async () => {
    const onSaveView = vi.fn(async () => {});
    renderInRouter(() => <Harness selected={[]} onSaveView={onSaveView} />);
    const bar = await screen.findByRole('toolbar', { name: 'Page actions' }, T);
    await userEvent.click(within(bar).getByRole('button', { name: 'Share' }));
    await userEvent.type(await screen.findByLabelText('View name', {}, T), 'Big ones');
    await userEvent.click(screen.getByRole('switch', { name: 'Share with admins' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save view' }));
    expect(onSaveView).toHaveBeenCalledWith('Big ones', true);
  });
});
