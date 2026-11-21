import { describe, expect, it } from 'vitest';
import { classicToH0 } from './classicRoutes';

describe('classicToH0', () => {
  it('maps the links Calagopus emails and OAuth callbacks produce', () => {
    const tok = 'a'.repeat(96);
    expect(classicToH0('/auth/reset-password', `?token=${tok}`)).toBe(`/auth/reset-password?token=${tok}`);
    expect(classicToH0('/auth/verify-email', `?token=${tok}`)).toBe(`/auth/verify-email?token=${tok}`);
    expect(classicToH0('/auth/login', '?error=registration_disabled')).toBe(
      '/login?error=registration_disabled',
    );
    expect(classicToH0('/auth/login/checkpoint', '?data=abc%3D')).toBe('/auth/login/checkpoint?data=abc%3D');
    expect(classicToH0('/auth/register')).toBe('/login?mode=register');
    expect(classicToH0('/auth/forgot-password')).toBe('/login?mode=forgot');
    expect(classicToH0('/account/oauth-links')).toBe('/me#set-connected');
    expect(classicToH0('/server/a4ed0a21')).toBe('/servers/a4ed0a21');
  });
  it('maps server sections, account pages and admin pages', () => {
    expect(classicToH0('/server/A4ED0A21/subusers')).toBe('/servers/a4ed0a21/settings#users');
    expect(classicToH0('/server/a4ed0a21/backups')).toBe('/servers/a4ed0a21/files?tab=backups');
    expect(classicToH0('/server/a4ed0a21/files/edit')).toBe('/servers/a4ed0a21/files');
    expect(classicToH0('/server/nope')).toBe('/');
    expect(classicToH0('/account')).toBe('/me');
    expect(classicToH0('/account/activity')).toBe('/activity');
    expect(classicToH0('/account/command-snippets')).toBe('/me#set-snippets');
    expect(classicToH0('/admin')).toBe('/manage');
    expect(classicToH0('/admin/servers/new')).toBe('/manage/servers?create=1');
    expect(classicToH0('/admin/nodes/5b0d3b8e-1111-2222-3333-444455556666')).toBe(
      '/manage/nodes/5b0d3b8e-1111-2222-3333-444455556666',
    );
    expect(classicToH0('/admin/oauth-providers/x1')).toBe('/manage/sign-in-providers/x1');
    expect(classicToH0('/admin/nests/1/eggs/2')).toBe('/manage/eggs');
  });
  it('sends the database agent and backup policy pages to theirs, and anything else to the 404 page (null)', () => {
    expect(classicToH0('/admin/database-agent-hosts')).toBe('/manage/database-agents');
    expect(classicToH0('/admin/database-agent-templates/3')).toBe('/manage/database-agents');
    expect(classicToH0('/admin/system-backup-policies/1')).toBe('/manage/backup-policies');
    expect(classicToH0('/admin/no-such-page')).toBeNull();
    expect(classicToH0('/somewhere')).toBeNull();
  });
});
