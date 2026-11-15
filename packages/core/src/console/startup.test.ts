import { describe, expect, it } from 'vitest';
import { bootProgress } from './startup';

const L = (...t: string[]) => t.map((text) => ({ text }));

describe('bootProgress', () => {
  it('starts at the JVM stage with nothing logged', () => {
    expect(bootProgress([])).toMatchObject({ stage: 'boot', percent: 4 });
  });
  it('walks Paper boot stages and uses the spawn-area percentage', () => {
    const lines = L(
      '[12:00:00 INFO]: Environment: Environment[sessionHost=…]',
      '[12:00:01 INFO]: Loading 12 plugins',
      '[12:00:02 INFO]: [LuckPerms] Loading LuckPerms v5.4',
      '[12:00:03 INFO]: Preparing level "world"',
      '[12:00:04 INFO]: Preparing spawn area: 40%',
    );
    expect(bootProgress(lines)).toMatchObject({ stage: 'world', percent: 74 });
  });
  it('reports Done with the time the server took', () => {
    expect(
      bootProgress(
        L('[12:00:01 INFO]: Loading properties', '[12:00:09 INFO]: Done (8.123s)! For help, type "help"'),
      ),
    ).toMatchObject({ stage: 'done', percent: 100, doneIn: 8.123 });
  });
  it('only reads the lines after the last start marker', () => {
    const lines = [
      { text: '[12:00:09 INFO]: Done (8.1s)! For help, type "help"' },
      { text: 'Server marked as starting...', sys: true },
      { text: '[12:10:00 INFO]: Starting minecraft server version 1.21.4' },
    ];
    expect(bootProgress(lines)).toMatchObject({ stage: 'libraries', percent: 18 });
  });
  it('never goes backwards when a later line matches an earlier stage', () => {
    const lines = L('[12:00:03 INFO]: Preparing level "world"', '[12:00:04 INFO]: Enabling Foo v1.0');
    expect(bootProgress(lines).stage).toBe('world');
  });
});
