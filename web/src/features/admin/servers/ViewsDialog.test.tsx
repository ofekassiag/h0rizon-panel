import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedView } from './data';
import { EMPTY_QUERY } from './fleetView';
import { ViewsDialog } from './ViewsDialog';

const mine: SavedView = {
  id: 'v1',
  name: 'node2 Paper',
  query: { ...EMPTY_QUERY, nodes: ['node2'] },
  shared: false,
  mine: true,
  owner_username: 'steve',
};
const theirs: SavedView = {
  ...mine,
  id: 'v2',
  name: 'Big ones',
  shared: true,
  mine: false,
  owner_username: 'mia',
};

function setup() {
  const api = {
    rename: vi.fn(async () => {}),
    share: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    create: vi.fn(async () => {}),
    onSaveCurrent: vi.fn(async () => {}),
  };
  render(<ViewsDialog open onOpenChange={() => {}} views={[mine, theirs]} {...api} />);
  return api;
}

describe('ViewsDialog', () => {
  it('wears the dialog shell: surface and title classes, no red', () => {
    setup();
    const box = screen.getByRole('dialog');
    expect(box).toHaveClass('h0d-surface');
    expect(screen.getByText('Saved views')).toHaveClass('h0d-title');
    expect(box.innerHTML).not.toMatch(/(^|[\s"])(text|bg)-destructive/);
  });

  it('renames one of your views', async () => {
    const api = setup();
    const name = screen.getByRole('textbox', { name: 'Name of node2 Paper' });
    await userEvent.clear(name);
    await userEvent.type(name, 'node2 builds{Enter}');
    expect(api.rename).toHaveBeenCalledWith('v1', 'node2 builds');
  });

  it('shares and deletes one of your views', async () => {
    const api = setup();
    await userEvent.click(screen.getByRole('switch', { name: 'Share node2 Paper with admins' }));
    expect(api.share).toHaveBeenCalledWith('v1', true);
    await userEvent.click(screen.getByRole('button', { name: 'Delete node2 Paper' }));
    expect(api.remove).toHaveBeenCalledWith('v1');
  });

  it('copies a view another admin shared into your own', async () => {
    const api = setup();
    const row = screen.getByRole('listitem', { name: 'Big ones' });
    expect(within(row).getByText(/mia/)).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: 'Copy to my views' }));
    expect(api.create).toHaveBeenCalledWith('Big ones', theirs.query, false);
  });

  it('saves the current filters as a new view, shared when asked', async () => {
    const api = setup();
    const save = screen.getByRole('button', { name: 'Save view' });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'View name' }), '  Survival  ');
    await userEvent.click(screen.getByRole('switch', { name: 'Share with admins' }));
    await userEvent.click(save);
    expect(api.onSaveCurrent).toHaveBeenCalledWith('Survival', true);
    expect(screen.getByRole('textbox', { name: 'View name' })).toHaveValue('');
  });
});
