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
  from: 258,
  steps: [259, 260, 262],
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
    // a popover next to the badge, not a dialog over the page
    const pop = await screen.findByRole('dialog', { name: 'Update dsf to build 262' });
    expect(pop).toHaveTextContent('Running now');
    expect(pop).toHaveTextContent('258');
    expect(pop).toHaveTextContent('Stops, then starts again');
    expect(within(pop).getByRole('img', { name: '3 newer builds, from 258 to 262' })).toBeInTheDocument();
    await userEvent.click(within(pop).getByRole('button', { name: 'Update' }));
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
    expect(await screen.findByText('dsf is on build 262')).toBeInTheDocument();
  });

  it('closes with Not now and installs nothing', async () => {
    const s = server('dsf', { image: 'ghcr.io/x/java:21' });
    renderInRouter(() => (
      <UpdateButton s={s} next={next} running={false} label="Paper 26.3">
        Update
      </UpdateButton>
    ));
    await userEvent.click(await screen.findByRole('button', { name: 'Update' }));
    const pop = await screen.findByRole('dialog', { name: 'Update dsf to build 262' });
    expect(pop).toHaveTextContent('Stays stopped');
    await userEvent.click(within(pop).getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(install).not.toHaveBeenCalled();
  });
});
