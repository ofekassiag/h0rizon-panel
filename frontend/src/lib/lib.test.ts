import { describe, expect, it } from 'vitest';
import { describeStatus } from '@/components/ui/Status';
import { toApiError } from './api/client';
import type { ApiServer } from './api/types';
import { bytes, mib, percent } from './format';
import { hue, monogram } from './hue';
import { can, setAccountPermissions } from './permissions';
import { ago } from './time';

describe('hue/monogram', () => {
  it('matches the DS formula Σ charCode·7 mod 360', () => {
    expect(hue('a')).toBe((97 * 7) % 360);
    expect(hue('survival-smp')).toBe([...'survival-smp'].reduce((n, c) => n + c.charCodeAt(0) * 7, 0) % 360);
  });
  it('builds monograms', () => {
    expect(monogram('survival-smp')).toBe('SS');
    expect(monogram('creative')).toBe('CR');
    expect(monogram('My Server')).toBe('MS');
  });
});

describe('format', () => {
  it('formats bytes and MiB limits', () => {
    expect(bytes(0)).toBe('0 B');
    expect(bytes(1536)).toBe('1.5 KiB');
    expect(bytes(undefined)).toBe('—');
    expect(mib(0)).toBe('Unlimited');
    expect(mib(4096)).toBe('4 GiB');
  });
  it('clamps percent', () => {
    expect(percent(50, 100)).toBe(50);
    expect(percent(150, 100)).toBe(100);
    expect(percent(5, 0)).toBe(0);
    expect(percent(undefined as unknown as number, 100)).toBe(0);
    expect(percent(5, Number.NaN)).toBe(0);
    expect(percent(-5, 100)).toBe(0);
  });
  it('relative time', () => {
    const now = Date.parse('2026-11-09T12:00:00Z');
    expect(ago('2026-11-09T11:58:00Z', now)).toMatch(/2 minutes ago/);
    expect(ago('2026-11-09T11:59:59Z', now)).toBe('just now');
  });
});

describe('toApiError', () => {
  it('reads Calagopus {errors} bodies', () => {
    const e = toApiError(400, { errors: ['bad name', 'too long'] });
    expect(e.status).toBe(400);
    expect(e.messages).toEqual(['bad name', 'too long']);
    expect(e.message).toBe('bad name');
    expect(e.retryable).toBe(false);
  });
  it('keeps extension codes and flags retryable statuses', () => {
    expect(toApiError(403, { errors: ['x'], code: 'setup_required' }).code).toBe('setup_required');
    expect(toApiError(503, undefined).retryable).toBe(true);
    expect(toApiError(429, 'slow down').messages).toEqual(['slow down']);
  });
});

const srv = (o: Partial<ApiServer> = {}) =>
  ({
    is_suspended: false,
    is_transferring: false,
    status: null,
    permissions: [],
    is_owner: false,
    ...o,
  }) as ApiServer;

describe('describeStatus', () => {
  it('prioritises suspension and install state over power', () => {
    expect(describeStatus(srv({ is_suspended: true }), 'running').label).toBe('Suspended');
    expect(describeStatus(srv({ status: 'installing' }), 'offline')).toEqual({
      tone: 'starting',
      label: 'Installing',
    });
    expect(describeStatus(srv({ status: 'install_failed' })).tone).toBe('error');
  });
  it('maps power states', () => {
    expect(describeStatus(srv(), 'running').tone).toBe('running');
    expect(describeStatus(srv(), 'stopping').tone).toBe('stopping');
    expect(describeStatus(srv(), 'offline').label).toBe('Offline');
    expect(describeStatus(srv()).label).toBe('Unknown');
  });
});

describe('can', () => {
  it('owner can do anything', () => expect(can(srv({ is_owner: true }), 'files.read')).toBe(true));
  it('checks exact, wildcard and group permissions', () => {
    expect(can(srv({ permissions: ['files.read'] }), 'files.read')).toBe(true);
    expect(can(srv({ permissions: ['files.read'] }), 'files.delete')).toBe(false);
    // ["*"] without a subuser row = role-only access: only the role's permissions count
    expect(can(srv({ permissions: ['*'] }), 'backups.read')).toBe(false);
    setAccountPermissions({ role: { server_permissions: ['backups.read'] } });
    expect(can(srv({ permissions: ['*'] }), 'backups.read')).toBe(true);
    expect(can(srv({ permissions: ['*'] }), 'files.delete')).toBe(false);
    expect(can(srv({ permissions: ['*'], is_owner: true }), 'files.delete')).toBe(true);
    setAccountPermissions({});
    expect(can(srv({ permissions: ['control.*'] }), 'control.start')).toBe(true);
    expect(can(srv({ permissions: ['files.read'] }), 'files.*')).toBe(true);
  });
  it('adds the account role and admin bypass', () => {
    setAccountPermissions({ role: { server_permissions: ['backups.read'] } });
    expect(can(srv({ permissions: [] }), 'backups.read')).toBe(true);
    expect(can(srv({ permissions: [] }), 'files.read')).toBe(false);
    setAccountPermissions({ admin: true });
    expect(can(srv({ permissions: [] }), 'files.read')).toBe(true);
    setAccountPermissions({});
  });
});

describe('router chunk errors', () => {
  it('recognises failed lazy imports', async () => {
    const { isChunkError } = await import('@/app/router');
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: /_h0/x.js'))).toBe(true);
    expect(isChunkError(new Error('boom'))).toBe(false);
  });
});

describe('server lock reasons (mirrors Calagopus unavailable_reason)', () => {
  it('maps statuses to banners and leaves suspension to the pages', async () => {
    const { lockReason } = await import('@/components/ui/Status');
    const base = { is_suspended: false, is_transferring: false, status: null } as never as Parameters<
      typeof lockReason
    >[0];
    expect(lockReason(base)).toBeNull();
    expect(lockReason({ ...base, status: 'install_failed' } as never)?.tone).toBe('error');
    expect(lockReason({ ...base, status: 'installing' } as never)?.text).toMatch(/console/);
    expect(lockReason({ ...base, is_transferring: true } as never)?.text).toMatch(/another node/);
    expect(lockReason({ ...base, is_suspended: true, status: 'install_failed' } as never)).toBeNull();
  });
});
