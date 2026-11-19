import { gunzipSync, gzipSync } from 'node:zlib';
import { parseNbt, type Tag, writeNbt } from '@h0/core/minecraft/nbt';
import { worldInfo } from '@h0/core/minecraft/world';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { markImported, writeRulesOffline } from './levelDat';

const level = () =>
  new Uint8Array(
    gzipSync(
      writeNbt({
        name: '',
        root: new Map<string, Tag>([
          [
            'Data',
            {
              t: 10,
              v: new Map<string, Tag>([
                ['LevelName', { t: 8, v: 'world' }],
                ['GameRules', { t: 10, v: new Map<string, Tag>([['keepInventory', { t: 8, v: 'false' }]]) }],
              ]),
            },
          ],
        ]),
      }),
    ),
  );

describe('writeRulesOffline', () => {
  it('keeps level.dat_old, then writes level.dat gzipped with the new rule', async () => {
    const original = level();
    const writes: { file: string; body: Uint8Array }[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', () =>
        HttpResponse.arrayBuffer(original.slice().buffer, {
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      ),
      http.post('*/api/client/servers/:id/files/write', async ({ request }) => {
        writes.push({
          file: new URL(request.url).searchParams.get('file') ?? '',
          body: new Uint8Array(await request.arrayBuffer()),
        });
        return HttpResponse.json({});
      }),
    );
    await writeRulesOffline('a4ed0a21', '/world/level.dat', { keepInventory: 'true' });
    expect(writes.map((w) => w.file)).toEqual(['/world/level.dat_old', '/world/level.dat']);
    expect(writes[0]?.body).toEqual(original);
    const info = worldInfo(parseNbt(new Uint8Array(gunzipSync(writes[1]?.body ?? new Uint8Array()))));
    expect(info.gameRules.keepInventory).toBe('true');
    expect(info.name).toBe('world');
  });

  it('writes nothing when a value is refused', async () => {
    const original = level();
    let wrote = false;
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', () =>
        HttpResponse.arrayBuffer(original.slice().buffer),
      ),
      http.post('*/api/client/servers/:id/files/write', () => {
        wrote = true;
        return HttpResponse.json({});
      }),
    );
    await expect(
      writeRulesOffline('a4ed0a21', '/world/level.dat', { keepInventory: 'op me' }),
    ).rejects.toThrow();
    expect(wrote).toBe(false);
  });
});

describe('markImported', () => {
  it('writes .h0/world.json into the new world folder once it shows up', async () => {
    const dirEntry = (name: string, directory = true) => ({
      name,
      directory,
      file: !directory,
      size: 0,
      mode: '',
      mode_bits: '755',
      size_physical: 0,
      editable: false,
      inner_editable: false,
      symlink: false,
      virtual: false,
      mime: 'inode/directory',
      created: '2026-11-01T00:00:00Z',
      modified: '2026-11-01T00:00:00Z',
    });
    let polls = 0;
    const calls: string[] = [];
    const listing = (data: unknown[]) =>
      HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        uploads: [],
        entries: { total: data.length, per_page: 500, page: 1, data },
      });
    msw.use(
      http.get('*/api/client/servers/:id/files/list', ({ request }) => {
        const d = new URL(request.url).searchParams.get('directory');
        if (d === '/') {
          polls++;
          return listing(
            polls < 2
              ? [dirEntry('world'), dirEntry('plugins')]
              : [dirEntry('world'), dirEntry('plugins'), dirEntry('event_2025'), dirEntry('junk')],
          );
        }
        if (d === '/event_2025') return listing([dirEntry('region'), dirEntry('level.dat', false)]);
        return listing([dirEntry('notes.txt', false)]);
      }),
      http.post('*/api/client/servers/:id/files/create-directory', async ({ request }) => {
        calls.push(`mkdir ${JSON.stringify(await request.json())}`);
        return HttpResponse.json({});
      }),
      http.post('*/api/client/servers/:id/files/write', async ({ request }) => {
        const body = JSON.parse(await request.text());
        calls.push(`write ${new URL(request.url).searchParams.get('file')} ${body.source}`);
        return HttpResponse.json({});
      }),
    );
    const marked = await markImported(
      'a4ed0a21',
      '/',
      new Set(['world', 'plugins', 'event_2025.zip']),
      'event_2025.zip',
      {
        every: 0,
        tries: 5,
      },
    );
    expect(marked).toEqual(['event_2025']);
    expect(calls).toEqual([
      'mkdir {"root":"/event_2025","name":".h0"}',
      'write /event_2025/.h0/world.json event_2025.zip',
    ]);
  });
});
