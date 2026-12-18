import type { MarketTarget } from '@h0/core/marketCompat';
import type { Plan } from '@h0/core/marketEngine';
import { storage } from '@h0/core/storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { server } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { checked, checkKey, rememberPlan } from './checked';
import { useMarketTarget } from './target';

const paper: MarketTarget = {
  server: 'paper-server',
  serverName: 'Paper',
  instance: null,
  name: 'Paper',
  root: '/',
  active: true,
  software: 'paper',
  version: '1.21.4',
};
const fabric: MarketTarget = {
  ...paper,
  server: 'fabric-server',
  serverName: 'Fabric',
  name: 'Fabric',
  software: 'fabric',
  version: '1.20.1',
};

function TargetReadout({ label }: { label: string }) {
  const t = useMarketTarget();
  return (
    <div>
      <output aria-label={label}>{t.target?.serverName ?? 'none'}</output>
      <button type="button" onClick={() => t.set({ server: fabric.server, instance: null })}>
        Choose Fabric from {label}
      </button>
    </div>
  );
}

describe('Marketplace shared target and compatibility', () => {
  beforeEach(() => storage.remove('h0:market-target'));
  afterEach(() => storage.remove('h0:market-target'));

  it('synchronizes the navigation and the installation target across independent consumers', async () => {
    msw.use(
      http.get('*/api/client/servers', () =>
        HttpResponse.json({
          servers: {
            total: 2,
            per_page: 100,
            page: 1,
            data: [
              server({ uuid_short: paper.server, uuid: 'paper-uuid', name: paper.serverName }),
              server({ uuid_short: fabric.server, uuid: 'fabric-uuid', name: fabric.serverName }),
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/h0rizon/market/targets', ({ params }) =>
        HttpResponse.json({ targets: [params.id === fabric.server ? fabric : paper] }),
      ),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <TargetReadout label="Header" />
        <TargetReadout label="Dialog" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText('Header')).toHaveTextContent('Paper'));
    await userEvent.click(screen.getByRole('button', { name: 'Choose Fabric from Header' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Header')).toHaveTextContent('Fabric');
      expect(screen.getByLabelText('Dialog')).toHaveTextContent('Fabric');
    });
    expect(storage.json('h0:market-target', null)).toEqual({ server: fabric.server, instance: null });
  });

  it('does not transfer an incompatible verdict between servers, providers or explicit versions', () => {
    const key = checkKey('modrinth', 'project', 'plugin', paper);
    const incompatible = { incompatible: [{ project_id: 'project' }], blocked: null } as unknown as Plan;
    rememberPlan(key, incompatible, 'project', false);
    expect(checked(key)).toBe('no');
    expect(checked(checkKey('hangar', 'project', 'plugin', paper))).toBeNull();
    expect(checked(checkKey('modrinth', 'project', 'plugin', fabric))).toBeNull();
    rememberPlan(key, { blocked: null, incompatible: [] } as unknown as Plan, 'project', true);
    expect(checked(key)).toBe('no');
    rememberPlan(
      key,
      { blocked: { reason: 'temporarily unavailable' }, incompatible: [] } as unknown as Plan,
      'project',
      false,
    );
    expect(checked(key)).toBeNull();
  });
});
