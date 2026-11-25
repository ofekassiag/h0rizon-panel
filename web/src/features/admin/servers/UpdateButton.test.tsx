import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { server as msw } from '@/test/msw';
import { renderInRouter, server } from './testkit';
import { UpdateButton } from './UpdateButton';

const install = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/features/instances/api', async (orig) => ({
  ...(await orig<typeof import('@/features/instances/api')>()),
  installFromMcjars: install,
}));

const next = {
  slug: 'paper-26',
  type: 'PAPER',
  software: 'paper',
  version: '26.3',
  build: 9001,
  number: 262,
};

describe('UpdateButton', () => {
  beforeEach(() => install.mockClear());

  it('asks first, then installs the newer build into the active instance and starts it again', async () => {
    const s = server('dsf', { image: 'ghcr.io/x/java:21' });
    msw.use(
      http.get('*/api/client/servers/dsf-s', () =>
        HttpResponse.json({
          server: {
            image: 'ghcr.io/x/java:21',
            egg: { docker_images: { 'Java 21': 'ghcr.io/x/java:21', 'Java 25': 'ghcr.io/x/java:25' } },
          },
        }),
      ),
    );
    renderInRouter(() => (
      <UpdateButton s={s} next={next} running label="Paper 26.3">
        Update
      </UpdateButton>
    ));
    await userEvent.click(await screen.findByRole('button', { name: 'Update' }));
    expect(install).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', { name: 'Update dsf to build 262?' });
    expect(dialog).toHaveTextContent('stops while the new build installs, then starts again');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(install).toHaveBeenCalledTimes(1));
    expect(install).toHaveBeenCalledWith(
      'dsf-s',
      expect.objectContaining({
        slug: 'paper-26',
        type: 'PAPER',
        version: '26.3',
        build: 9001,
        active: true,
        start: true,
        // a build that needs another Java may switch to one of the egg's images, as Settings › Software does
        canImage: true,
        images: ['ghcr.io/x/java:21', 'ghcr.io/x/java:25'],
        currentImage: 'ghcr.io/x/java:21',
      }),
    );
  });
});
