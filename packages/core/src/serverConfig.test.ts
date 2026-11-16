import { describe, expect, it } from 'vitest';
import {
  AIKAR,
  extraArgs,
  flagPreset,
  javaVersions,
  resolveStartup,
  startupVars,
  withFlags,
  yamlGet,
  yamlSet,
} from './serverConfig';

const BUKKIT = `settings:
  allow-end: true # the end
  warn-on-overload: true
  shutdown-message: Server closed
spawn-limits:
  monsters: 70
  animals: 10
ticks-per:
  autosave: 6000
`;

describe('yaml values', () => {
  it('reads nested scalars', () => {
    expect(yamlGet(BUKKIT, 'settings.allow-end')).toBe('true');
    expect(yamlGet(BUKKIT, 'spawn-limits.monsters')).toBe('70');
    expect(yamlGet(BUKKIT, 'settings.shutdown-message')).toBe('Server closed');
    expect(yamlGet(BUKKIT, 'settings.missing')).toBeNull();
    expect(yamlGet(BUKKIT, 'animals')).toBeNull();
  });
  it('changes one value and keeps the rest byte for byte', () => {
    const out = yamlSet(BUKKIT, 'settings.allow-end', 'false');
    expect(out).toBe(BUKKIT.replace('allow-end: true # the end', 'allow-end: false # the end'));
    expect(yamlSet(BUKKIT, 'spawn-limits.monsters', '50').split('\n')[5]).toBe('  monsters: 50');
    expect(yamlSet(BUKKIT, 'settings.shutdown-message', 'Bye: see you')).toContain(
      "shutdown-message: 'Bye: see you'",
    );
    expect(() => yamlSet(BUKKIT, 'nope.x', '1')).toThrow();
  });
});

describe('startup', () => {
  const CMD = 'java -Xms128M -Xmx{{SERVER_MEMORY}}M -Dfile.encoding=UTF-8 -jar {{SERVER_JARFILE}} nogui';
  it('resolves variables and lists them', () => {
    expect(resolveStartup(CMD, { SERVER_MEMORY: '4096', SERVER_JARFILE: 'paper.jar' })).toBe(
      'java -Xms128M -Xmx4096M -Dfile.encoding=UTF-8 -jar paper.jar nogui',
    );
    expect(startupVars(CMD)).toEqual(['SERVER_MEMORY', 'SERVER_JARFILE']);
  });
  it('detects and applies flag presets', () => {
    expect(flagPreset(CMD)).toBe('default');
    expect(extraArgs(CMD)).toBe('-Dfile.encoding=UTF-8');
    const a = withFlags(CMD, 'aikar', '-Dfile.encoding=UTF-8');
    expect(flagPreset(a)).toBe('aikar');
    expect(a).toContain(
      `-Xmx{{SERVER_MEMORY}}M ${AIKAR} -Dfile.encoding=UTF-8 -jar {{SERVER_JARFILE}} nogui`,
    );
    expect(withFlags(a, 'default', '')).toBe(
      'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}} nogui',
    );
    expect(flagPreset('java -XX:+UseZGC -jar x.jar')).toBe('custom');
    expect(() => withFlags('./start.sh', 'aikar', '')).toThrow();
  });
  it('reads Java versions from egg images', () => {
    expect(
      javaVersions({
        'Java 21': 'ghcr.io/x/yolks:java_21',
        'Java 17': 'ghcr.io/x/yolks:java_17',
        Other: 'debian',
      }),
    ).toEqual([
      { version: 17, label: 'Java 17', image: 'ghcr.io/x/yolks:java_17' },
      { version: 21, label: 'Java 21', image: 'ghcr.io/x/yolks:java_21' },
    ]);
  });
});
