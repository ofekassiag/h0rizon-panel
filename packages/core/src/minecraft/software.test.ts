import { describe, expect, it } from 'vitest';
import { detectSoftware, fromConsole, fromJar, fromPing } from './software';

describe('fromJar', () => {
  it.each([
    ['paper-1.21.4-232.jar', 'paper', '1.21.4', '232'],
    ['fabric-server-mc.1.21.4-loader.0.16.9-launcher.1.0.1.jar', 'fabric', '1.21.4', 'Loader 0.16.9'],
    ['fabric-server1.jar', 'fabric', null, null],
    ['purpur-1.21.1-2329.jar', 'purpur', '1.21.1', '2329'],
    ['forge-1.20.1-47.2.0.jar', 'forge', '1.20.1', null],
    ['neoforge-21.1.77-installer.jar', 'neoforge', null, null],
    ['velocity-3.4.0.jar', 'velocity', null, null],
  ])('%s', (jar, id, mc, build) => expect(fromJar(jar)).toMatchObject({ id, mc, build }));
  it('knows nothing from server.jar alone', () => expect(fromJar('server.jar')?.id).toBe('vanilla'));
  it('returns null for an unknown name', () => expect(fromJar('custom.jar')).toBeNull());
});

describe('fromConsole', () => {
  it('reads Paper version and build', () => {
    expect(
      fromConsole([
        '[12:00:00 INFO]: Starting minecraft server version 1.21.4',
        '[12:00:00 INFO]: This server is running Paper version 1.21.4-232-ver/1.21.4@abc (2025-01-01) (Implementing API version 1.21.4-R0.1-SNAPSHOT)',
      ]),
    ).toMatchObject({ id: 'paper', mc: '1.21.4', build: '232' });
  });
  it('reads Purpur over its Paper base', () => {
    expect(fromConsole(['This server is running Purpur version 1.21.1-2329-ver/1.21.1@x'])?.id).toBe(
      'purpur',
    );
  });
  it('reads the Fabric loader', () => {
    expect(fromConsole(['[main/INFO]: Loading Minecraft 1.21.4 with Fabric Loader 0.16.9'])).toMatchObject({
      id: 'fabric',
      mc: '1.21.4',
      build: 'Loader 0.16.9',
    });
  });
  it('falls back to Vanilla when only the version is printed', () => {
    expect(fromConsole(['[Server thread/INFO]: Starting minecraft server version 1.21.4'])).toMatchObject({
      id: 'vanilla',
      mc: '1.21.4',
    });
  });
  it('reads Velocity', () =>
    expect(fromConsole(['[12:00:00 INFO]: Booting up Velocity 3.4.0-SNAPSHOT (git-abc)'])?.id).toBe(
      'velocity',
    ));
});

describe('fromPing', () => {
  it('splits "Paper 1.21.4"', () =>
    expect(fromPing('Paper 1.21.4')).toMatchObject({ id: 'paper', mc: '1.21.4' }));
  it('keeps a bare version', () => expect(fromPing('1.21.4')).toMatchObject({ id: null, mc: '1.21.4' }));
});

describe('detectSoftware', () => {
  it('trusts the jar over a wrong egg name (Paper egg running Fabric)', () => {
    expect(detectSoftware({ jar: 'fabric-server1.jar', eggName: 'Paper' })).toMatchObject({
      id: 'fabric',
      name: 'Fabric',
      from: 'jar',
    });
  });
  it('prefers the console, filling the version from the ping', () => {
    expect(
      detectSoftware({
        consoleLines: ['Loading Minecraft 1.21.4 with Fabric Loader 0.16.9'],
        pingVersion: '1.21.4',
        jar: 'server.jar',
        eggName: 'Paper',
      }),
    ).toMatchObject({ id: 'fabric', mc: '1.21.4', build: 'Loader 0.16.9', from: 'console' });
  });
  it('uses the instance metadata first', () => {
    expect(
      detectSoftware({
        instance: { software: 'purpur', version: '1.21.1', build: '2329' },
        jar: 'paper.jar',
      }),
    ).toMatchObject({ id: 'purpur', name: 'Purpur', mc: '1.21.1', from: 'instance' });
  });
  it('falls back to the egg name', () => {
    expect(detectSoftware({ eggName: 'Forge Enhanced' })).toMatchObject({ id: 'forge', from: 'egg' });
    expect(detectSoftware({ eggName: 'Rust' })).toMatchObject({ id: null, name: 'Rust', from: 'egg' });
  });
});
