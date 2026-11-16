// Picker (design system AdminDialogs, D3): a SearchPill, then `.pick-r` radio rows (avatar, name, subtitle, a muted
// count) and the footer's key hints. Used for Change owner [Verified: PATCH /api/admin/servers/{server}
// `owner_uuid`, openapi 1.2.9].
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer, AdminUser } from '@h0/core/api/types';
import { Button, Icon, RichDialog, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useAdminServers } from './api';

export function ChangeOwnerDialog({
  server,
  open,
  onOpenChange,
}: {
  server: AdminServer;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const servers = useAdminServers().data ?? [];
  const users = useQuery({
    queryKey: ['admin', 'users', 'search', q],
    enabled: open,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/users', { params: { query: { page: 1, per_page: 8, search: q || undefined } } }),
      ).then((d) => d.users.data as AdminUser[]),
    placeholderData: (p) => p,
  });
  useEffect(() => {
    if (!open) {
      setQ('');
      setPick(null);
    }
  }, [open]);
  const rows = (users.data ?? []).filter((u) => u.uuid !== server.owner.uuid);
  const save = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      await unwrap(
        api.PATCH('/api/admin/servers/{server}', {
          params: { path: { server: server.uuid } },
          body: { owner_uuid: pick.uuid } as never,
        }),
      );
      toast({ title: `${server.name} now belongs to ${pick.username}`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['admin'] });
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Couldn’t change the owner', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const count = (u: AdminUser) => servers.filter((s) => s.owner.uuid === u.uuid).length;
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      tile={<Icon name="at" size={20} />}
      title="Change owner"
      description={`${server.name} moves to the person you pick.`}
      footerStart={
        <>
          <span className="keys">
            <kbd>↑↓</kbd>Move
          </span>
          <span className="keys">
            <kbd>Enter</kbd>Pick
          </span>
        </>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} disabled={!pick} onClick={() => void save()}>
            Make owner
          </Button>
        </>
      }
    >
      <div className="spill" style={{ width: '100%' }}>
        <Icon name="search" size={14} />
        <input
          aria-label="Search users"
          placeholder="Find by username or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              (list.current?.querySelector('[role=radio]') as HTMLElement | null)?.focus();
            }
          }}
        />
      </div>
      <div className="lst" role="radiogroup" aria-label="Users" ref={list}>
        {rows.map((u, i) => {
          const n = count(u);
          return (
            // biome-ignore lint/a11y/useSemanticElements: the design system's pick row is a div radio (`.pick-r[role=radio]`)
            <div
              key={u.uuid}
              className="pick-r"
              role="radio"
              aria-checked={pick?.uuid === u.uuid}
              tabIndex={pick?.uuid === u.uuid || (!pick && i === 0) ? 0 : -1}
              onClick={() => setPick(u)}
              onKeyDown={(e) => {
                if (e.key === ' ') {
                  e.preventDefault();
                  setPick(u);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (pick?.uuid === u.uuid) void save();
                  else setPick(u);
                } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const sib = (
                    e.key === 'ArrowDown'
                      ? e.currentTarget.nextElementSibling
                      : e.currentTarget.previousElementSibling
                  ) as HTMLElement | null;
                  sib?.focus();
                }
              }}
            >
              <span className="ava" style={{ width: 32, height: 32, fontSize: 12 }} aria-hidden="true">
                {u.username.slice(0, 2).toUpperCase()}
              </span>
              <div className="grow">
                <b>{u.username}</b>
                <small>
                  {u.email}
                  {u.admin ? ' · Admin' : ''}
                  {u.suspended ? ' · Suspended' : ''}
                </small>
              </div>
              <span className="t">
                {n} {n === 1 ? 'server' : 'servers'}
              </span>
              <span className={pick?.uuid === u.uuid ? 'rad on' : 'rad'} />
            </div>
          );
        })}
        {users.data && !rows.length ? <span className="hint">Nobody else matches.</span> : null}
      </div>
    </RichDialog>
  );
}
