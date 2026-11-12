import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiServer } from '@/lib/api/types';
import { at, useGameRoot } from './gameRoot';

const srv = (startup: string) => ({ uuid: 'srv', startup, is_suspended: false }) as unknown as ApiServer;

function mockActive(body: string | null) {
  const fetch = vi.fn(async (input: Request) => {
    const u = new URL(input.url);
    if (u.pathname.endsWith('/files/contents') && u.searchParams.get('file') === '/.h0/active')
      return body === null
        ? new Response(JSON.stringify({ errors: ['not found'] }), { status: 404 })
        : new Response(body);
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

afterEach(() => vi.unstubAllGlobals());

describe('game root', () => {
  it('joins paths', () => {
    expect(at('/', 'eula.txt')).toBe('/eula.txt');
    expect(at('/', '/plugins')).toBe('/plugins');
    expect(at('/instances/a', '/plugins')).toBe('/instances/a/plugins');
    expect(at('/instances/a/', 'server.properties')).toBe('/instances/a/server.properties');
  });

  it('is the server root without reading anything on normal servers', () => {
    const fetch = mockActive('x');
    const { result } = renderHook(() => useGameRoot(srv('java -jar server.jar')), { wrapper });
    expect(result.current).toMatchObject({ root: '/', multi: false, pending: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is the active instance's folder on multi-instance servers", async () => {
    mockActive('survival\n');
    const { result } = renderHook(() => useGameRoot(srv('sh .h0/boot.sh')), { wrapper });
    expect(result.current.pending).toBe(true);
    await waitFor(() => expect(result.current.root).toBe('/instances/survival'));
    expect(result.current.instance).toBe('survival');
  });

  it('is null when no instance is active, or the marker is invalid', async () => {
    mockActive(null);
    const a = renderHook(() => useGameRoot(srv('sh .h0/boot.sh')), { wrapper });
    await waitFor(() => expect(a.result.current.pending).toBe(false));
    expect(a.result.current.root).toBeNull();
    mockActive('../../etc\n');
    const b = renderHook(() => useGameRoot(srv('sh .h0/boot.sh')), { wrapper });
    await waitFor(() => expect(b.result.current.pending).toBe(false));
    expect(b.result.current.root).toBeNull();
  });
});
