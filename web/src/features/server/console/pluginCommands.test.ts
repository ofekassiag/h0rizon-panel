import { zip } from '@h0/core/minecraft/testZip';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { loadPluginCommands } from './pluginCommands';

describe('plugin commands for quick type', () => {
  it('reads plugin.yml out of each jar once, remembering it by size and time', async () => {
    localStorage.clear();
    let reads = 0;
    const jar = zip({
      'plugin.yml': 'name: Essentials\ncommands:\n  home:\n    description: Go home\n    aliases: [h]\n',
    });
    msw.use(
      http.get('*/api/client/servers/:id/files/list', () =>
        HttpResponse.json({
          is_filesystem_writable: true,
          entries: {
            total: 2,
            per_page: 100,
            page: 1,
            data: [
              {
                name: 'Essentials.jar',
                file: true,
                directory: false,
                size: jar.byteLength,
                modified: '2026-11-01T00:00:00Z',
              },
              { name: 'Essentials', file: false, directory: true, size: 0, modified: '2026-11-01T00:00:00Z' },
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/files/contents', () => {
        reads++;
        return new HttpResponse(jar, { headers: { 'Content-Type': 'application/octet-stream' } });
      }),
    );
    const first = await loadPluginCommands('a4ed0a21', '/plugins');
    expect(first).toEqual([
      { name: 'Essentials', commands: [{ name: 'home', description: 'Go home', aliases: ['h'] }] },
    ]);
    await loadPluginCommands('a4ed0a21', '/plugins');
    expect(reads).toBe(1);
  });
});
