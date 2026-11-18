import { describe, expect, it } from 'vitest';
import { changeText, recentChanges } from './contentChanges';

const alex = { username: 'Alex' };
const steve = { username: 'Steve' };

describe('recentChanges', () => {
  it('names who installed (from the job) and who turned things off (from the rename)', () => {
    const out = recentChanges(
      [
        { name: 'LuckPerms', version: '5.4', installed_at: '2026-11-18T10:02:00Z' },
        { name: 'Old', version: null, installed_at: '2026-11-01T10:00:00Z' },
      ],
      [
        {
          event: 'h0rizon:market.job.create',
          data: { kind: 'install' },
          created: '2026-11-18T10:01:00Z',
          user: alex,
        },
        {
          event: 'server:file.rename',
          data: {
            directory: '/',
            files: [{ from: 'plugins/Dynmap-3.7.jar', to: 'plugins/.disabled/Dynmap-3.7.jar' }],
          },
          created: '2026-11-18T11:00:00Z',
          user: steve,
        },
        {
          event: 'server:file.rename',
          data: { files: [{ from: 'a.txt', to: 'b.txt' }] },
          created: '2026-11-18T12:00:00Z',
        },
      ],
    );
    expect(out.map(changeText)).toEqual([
      'Steve turned off Dynmap',
      'Alex installed LuckPerms 5.4',
      'Installed Old',
    ]);
  });
  it('calls a job of kind update an update, and turning on is turned on', () => {
    const out = recentChanges(
      [{ name: 'EssentialsX', version: '2.21', installed_at: '2026-11-18T10:05:00Z' }],
      [
        {
          event: 'h0rizon:market.job.create',
          data: { kind: 'update' },
          created: '2026-11-18T10:00:00Z',
          user: alex,
        },
        {
          event: 'server:file.rename',
          data: { files: [{ from: 'mods/.disabled/sodium.jar', to: 'mods/sodium.jar' }] },
          created: '2026-11-18T09:00:00Z',
          is_schedule: true,
        },
      ],
    );
    expect(out.map(changeText)).toEqual(['Alex updated EssentialsX 2.21', 'A schedule turned on sodium']);
  });
  it('ignores a job long before the install', () => {
    const out = recentChanges(
      [{ name: 'X', version: null, installed_at: '2026-11-18T12:00:00Z' }],
      [{ event: 'h0rizon:market.job.create', data: {}, created: '2026-11-18T10:00:00Z', user: alex }],
    );
    expect(out[0]?.who).toBeNull();
  });
});
