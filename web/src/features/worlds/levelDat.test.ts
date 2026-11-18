import { gunzipSync, gzipSync } from 'node:zlib';
import { parseNbt, type Tag, writeNbt } from '@h0/core/minecraft/nbt';
import { worldInfo } from '@h0/core/minecraft/world';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { writeRulesOffline } from './levelDat';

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
