import { describe, expect, it } from 'vitest';
import {
  bootLog,
  contentRows,
  dependants,
  dependencies,
  type InstalledItem,
  loadStateFor,
  nameFromFile,
  toggledPath,
} from './content';

const item = (o: Partial<InstalledItem>): InstalledItem => ({
  category: 'plugin',
  provider: 'modrinth',
  project_id: 'p',
  version_id: 'v',
  version_number: '1.0',
  path: 'plugins/X.jar',
  size: 100,
  origin: 'marketplace',
  installed_at: '2026-11-16T10:00:00Z',
  ...o,
});

describe('content', () => {
  it('reads names and versions from jar files', () => {
    expect(nameFromFile('LuckPerms-Bukkit-5.4.141.jar')).toEqual({
      name: 'LuckPerms-Bukkit',
      version: '5.4.141',
    });
    expect(nameFromFile('EssentialsX-2.21.0-dev+93.jar')).toEqual({
      name: 'EssentialsX',
      version: '2.21.0-dev+93',
    });
    expect(nameFromFile('Vault.jar')).toEqual({ name: 'Vault', version: null });
  });

  it('merges manifest items, unknown files and disabled jars', () => {
    const rows = contentRows(
      {
        items: [
          item({
            project_id: 'lp',
            title: 'LuckPerms',
            version_number: '5.4.141',
            path: 'plugins/LuckPerms.jar',
            update: true,
            latest_version_number: '5.4.145',
          }),
          item({ project_id: 'we', title: 'WorldEdit', path: 'plugins/WorldEdit.jar', provider: 'hangar' }),
          item({ category: 'world', path: 'world' }),
        ],
        unknown: [{ path: 'plugins/Shops-2.1.0.jar', size: 5 }],
      },
      [
        { path: 'plugins/.disabled/WorldEdit.jar', size: 9 },
        { path: 'plugins/.disabled/Old-1.0.jar', size: 3 },
      ],
    );
    expect(rows.map((r) => [r.name, r.enabled, r.source, r.update])).toEqual([
      ['LuckPerms', true, 'Modrinth', '5.4.145'],
      ['Old', false, 'Uploaded', null],
      ['Shops', true, 'Uploaded', null],
      ['WorldEdit', false, 'Hangar', null],
    ]);
    const we = rows.find((r) => r.name === 'WorldEdit');
    expect(we?.path).toBe('plugins/.disabled/WorldEdit.jar');
    expect(we && toggledPath(we)).toBe('plugins/WorldEdit.jar');
    const lp = rows.find((r) => r.name === 'LuckPerms');
    expect(lp && toggledPath(lp)).toBe('plugins/.disabled/LuckPerms.jar');
  });

  it('reads plugin status from the boot log', () => {
    const log = bootLog([
      '[12:02:58 INFO]: [LuckPerms] Enabling LuckPerms v5.4.141',
      '[12:03:01 ERROR]: Error occurred while enabling Shops v2.1.0 (Is it up to date?)',
      '[12:03:05 ERROR]: [Shops] java.lang.NullPointerException',
      "[12:03:06 ERROR]: Could not load 'plugins/Broken-1.0.jar' in folder 'plugins'",
    ]);
    const row = (name: string, file: string) =>
      contentRows({ items: [], unknown: [{ path: `plugins/${file}`, size: 1 }] }, [])[0] ?? { name, file };
    expect(loadStateFor(row('LuckPerms', 'LuckPerms-Bukkit-5.4.141.jar') as never, log)?.loaded).toBe(true);
    const shops = loadStateFor(row('Shops', 'Shops-2.1.0.jar') as never, log);
    expect(shops).toMatchObject({ loaded: false, errors: 2, since: '12:03' });
    expect(loadStateFor(row('Broken', 'Broken-1.0.jar') as never, log)?.errors).toBe(1);
    expect(loadStateFor(row('Vault', 'Vault.jar') as never, log)).toBeNull();
  });

  it('builds dependency edges and dependants', () => {
    const rows = contentRows(
      {
        items: [
          item({
            project_id: 'vault',
            title: 'Vault',
            path: 'plugins/Vault.jar',
            required_by: ['ess', 'shops'],
          }),
          item({ project_id: 'ess', title: 'EssentialsX', path: 'plugins/Ess.jar' }),
          item({ project_id: 'shops', title: 'Shops', path: 'plugins/Shops.jar' }),
        ],
        unknown: [],
      },
      [],
    );
    expect(dependencies(rows)).toEqual([{ name: 'Vault', by: ['EssentialsX', 'Shops'] }]);
    const vault = rows.find((r) => r.name === 'Vault');
    expect(vault && dependants(vault, rows).map((r) => r.name)).toEqual(['EssentialsX', 'Shops']);
  });
});
