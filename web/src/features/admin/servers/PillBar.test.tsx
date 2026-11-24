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

function Harness({ selected, onClear = () => {} }: { selected: AdminServer[]; onClear?: () => void }) {
  const actions = useServerActions(false, () => {});
  return (
    <div className="h0-shad" data-testid="harness">
      <PillBar selected={selected} onClear={onClear} actions={actions} />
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
});
