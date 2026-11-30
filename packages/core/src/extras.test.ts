import { describe, expect, it } from 'vitest';
import {
  bandOf,
  buildNumber,
  CHUNKY,
  chunksFor,
  chunkyStart,
  chunkyState,
  dayGroup,
  hasChunky,
  mutedKinds,
  NOTIFY_GROUPS,
  newerBuild,
  notificationActions,
  notificationLook,
  pregenArea,
  sparkPoints,
  timeLabel,
} from './extras';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();

describe('notification times', () => {
  const now = at(2026, 11, 18, 15, 30);
  it('groups by local day', () => {
    expect(dayGroup(new Date(at(2026, 11, 18, 0, 1)).toISOString(), now)).toBe('Today');
    expect(dayGroup(new Date(at(2026, 11, 17, 23, 59)).toISOString(), now)).toBe('Yesterday');
    expect(dayGroup(new Date(at(2026, 11, 10)).toISOString(), now)).toBe('Earlier');
  });
  it('labels like the design (12:04, Yesterday, Wed, 12 Nov)', () => {
    expect(timeLabel(new Date(at(2026, 11, 18, 12, 4)).toISOString(), now)).toBe('12:04');
    expect(timeLabel(new Date(at(2026, 11, 17, 9)).toISOString(), now)).toBe('Yesterday');
    expect(timeLabel(new Date(at(2026, 11, 13, 9)).toISOString(), now)).toBe('Fri');
    expect(timeLabel(new Date(at(2026, 11, 1, 9)).toISOString(), now)).toBe('1 Nov');
    expect(timeLabel('nope', now)).toBe('');
  });
  it('colours tiles only for meaning', () => {
    expect(notificationLook('crash')).toEqual({ tone: 'bad', icon: 'x' });
    expect(notificationLook('backup')).toEqual({ tone: 'ok', icon: 'check' });
    expect(notificationLook('health_poor')).toEqual({ tone: 'bad', icon: 'gauge' });
    expect(notificationLook('update').tone).toBe('info');
    expect(notificationLook('automation').tone).toBe('');
    expect(notificationLook('something-new')).toEqual({ tone: '', icon: 'bell' });
    // extension v1.2 kinds (brief F)
    expect(notificationLook('setup_ready')).toEqual({ tone: 'ok', icon: 'box' });
    expect(notificationLook('setup_failed')).toEqual({ tone: 'bad', icon: 'x' });
    expect(notificationLook('schedule_ran')).toEqual({ tone: '', icon: 'calendar' });
    expect(notificationLook('maintenance')).toEqual({ tone: 'info', icon: 'gear' });
  });
  it('mutes kinds from the account settings and offers crash actions', () => {
    expect([...mutedKinds({ 'h0.notifications.muted': ['update', 3] })]).toEqual(['update']);
    expect(mutedKinds({ 'h0.notifications.muted': 'x' }).size).toBe(0);
    const crash = {
      kind: 'crash',
      body: 'It ran out of memory.',
      server_uuid: 'a4ed0a21-1111-2222-3333-444455556666',
    };
    expect(notificationActions(crash, { admin: true })).toEqual([
      { label: 'View log', to: '/servers/a4ed0a21', primary: true },
      { label: 'Raise memory', to: '/manage/servers/a4ed0a21' },
    ]);
    expect(notificationActions(crash, { admin: false }).map((a) => a.label)).toEqual(['View log']);
    expect(notificationActions({ ...crash, kind: 'backup' }, { admin: true })).toEqual([]);
    expect(NOTIFY_GROUPS.flatMap((g) => g.kinds)).toContain('maintenance');
    expect(NOTIFY_GROUPS.flatMap((g) => g.kinds)).toContain('watch');
  });
});

describe('Chunky', () => {
  it('detects the plugin, not its add-ons', () => {
    expect(hasChunky(['Chunky-Bukkit-1.4.28.jar'])).toBe(true);
    expect(hasChunky(['chunky-fabric-1.4.27.jar', 'other.jar'])).toBe(true);
    expect(hasChunky(['ChunkyBorder-1.2.jar'])).toBe(false);
    expect(hasChunky(['EssentialsX.jar'])).toBe(false);
  });
  it('reads progress, pause, finish and cancel', () => {
    const running =
      '[12:00:01 INFO]: [Chunky] Task running for minecraft:overworld. Processed: 6432 chunks (2.51%), ETA: 0:24:11, Rate: 169.3 cps, Current: -27, 39';
    expect(chunkyState(['x', running])).toEqual({
      status: 'running',
      world: 'minecraft:overworld',
      percent: 2.51,
      chunks: 6432,
      eta: 24 * 60 + 11,
      rate: 169.3,
    });
    expect(chunkyState([running, '[12:01:00 INFO]: [Chunky] Task paused for world.'])?.status).toBe('paused');
    const done = chunkyState([
      '[12:30:00 INFO]: [Chunky] Task finished for world_nether. Processed: 256036 chunks (100.00%), Total time: 0:25:12',
    ]);
    expect(done).toMatchObject({ status: 'done', world: 'world_nether', percent: 100, chunks: 256036 });
    expect(chunkyState(['[Chunky] Task cancelled for world.'])?.status).toBe('cancelled');
    expect(chunkyState(['[12:00:00 INFO]: Done (3.2s)!'])).toBeNull();
  });
  it('builds safe commands', () => {
    expect(chunkyStart('world', { x: 0.4, z: -12.6 }, 2000)).toEqual([
      'chunky world world',
      'chunky center 0 -13',
      'chunky radius 2000',
      'chunky start',
    ]);
    expect(() => chunkyStart('world; op me', { x: 0, z: 0 }, 1000)).toThrow();
    expect(() => chunkyStart('world', { x: 0, z: 0 }, 2)).toThrow();
    expect(CHUNKY.cancel).toEqual(['chunky cancel', 'chunky confirm']);
    expect(chunksFor(1000)).toBe(126 * 126);
    expect(pregenArea({ chunks: 6400, status: 'running' }, { x: 100, z: -50 })).toEqual({
      x: 100,
      z: -50,
      size: 1280,
    });
    expect(pregenArea({ chunks: null, status: 'running' }, { x: 0, z: 0 })).toBeNull();
    expect(pregenArea({ chunks: 10, status: 'cancelled' }, { x: 0, z: 0 })).toBeNull();
  });
});

describe('health helpers', () => {
  it('downsamples the history', () => {
    expect(sparkPoints([{ score: 1 }, { score: 2 }])).toEqual([1, 2]);
    const long = Array.from({ length: 168 }, (_, i) => ({ score: i }));
    const s = sparkPoints(long, 28);
    expect(s).toHaveLength(28);
    expect(s[0]).toBe(2.5);
  });
  it('uses the design bands', () => {
    expect(bandOf(39).label).toBe('Poor');
    expect(bandOf(68)).toEqual({ label: 'Fair', tone: 'wn', dot: 'starting' });
    expect(bandOf(70).label).toBe('Good');
    expect(bandOf(95).label).toBe('Excellent');
  });
});

describe('software builds', () => {
  const b = (number: number | null, experimental = false) => ({ number, experimental });
  it('reads build numbers', () => {
    expect(buildNumber('#232')).toBe(232);
    expect(buildNumber('build 7')).toBe(7);
    expect(buildNumber('release')).toBeNull();
    expect(buildNumber(null)).toBeNull();
  });
  it('finds a newer stable build', () => {
    expect(newerBuild([b(231), b(233), b(234, true)], '#232')).toEqual(b(233));
    expect(newerBuild([b(232)], '232')).toBeNull();
    expect(newerBuild([b(240)], 'loader 0.16')).toBeNull();
    expect(newerBuild([], '#1')).toBeNull();
  });
});
