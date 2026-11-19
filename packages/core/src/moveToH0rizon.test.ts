import { describe, expect, it } from 'vitest';
import { serverTypeLabel } from './minecraft/software';
import {
  imageForJava,
  isNeverMove,
  moveRecord,
  parseMoveRecord,
  pickJar,
  planMove,
  undoMoves,
} from './moveToH0rizon';

const f = (name: string) => ({ name, directory: false });
const d = (name: string) => ({ name, directory: true });
const ROOT = [
  f('paper-1.21.4-232.jar'),
  d('world'),
  d('plugins'),
  f('server.properties'),
  f('eula.txt'),
  d('.h0'),
];

describe('planMove', () => {
  it('moves every root entry into instances/main and renames the jar to server.jar', () => {
    const p = planMove(ROOT, 'paper-1.21.4-232.jar');
    expect(p.problem).toBeNull();
    expect(p.jar).toBe('paper-1.21.4-232.jar');
    expect(p.moves).toEqual([
      { from: 'paper-1.21.4-232.jar', to: 'instances/main/server.jar' },
      { from: 'world', to: 'instances/main/world' },
      { from: 'plugins', to: 'instances/main/plugins' },
      { from: 'server.properties', to: 'instances/main/server.properties' },
      { from: 'eula.txt', to: 'instances/main/eula.txt' },
    ]);
  });
  it('leaves the H0rizon folder alone and keeps server.jar as it is', () => {
    const p = planMove([f('server.jar'), d('world'), d('.h0')], null);
    expect(p.moves.map((m) => m.from)).toEqual(['server.jar', 'world']);
    expect(p.moves[0]?.to).toBe('instances/main/server.jar');
  });
  it('refuses when an instances folder exists, no jar is found, or two jars would clash', () => {
    expect(planMove([f('server.jar'), d('instances')]).problem).toMatch(/instances folder/);
    expect(planMove([f('run.sh'), d('libraries')]).problem).toMatch(/No server jar/);
    expect(planMove([f('a.jar'), f('b.jar')]).problem).toMatch(/No server jar/);
    expect(planMove([f('paper.jar'), f('server.jar')], 'paper.jar').problem).toMatch(/Both paper.jar/);
  });
});

describe('pickJar', () => {
  it('prefers the jar variable, then server.jar, then the only jar', () => {
    expect(pickJar([f('a.jar'), f('server.jar')], 'a.jar')).toBe('a.jar');
    expect(pickJar([f('a.jar'), f('server.jar')], 'missing.jar')).toBe('server.jar');
    expect(pickJar([f('forge.jar'), d('mods')], undefined)).toBe('forge.jar');
    expect(pickJar([d('x.jar')], undefined)).toBeNull();
  });
});

describe('move record', () => {
  const from = {
    egg_uuid: 'e1',
    egg_name: 'Paper',
    startup: 'java -jar {{SERVER_JARFILE}}',
    image: 'java_21',
  };
  it('round-trips and undoes every rename', () => {
    const moves = planMove(ROOT, 'paper-1.21.4-232.jar').moves;
    const r = parseMoveRecord(moveRecord(from, moves, '2026-11-18T00:00:00Z'));
    expect(r?.from).toEqual(from);
    expect(r && undoMoves(r)[0]).toEqual({ from: 'instances/main/server.jar', to: 'paper-1.21.4-232.jar' });
    expect(r?.undone).toBeUndefined();
  });
  it('drops renames that would leave the root or the instance folder', () => {
    const bad = JSON.stringify({
      version: 1,
      from,
      files: [
        { from: '../etc', to: 'instances/main/etc' },
        { from: 'a/b', to: 'instances/main/b' },
        { from: 'ok', to: 'instances/other/ok' },
        { from: 'ok', to: 'instances/main/../../ok' },
        { from: 'world', to: 'instances/main/world' },
      ],
    });
    expect(parseMoveRecord(bad)?.files).toEqual([{ from: 'world', to: 'instances/main/world' }]);
    expect(parseMoveRecord('{')).toBeNull();
    expect(parseMoveRecord(JSON.stringify({ version: 2, from, files: [] }))).toBeNull();
  });
});

describe('guards and images', () => {
  it('never moves Halevi by itself', () => {
    expect(isNeverMove('a4ed0a21-0000-0000-0000-000000000000')).toBe(true);
    expect(isNeverMove('b1')).toBe(false);
  });
  it('picks the H0rizon image for the Java version (16 runs on 17)', () => {
    const imgs = ['ghcr.io/ptero-eggs/yolks:java_17', 'ghcr.io/ptero-eggs/yolks:java_21'];
    expect(imageForJava(imgs, 21)).toBe(imgs[1]);
    expect(imageForJava(imgs, 16)).toBe(imgs[0]);
    expect(imageForJava(imgs, 8)).toBeNull();
  });
  it('shows a server type instead of an egg name', () => {
    expect(serverTypeLabel('H0rizon Minecraft (multi-instance)')).toBe('Minecraft');
    expect(serverTypeLabel('Rust egg')).toBe('Rust');
    expect(serverTypeLabel(undefined)).toBe('Server');
  });
});
