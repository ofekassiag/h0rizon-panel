// Admin › Backups: where backups are stored (Calagopus "backup configurations"), from the admin templates (D-031: T1
// list with per-target stats). Read only here; creating and editing a target (with its storage credentials) stays in
// the classic admin. The list response carries each target's storage settings (`backup_configs`), which can hold
// credentials: this page never renders that field, only the storage kind (`backup_disk`).
// Core routes [Verified: openapi 1.2.9]: GET /api/admin/backup-configurations, GET …/{backup_configuration}/stats.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { EmptyState, Icon, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { CLASSIC } from '@/app/handoff';
import { all } from './api';

interface Target {
  uuid: string;
  name: string;
  description?: string | null;
  maintenance_enabled: boolean;
  shared: boolean;
  backup_disk: string;
}
interface Period {
  total: number;
  successful: number;
  successful_bytes: number;
  failed: number;
}
const DISK: Record<string, string> = {
  local: 'On the node',
  s3: 'S3 storage',
  'ddup-bak': 'ddup-bak',
  btrfs: 'Btrfs snapshots',
  zfs: 'ZFS snapshots',
  restic: 'Restic',
  'proxmox-backup-server': 'Proxmox Backup Server',
  kopia: 'Kopia',
};

function Stats({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['admin', 'backup-configurations', id, 'stats'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/backup-configurations/{backup_configuration}/stats', {
          params: { path: { backup_configuration: id } },
        } as never),
      ).then((d) => d as { month: Period; all_time: Period }),
    retry: false,
    staleTime: 60_000,
  });
  const m = q.data?.month;
  const a = q.data?.all_time;
  return (
    <>
      <span className="x">
        {m ? (
          <span className="chip">
            <span
              className={`dot ${m.failed > m.total / 10 ? 'error' : m.failed ? 'starting' : m.total ? 'running' : ''}`}
            />
            {m.total ? `${m.successful} of ${m.total}` : 'None'}
          </span>
        ) : (
          '—'
        )}
      </span>
      <span className="x">{a ? bytes(a.successful_bytes, 1) : '—'}</span>
    </>
  );
}

export function BackupTargets() {
  const q = useQuery({
    queryKey: ['admin', 'backup-configurations'],
    queryFn: () => all<Target>('/api/admin/backup-configurations', 'backup_configurations'),
  });
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>Manage</span>
        <Icon name="chevr" size={14} />
        <span>Backups</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Backups <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Where server backups are stored, and how the last 30 days went.</p>
        </div>
        <a className="pbtn ol" href={`${CLASSIC}/admin/backup-configurations`}>
          <Icon name="out" size={14} />
          Add or edit in classic admin
        </a>
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.6fr) minmax(0,1fr) 140px 130px 100px' }}
      >
        <div className="r h">
          <span />
          <span>Target</span>
          <span className="x">Storage</span>
          <span className="x">Last 30 days</span>
          <span className="x">Stored</span>
          <span className="x" />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Backup targets aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((t) => (
            <div className="r" key={t.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="archive" size={14} />
              </span>
              <span className="nm">
                <b>{t.name}</b>
                <small>{t.description || (t.shared ? 'Shared by every node' : 'Per node')}</small>
              </span>
              <span className="x">{DISK[t.backup_disk] ?? t.backup_disk}</span>
              <Stats id={t.uuid} />
              <span className="x">
                {t.maintenance_enabled ? (
                  <span className="atag">
                    <Icon name="lock" size={12} />
                    Paused
                  </span>
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="archive" title="No backup targets">
            Servers can’t make backups until a node, its location or the panel has one.
          </EmptyState>
        )}
      </div>
      <span className="hint">“Last 30 days” counts successful backups out of all that ran.</span>
    </div>
  );
}
