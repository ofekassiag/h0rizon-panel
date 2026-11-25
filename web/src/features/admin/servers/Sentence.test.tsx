import type { AdminServer } from '@h0/core/api/types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Row } from '../serverFleet';
import type { SavedView } from './data';
import { EMPTY_QUERY, type ViewQuery } from './fleetView';
import { SegmentBar } from './SegmentBar';
import { Sentence } from './Sentence';
import { ViewsMenu } from './ViewsMenu';

let n = 0;
const row = (key = 'running', node = 'node1'): Row => {
  n += 1;
  const s = {
    uuid: `u${n}`,
    name: `srv-${n}`,
    node: { uuid: `id-${node}`, name: node, location: { name: 'X' } },
    egg: { name: 'Paper' },
    owner: { username: 'a' },
  } as unknown as AdminServer;
  const live = key === 'running';
  return { s, st: { key, label: key, dot: '' }, limit: 0, pct: 0, live };
};
const fleet = () => [row(), row(), row('offline', 'node2'), row('install_failed', 'node2')];
const view = (i: number): SavedView => ({
  id: `v${i}`,
  name: `View ${i}`,
  query: EMPTY_QUERY,
  shared: false,
  mine: true,
  owner_username: 'me',
});

function setup(props: Partial<Parameters<typeof Sentence>[0]> = {}) {
  const onQuery = vi.fn<(q: ViewQuery) => void>();
  const r = render(<Sentence rows={fleet()} query={EMPTY_QUERY} onQuery={onQuery} {...props} />);
  return { ...r, onQuery };
}

describe('Sentence', () => {
  it('reads the fleet as a sentence', () => {
    setup();
    const p = screen.getByTestId('fleet-sentence');
    expect(p.textContent?.replace(/\s+/g, ' ')).toContain(
      '4 servers on 2 nodes. 2 are running, 1 is stopped and 1 needs you.',
    );
  });

  it('filters with a phrase and clears it on a second click', async () => {
    const { onQuery, rerender } = setup();
    await userEvent.click(screen.getByRole('button', { name: /2 are running/ }));
    expect(onQuery).toHaveBeenLastCalledWith({ ...EMPTY_QUERY, bucket: 'running' });
    rerender(<Sentence rows={fleet()} query={{ ...EMPTY_QUERY, bucket: 'running' }} onQuery={onQuery} />);
    const b = screen.getByRole('button', { name: /2 are running/ });
    expect(b).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(b);
    expect(onQuery).toHaveBeenLastCalledWith(EMPTY_QUERY);
  });

  it('says nothing needs you without making it a button', () => {
    setup({ rows: [row(), row('offline')] });
    expect(screen.getByText(/nothing needs you/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /needs you/ })).toBeNull();
  });
});

describe('ViewsMenu', () => {
  it('applies a saved view and keeps Save or manage under it', async () => {
    const onApply = vi.fn();
    const onManage = vi.fn();
    const others = { ...view(9), mine: false, owner_username: 'mia' };
    render(<ViewsMenu views={[view(1), view(2), others]} onApply={onApply} onManage={onManage} />);
    await userEvent.click(screen.getByRole('button', { name: 'Views' }));
    expect(await screen.findByText('Shared by admins')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'View 2' }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ id: 'v2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Views' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Save or manage views…' }));
    expect(onManage).toHaveBeenCalled();
  });

  it('offers to save the first view when there are none yet', async () => {
    const onManage = vi.fn();
    render(<ViewsMenu views={[]} onApply={vi.fn()} onManage={onManage} />);
    await userEvent.click(screen.getByRole('button', { name: 'Views' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Save the current filters…' }));
    expect(onManage).toHaveBeenCalled();
  });
});

describe('SegmentBar', () => {
  it('draws one segment per server and opens one on click', async () => {
    const onOpen = vi.fn();
    render(<SegmentBar rows={fleet()} selected={null} onOpen={onOpen} />);
    const segs = screen.getAllByRole('button', { name: /^srv-/ });
    expect(segs).toHaveLength(4);
    expect(segs[0]).toHaveAccessibleName(/needs you/i);
    await userEvent.click(segs[1] as HTMLElement);
    expect(onOpen).toHaveBeenCalled();
  });
});
