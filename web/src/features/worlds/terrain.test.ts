import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { MAX_BYTES, pickRegions, regionBytes, VIEW_MAX } from './terrain';

const r = (size: number) => ({
  x: 0,
  z: 0,
  path: '/world/region/r.0.0.mca',
  size,
  modified: '2026-11-01T00:00:00Z',
});

describe('region file bytes', () => {
  it('reads small files through files/contents', async () => {
    const seen: string[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('file') ?? '');
        return HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer);
      }),
    );
    const b = await regionBytes('a4ed0a21', r(9000));
    expect(Array.from(new Uint8Array(b ?? new ArrayBuffer(0)))).toEqual([1, 2, 3]);
    expect(seen).toEqual(['/world/region/r.0.0.mca']);
  });

  it('downloads files over the view limit from a signed Wings URL', async () => {
    const asked: unknown[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', () => HttpResponse.json({}, { status: 500 })),
      http.get('*/api/client/servers/:id/files/download', ({ request }) => {
        const q = new URL(request.url).searchParams;
        asked.push({ root: q.get('root'), files: q.getAll('files'), directory: q.get('directory') });
        return HttpResponse.json({ url: 'https://node.example.com/download/file?token=t' });
      }),
      http.get('https://node.example.com/download/file', () =>
        HttpResponse.arrayBuffer(new Uint8Array([9, 9]).buffer),
      ),
    );
    const b = await regionBytes('a4ed0a21', r(VIEW_MAX + 1));
    expect(Array.from(new Uint8Array(b ?? new ArrayBuffer(0)))).toEqual([9, 9]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ root: '/world/region', directory: 'false' });
  });

  it('now draws files between 24 MiB and the new cap', () => {
    expect(pickRegions([r(30 * 1024 * 1024)], null, 9)).toHaveLength(1);
    expect(pickRegions([r(MAX_BYTES + 1)], null, 9)).toHaveLength(0);
  });
});
