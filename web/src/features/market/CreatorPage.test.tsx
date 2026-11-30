// The creator page as fused.html's creatorPage() (D-046): kind pills filter the projects, reviews of their projects
// under "What server owners say", the About panel, and the admin panel that hides an H0rizon publisher.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const proj = (id: string, title: string, category: string, downloads: number) => ({
  project_id: id,
  slug: id,
  title,
  description: `${title} does things`,
  author: 'NovaDev',
  downloads,
  categories: ['paper', 'purpur'],
  versions: ['1.21.4'],
  category,
  provider: 'modrinth',
});

function base(admin = false) {
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin } })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 0, per_page: 100, page: 1, data: [] } }),
    ),
    http.get('*/api/client/h0rizon/notifications', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
  );
}

describe('Creator page', { timeout: 20_000 }, () => {
  it('filters projects by kind, shows the About facts and recent reviews', async () => {
    base();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/authors/nova', () =>
        HttpResponse.json({
          author: { id: 'nova', name: 'NovaDev', bio: 'Small tools.', joined: '2019-05-01T00:00:00Z' },
          projects: [
            proj('wm', 'Warp Master', 'plugin', 900),
            proj('ns', 'NovaShops', 'plugin', 300),
            proj('nm', 'NovaMobs', 'mod', 50),
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/projects/wm/reviews', () =>
        HttpResponse.json({
          summary: { avg: 5, count: 1, dist: [0, 0, 0, 0, 1] },
          reviews: [
            {
              id: 'r1',
              user_name: 'alex',
              rating: 5,
              body: 'Just works.',
              verified_install: true,
              created_at: new Date().toISOString(),
              mine: false,
            },
          ],
        }),
      ),
    );
    renderApp('/market/creators/modrinth/nova');
    expect(await screen.findByRole('heading', { name: 'NovaDev' }, T)).toBeInTheDocument();
    const kinds = screen.getByRole('group', { name: 'Show' });
    expect(within(kinds).getByRole('button', { name: /Everything\s*3/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(within(kinds).getByRole('button', { name: /Mods\s*1/ }));
    expect(screen.getByRole('link', { name: 'Open NovaMobs' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open Warp Master' })).not.toBeInTheDocument();
    // About: joined year, most popular, builds for
    expect(screen.getByText('2019')).toBeInTheDocument();
    const about = screen.getByText('About').closest('.mf-panel') as HTMLElement;
    expect(within(about).getByText('Warp Master')).toBeInTheDocument();
    expect(within(about).getByText('Paper')).toBeInTheDocument();
    // reviews of their projects
    expect(await screen.findByText('What server owners say', {}, T)).toBeInTheDocument();
    expect(screen.getByText('Just works.')).toBeInTheDocument();
    // no admin panel for players
    expect(screen.queryByText('Hide their projects')).not.toBeInTheDocument();
  });

  it('admins hide an H0rizon publisher with a reason', async () => {
    base(true);
    const calls: { path: string; body: unknown }[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/publishers/:id', () =>
        HttpResponse.json({
          publisher: { uuid: 'p9', name: 'xX_dev', bio: '', verified: false, joined: '2026-01-01T00:00:00Z' },
          presets: [],
        }),
      ),
      http.post('*/api/admin/h0rizon/market/publishers/:id/:action', async ({ request }) => {
        calls.push({ path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/market/creators/h0rizon/p9');
    expect(await screen.findByRole('heading', { name: 'xX_dev' }, T)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as verified' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide their projects' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Spam' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Hide' }));
    await waitFor(() => expect(calls[0]?.path).toMatch(/\/publishers\/p9\/suspend$/), T);
    expect(calls[0]?.body).toMatchObject({ reason: 'Spam' });
  });
});
