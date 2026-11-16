import { describe, expect, it } from 'vitest';
import { eventActor, eventGroup, eventLabel, eventTone } from './activity';

describe('activity events', () => {
  it('labels, groups and tones', () => {
    expect(eventLabel('server:power.restart')).toBe('Power: restart');
    expect(eventLabel('server:file.write')).toBe('Files written');
    expect(eventGroup('server:file.write')).toBe('Files');
    expect(eventGroup('server:sftp.login')).toBe('Files');
    expect(eventGroup('server:schedule.step.update')).toBe('Schedules');
    expect(eventGroup('user:api-key.create')).toBe('Access');
    expect(eventGroup('server:weird')).toBe('Other');
    expect(eventTone('server:power.kill')).toBe('error');
    expect(eventTone('server:backup.delete-failed')).toBe('error');
    expect(eventTone('server:power.stop')).toBe('stopping');
    expect(eventTone('server:power.start')).toBe('running');
    expect(eventTone('server:console.command')).toBe('idle');
  });
  it('names the actor', () => {
    expect(eventActor({ user: { username: 'ofek' }, is_api: false })).toEqual({ name: 'ofek', via: 'Web' });
    expect(eventActor({ user: null, is_api: false, is_schedule: true })).toEqual({
      name: 'Schedule',
      via: '',
    });
    expect(
      eventActor({ user: { username: 'a' }, impersonator: { username: 'admin' }, is_api: true }),
    ).toEqual({ name: 'a', via: 'API · as admin' });
  });
});
