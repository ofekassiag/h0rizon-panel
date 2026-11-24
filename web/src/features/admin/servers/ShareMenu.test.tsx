import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShareMenu } from './ShareMenu';
import { renderInRouter } from './testkit';

const T = { timeout: 4000 };

describe('ShareMenu', () => {
  it('saves the current filters as a view', async () => {
    const onSaveView = vi.fn(async () => {});
    renderInRouter(() => <ShareMenu onSaveView={onSaveView} viewsAvailable onCopyLink={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Share' }, T));
    await userEvent.type(await screen.findByLabelText('View name', {}, T), 'Big ones');
    await userEvent.click(screen.getByRole('switch', { name: 'Share with admins' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save view' }));
    expect(onSaveView).toHaveBeenCalledWith('Big ones', true);
  });

  it('offers only Copy link without saved views', async () => {
    const onCopyLink = vi.fn();
    renderInRouter(() => (
      <ShareMenu onSaveView={async () => {}} viewsAvailable={false} onCopyLink={onCopyLink} />
    ));
    await userEvent.click(await screen.findByRole('button', { name: 'Share' }, T));
    expect(screen.queryByLabelText('View name')).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Copy link' }, T));
    expect(onCopyLink).toHaveBeenCalled();
  });
});
