import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IncompleteUploads, type PartialUpload } from './IncompleteUploads';

afterEach(() => vi.unstubAllGlobals());

const partial = (o: Partial<PartialUpload> = {}): PartialUpload => ({
  name: '.upload-1',
  target_name: 'world.zip',
  directory: '/',
  uploaded: 50 * 1024 * 1024,
  total: 200 * 1024 * 1024,
  resumable: true,
  active: false,
  ...o,
});

describe('incomplete uploads', () => {
  it('lists stalled partial uploads and discards one with the signed DELETE', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request | string, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.url;
        const method = typeof input === 'string' ? init?.method : input.method;
        urls.push(`${method ?? 'GET'} ${url}`);
        if (url.includes('/files/upload'))
          return new Response(JSON.stringify({ url: 'https://node.example/upload/file?token=t' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        return new Response(null, { status: 204 });
      }),
    );
    const changed = vi.fn();
    render(
      <IncompleteUploads
        serverId="s1"
        directory="/maps"
        uploads={[partial(), partial({ name: 'x', target_name: 'live.bin', active: true })]}
        canUpload
        onResume={() => {}}
        onChanged={changed}
      />,
    );
    expect(screen.getByRole('region', { name: 'Incomplete uploads' })).toHaveTextContent(
      '1 incomplete upload',
    );
    expect(screen.getByRole('region', { name: 'Incomplete uploads' })).toHaveTextContent('(25%)');
    expect(screen.queryByText('live.bin')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(urls.at(-1)).toBe(
      'DELETE https://node.example/upload/file?token=t&directory=%2Fmaps&file=world.zip',
    );
  });

  it('shows nothing without upload permission', () => {
    const { container } = render(
      <IncompleteUploads
        serverId="s1"
        directory="/"
        uploads={[partial()]}
        canUpload={false}
        onResume={() => {}}
        onChanged={() => {}}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
