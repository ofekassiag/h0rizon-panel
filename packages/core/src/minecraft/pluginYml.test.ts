import { describe, expect, it } from 'vitest';
import { parsePluginYml, pluginCommandHints, readZipEntry } from './pluginYml';
import { zip } from './testZip';

const YML = `name: WorldEdit
main: com.sk89q.worldedit.bukkit.WorldEditPlugin
version: 7.3.8
commands:
  //set:
    description: Sets all the blocks in the region
  worldedit:
    description: "WorldEdit commands"
    usage: /<command> [help]
    aliases: [we, 'wedit']
  brush:
    aliases:
      - br
      - Brushes
permissions:
  worldedit.*:
    description: everything
`;

describe('plugin.yml commands', () => {
  it('reads one entry from a deflated or stored jar', async () => {
    const dec = new TextDecoder();
    for (const deflate of [true, false]) {
      const buf = zip({ 'META-INF/MANIFEST.MF': 'x', 'plugin.yml': YML }, deflate);
      const got = await readZipEntry(buf, 'plugin.yml');
      expect(got && dec.decode(got)).toBe(YML);
      expect(await readZipEntry(buf, 'paper-plugin.yml')).toBeNull();
    }
    expect(await readZipEntry(new ArrayBuffer(10), 'plugin.yml')).toBeNull();
  });

  it('parses names, descriptions, usage and both alias styles, and skips other sections', () => {
    const p = parsePluginYml(YML);
    expect(p.name).toBe('WorldEdit');
    expect(p.commands.map((c) => c.name)).toEqual(['worldedit', 'brush']);
    expect(p.commands[0]).toMatchObject({
      description: 'WorldEdit commands',
      usage: '/worldedit [help]',
      aliases: ['we', 'wedit'],
    });
    expect(p.commands[1]?.aliases).toEqual(['br', 'brushes']);
  });

  it('makes quick-type hints for every name and alias', () => {
    const h = pluginCommandHints([parsePluginYml(YML)]);
    expect(h.we).toEqual({ hint: 'WorldEdit commands', from: 'WorldEdit' });
    expect(h.br?.hint).toBe('WorldEdit command');
  });
});
