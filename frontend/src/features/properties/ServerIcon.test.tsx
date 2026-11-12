import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUploads } from '@/features/files/uploads';
import { ServerIcon, squareCrop } from './ServerIcon';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('server icon', () => {
  it('centre-crops to a square', () => {
    expect(squareCrop(200, 100)).toEqual([50, 0, 100]);
    expect(squareCrop(64, 64)).toEqual([0, 0, 64]);
    expect(squareCrop(30, 91)).toEqual([0, 30, 30]);
  });

  it('resizes to a 64×64 PNG, trashes the old icon and uploads the new one', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        calls.push(`${r.method} ${p}`);
        if (p.endsWith('/files/contents')) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 128, height: 96, close() {} })),
    );
    const draw = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: draw } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['png'], { type: 'image/png' }));
    });
    const add = vi.fn();
    useUploads.setState({ add } as never);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ServerIcon serverId="s1" canWrite canDelete />
      </QueryClientProvider>,
    );
    await screen.findByAltText('Current server icon');
    await userEvent.upload(
      screen.getByLabelText('Server icon image'),
      new File(['x'], 'logo.jpg', { type: 'image/jpeg' }),
    );
    await waitFor(() => expect(add).toHaveBeenCalled());
    expect(draw).toHaveBeenCalledWith(expect.anything(), 16, 0, 96, 96, 0, 0, 64, 64);
    const [server, dir, files] = add.mock.calls[0] as [string, string, File[]];
    expect([server, dir, files[0]?.name, files[0]?.type]).toEqual([
      's1',
      '/',
      'server-icon.png',
      'image/png',
    ]);
    expect(calls).toContain('POST /api/client/servers/s1/files/delete');
  });
});
