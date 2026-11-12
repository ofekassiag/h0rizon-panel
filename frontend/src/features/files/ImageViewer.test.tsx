import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ImageViewer from './ImageViewer';
import { imageDims, imageType } from './imageType';

afterEach(() => vi.unstubAllGlobals());

describe('image preview', () => {
  it('only accepts raster image extensions', () => {
    expect(imageType('server-icon.png')).toBe('image/png');
    expect(imageType('photo.JPG')).toBe('image/jpeg');
    expect(imageType('logo.svg')).toBeNull();
    expect(imageType('png')).toBeNull();
    expect(imageType('notes.txt')).toBeNull();
  });

  it('shows the file through a data: URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([137, 80, 78, 71]), { status: 200 })),
    );
    const router = createMemoryRouter(
      [{ path: '*', element: <ImageViewer serverId="s1" path="/icons/a.png" /> }],
      { initialEntries: ['/x'] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const img = await screen.findByRole('img', { name: 'a.png' });
    expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(screen.getByRole('button', { name: /Download/ })).toBeInTheDocument();
  });

  it('reads dimensions from image headers', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(png.buffer).setUint32(16, 30000);
    new DataView(png.buffer).setUint32(20, 20000);
    expect(imageDims(png)).toEqual([30000, 20000]);
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 64, 0, 32, 0]);
    expect(imageDims(gif)).toEqual([64, 32]);
    // JPEG: SOI, APP0 (length 4), SOF0 with height 100, width 200
    const jpg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 100, 0, 200, 3, 0, 0,
    ]);
    expect(imageDims(jpg)).toEqual([200, 100]);
    expect(imageDims(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('refuses decompression bombs before decoding', async () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(png.buffer).setUint32(16, 60000);
    new DataView(png.buffer).setUint32(20, 60000);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(png, { status: 200 })),
    );
    const router = createMemoryRouter(
      [{ path: '*', element: <ImageViewer serverId="s1" path="/bomb.png" /> }],
      { initialEntries: ['/x'] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/too large to preview safely/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
