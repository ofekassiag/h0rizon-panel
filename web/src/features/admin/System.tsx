// Admin › System › Health and updates (CLASSIC_PARITY item 11). A check-up strip first (version, clock, database,
// nodes: each a dot and plain words, so it reads at a glance), then what to update (panel, Wings, database agent,
// extensions with their change notes, nodes behind), the version history as a timeline, debug logging as a switch,
// and the telemetry the panel would send, shown in full before anyone wonders.
// Core routes [Verified: openapi 1.2.9]: GET /api/admin/system/health/general {local_time, ntp_offsets, migrations},
// GET …/health/nodes {desync_nodes, failed_nodes}, GET/POST …/debug, GET …/telemetry, GET …/updates
// {update_information}, POST …/updates/recheck, GET …/updates/history {version_history}, GET …/updates/nodes
// {outdated_nodes, failed_nodes}.
import { api, unwrap } from '@h0/core/api/client';
import { ago } from '@h0/core/time';
import { Alert, Button, Icon, type IconName, Skeleton, SwitchRow, toast } from '@h0/ds';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

type ExtCheck =
  | { type: 'no_update' }
  | { type: 'update_available'; version: string; latest_version: string; changes: string[] }
  | { type: 'error'; error: string };
interface UpdateInfo {
  panel_version: string;
  latest_panel_version: string;
  latest_wings_version: string;
  latest_db_agent_version: string;
  extensions: Record<string, ExtCheck>;
}
interface General {
  local_time: string;
  ntp_offsets: Record<string, { offset_micros: number }>;
  migrations: {
    total: number;
    applied: number;
    extensions: Record<string, { total: number; applied: number }>;
  };
}
interface NodeRef {
  uuid: string;
  name: string;
}
interface Desync {
  desync_nodes: { total: number; data: { local_time: string; panel_local_time: string; node: NodeRef }[] };
  failed_nodes: number;
}
interface Outdated {
  outdated_nodes: {
    total: number;
    data: {
      current_version: string;
      latest_version?: string | null;
      update_available: boolean;
      upgradable: boolean;
      node: NodeRef;
    }[];
  };
  failed_nodes: number;
}
type Hist = { version: string; timestamp: string };

const K = ['admin', 'system'] as const;
const get = <T,>(path: string, query?: Record<string, number>) =>
  unwrap(api.GET(path as never, (query ? { params: { query } } : {}) as never)).then(
    (d) => d as unknown as T,
  );

/** Clocks more than half a second apart break sign-in codes and Wings tokens. */
export const CLOCK_OK_MS = 500;
export function worstOffsetMs(o: Record<string, { offset_micros: number }>) {
  return Object.values(o).reduce((m, x) => Math.max(m, Math.abs(x.offset_micros) / 1000), 0);
}
const cmpVer = (a: string, b: string) => {
  const pa = a.replace(/^v/, '').split(/[.-]/).map(Number);
  const pb = b.replace(/^v/, '').split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
};

type Tone = 'ok' | 'warn' | 'bad' | 'wait';
const DOT: Record<Tone, string> = { ok: 'running', warn: 'starting', bad: 'error', wait: '' };

function Check({ icon, title, tone, line }: { icon: IconName; title: string; tone: Tone; line: string }) {
  return (
    <div className={`h0-sys-ck ${tone}`}>
      <span className="ic">
        <Icon name={icon} size={16} />
      </span>
      <div className="grow">
        <b>{title}</b>
        <small>
          <span className={`dot ${DOT[tone]}`} />
          {line}
        </small>
      </div>
    </div>
  );
}

export function SystemHealth() {
  const qc = useQueryClient();
  const gen = useQuery({
    queryKey: [...K, 'general'],
    queryFn: () => get<General>('/api/admin/system/health/general'),
  });
  const nodes = useQuery({
    queryKey: [...K, 'nodes'],
    queryFn: () => get<Desync>('/api/admin/system/health/nodes', { page: 1, per_page: 50 }),
    retry: false,
  });
  const upd = useQuery({
    queryKey: [...K, 'updates'],
    queryFn: () => get<{ update_information?: UpdateInfo | null }>('/api/admin/system/updates'),
  });
  const outdated = useQuery({
    queryKey: [...K, 'updates', 'nodes'],
    queryFn: () => get<Outdated>('/api/admin/system/updates/nodes', { page: 1, per_page: 50 }),
    retry: false,
  });
  const hist = useQuery({
    queryKey: [...K, 'history'],
    queryFn: () =>
      get<{ version_history: { panel: Hist[]; extensions: Record<string, Hist[]> } }>(
        '/api/admin/system/updates/history',
      ),
    retry: false,
  });
  const debug = useQuery({
    queryKey: [...K, 'debug'],
    queryFn: () => get<{ enabled: boolean; default: boolean }>('/api/admin/system/debug'),
  });
  const tele = useQuery({
    queryKey: [...K, 'telemetry'],
    queryFn: () => get<{ telemetry: Record<string, unknown> }>('/api/admin/system/telemetry'),
    retry: false,
  });
  const recheck = useMutation({
    mutationFn: () => unwrap(api.POST('/api/admin/system/updates/recheck')),
    onSuccess: (d) => {
      qc.setQueryData([...K, 'updates'], d);
      void qc.invalidateQueries({ queryKey: [...K, 'updates', 'nodes'] });
      toast({ title: 'Checked for updates', tone: 'ok' });
    },
    onError: (e) =>
      toast({ title: 'Couldn’t check for updates', description: (e as Error).message, tone: 'error' }),
  });
  const setDebug = useMutation({
    mutationFn: (enabled: boolean) => unwrap(api.POST('/api/admin/system/debug', { body: { enabled } })),
    onSuccess: (_d, enabled) => {
      qc.setQueryData([...K, 'debug'], (o: { default: boolean } | undefined) => ({
        default: o?.default ?? false,
        enabled,
      }));
      toast({ title: enabled ? 'Debug logging is on' : 'Debug logging is off', tone: 'ok' });
    },
    onError: (e) =>
      toast({ title: 'Couldn’t change debug logging', description: (e as Error).message, tone: 'error' }),
  });

  const u = upd.data?.update_information ?? null;
  const panelBehind = !!u && cmpVer(u.panel_version, u.latest_panel_version) < 0;
  const extUpdates = Object.entries(u?.extensions ?? {}).filter(([, x]) => x.type === 'update_available');
  const extErrors = Object.entries(u?.extensions ?? {}).filter(([, x]) => x.type === 'error');
  const g = gen.data;
  const offset = g ? worstOffsetMs(g.ntp_offsets) : 0;
  const migLeft = g ? g.migrations.total - g.migrations.applied : 0;
  const extMigLeft = g
    ? Object.values(g.migrations.extensions).reduce((n, m) => n + m.total - m.applied, 0)
    : 0;
  const desync = nodes.data?.desync_nodes.total ?? 0;
  const failed = nodes.data?.failed_nodes ?? 0;
  const behind = outdated.data?.outdated_nodes.data.filter((n) => n.update_available) ?? [];
  const timeline = [
    ...(hist.data?.version_history.panel ?? []).map((h) => ({ ...h, what: 'Panel' })),
    ...Object.entries(hist.data?.version_history.extensions ?? {}).flatMap(([k, l]) =>
      l.map((h) => ({ ...h, what: k })),
    ),
  ]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 12);

  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>System</span>
        <Icon name="chevr" size={14} />
        <span>Health and updates</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>Health and updates</h2>
          <p>Is the panel well, and is anything out of date? Checked live when you open this page.</p>
        </div>
        <Button variant="outline" icon="refresh" busy={recheck.isPending} onClick={() => recheck.mutate()}>
          Check for updates
        </Button>
      </div>

      <section className="h0-sys-cks" aria-label="Check-up">
        <Check
          icon="up"
          title="Version"
          tone={!u ? (upd.isPending ? 'wait' : 'warn') : panelBehind ? 'warn' : 'ok'}
          line={
            !u
              ? upd.isPending
                ? 'Checking…'
                : 'Not checked yet'
              : panelBehind
                ? `${u.panel_version} → ${u.latest_panel_version} is out`
                : `${u.panel_version}, up to date`
          }
        />
        <Check
          icon="clock"
          title="Clock"
          tone={!g ? 'wait' : offset > CLOCK_OK_MS ? 'bad' : 'ok'}
          line={
            !g
              ? 'Checking…'
              : Object.keys(g.ntp_offsets).length === 0
                ? 'No time servers answered'
                : offset > CLOCK_OK_MS
                  ? `${Math.round(offset)} ms off: sign-in codes may fail`
                  : `In sync (within ${Math.max(1, Math.round(offset))} ms)`
          }
        />
        <Check
          icon="layers"
          title="Database"
          tone={!g ? 'wait' : migLeft + extMigLeft > 0 ? 'warn' : 'ok'}
          line={
            !g
              ? 'Checking…'
              : migLeft + extMigLeft > 0
                ? `${migLeft + extMigLeft} ${migLeft + extMigLeft === 1 ? 'migration' : 'migrations'} not applied`
                : `All ${g.migrations.total} migrations applied`
          }
        />
        <Check
          icon="map"
          title="Nodes"
          tone={nodes.isPending ? 'wait' : failed ? 'bad' : desync ? 'warn' : 'ok'}
          line={
            nodes.isPending
              ? 'Checking…'
              : nodes.isError
                ? 'Couldn’t ask the nodes'
                : failed
                  ? `${failed} didn’t answer`
                  : desync
                    ? `${desync} with a clock out of step`
                    : 'Clocks in step with the panel'
          }
        />
      </section>

      {desync ? (
        <Alert tone="warn" title="Some node clocks don’t match the panel">
          {nodes.data?.desync_nodes.data.map((n) => n.node.name).join(', ')}. Fix the time on those machines
          (NTP), or console tokens and backups can fail.
        </Alert>
      ) : null}

      <div className="h0-sys-g">
        <section className="acard">
          <div className="acard-h">
            <span className={panelBehind || behind.length || extUpdates.length ? 'aic warn' : 'aic'}>
              <Icon name="download" size={16} />
            </span>
            <div className="grow">
              <h3>Updates</h3>
              <small>Newest versions Calagopus knows of</small>
            </div>
          </div>
          {upd.isPending ? (
            <div style={{ padding: 16 }}>
              <Skeleton w="100%" h={90} />
            </div>
          ) : !u ? (
            <div className="erow">
              <b>Not checked yet</b>
              Press Check for updates.
            </div>
          ) : (
            <dl className="sum h0-sys-up">
              <div>
                <dt>Panel</dt>
                <dd>
                  <span className="mono">{u.panel_version}</span>
                  {panelBehind ? (
                    <span className="chip warn">{u.latest_panel_version} available</span>
                  ) : (
                    <span className="chip">Latest</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Wings</dt>
                <dd>
                  <span className="mono">{u.latest_wings_version}</span>
                  <span className="chip">
                    {behind.length
                      ? `${behind.length} ${behind.length === 1 ? 'node' : 'nodes'} behind`
                      : 'Newest'}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Database agent</dt>
                <dd>
                  <span className="mono">{u.latest_db_agent_version}</span>
                  <span className="chip">Newest</span>
                </dd>
              </div>
            </dl>
          )}
          {behind.length ? (
            <div className="lst h0-sys-nodes">
              {behind.map((n) => (
                <Link
                  key={n.node.uuid}
                  className="h0-sys-row"
                  to="/manage/nodes/$id"
                  params={{ id: n.node.uuid }}
                >
                  <Icon name="map" size={14} />
                  <b className="grow">{n.node.name}</b>
                  <span className="mono">
                    {n.current_version} → {n.latest_version ?? '?'}
                  </span>
                  <span className="chip">{n.upgradable ? 'Can upgrade itself' : 'Upgrade by hand'}</span>
                </Link>
              ))}
            </div>
          ) : null}
          {extUpdates.length || extErrors.length ? (
            <div className="lst h0-sys-ext">
              {extUpdates.map(([k, x]) =>
                x.type === 'update_available' ? (
                  <details key={k}>
                    <summary>
                      <Icon name="plug" size={14} />
                      <b className="grow">{k}</b>
                      <span className="mono">
                        {x.version} → {x.latest_version}
                      </span>
                    </summary>
                    {x.changes.length ? (
                      <ul>
                        {x.changes.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="hint">No change notes.</p>
                    )}
                  </details>
                ) : null,
              )}
              {extErrors.map(([k, x]) => (
                <div key={k} className="h0-sys-row">
                  <Icon name="x" size={14} />
                  <b className="grow">{k}</b>
                  <span className="hint">{x.type === 'error' ? x.error : ''}</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        <section className="acard">
          <div className="acard-h">
            <span className="aic">
              <Icon name="clock" size={16} />
            </span>
            <div className="grow">
              <h3>Version history</h3>
              <small>When the panel and its extensions changed version</small>
            </div>
          </div>
          {hist.isPending ? (
            <div style={{ padding: 16 }}>
              <Skeleton w="100%" h={90} />
            </div>
          ) : timeline.length ? (
            <ol className="h0-sys-tl">
              {timeline.map((h) => (
                <li key={`${h.what}-${h.version}-${h.timestamp}`}>
                  <span className="pt" />
                  <b>
                    {h.what === 'Panel' ? 'Panel' : h.what} <span className="mono">{h.version}</span>
                  </b>
                  <time dateTime={h.timestamp}>{ago(h.timestamp)}</time>
                </li>
              ))}
            </ol>
          ) : (
            <div className="erow">
              <b>No history yet</b>
              Versions show here after the first update.
            </div>
          )}
        </section>
      </div>

      <section className="acard">
        <SwitchRow
          title="Debug logging"
          description={
            debug.data
              ? `Writes much more detail to the panel’s logs, for chasing a problem. Off by default${debug.data.default ? ' (on in this build)' : ''}; turn it off again after.`
              : 'Writes much more detail to the panel’s logs.'
          }
          checked={!!debug.data?.enabled}
          disabled={!debug.data || setDebug.isPending}
          onChange={(v) => setDebug.mutate(v)}
        />
      </section>

      <section className="acard">
        <div className="acard-h">
          <span className="aic">
            <Icon name="eye" size={16} />
          </span>
          <div className="grow">
            <h3>Telemetry</h3>
            <small>
              Exactly what this panel reports to Calagopus: counts and versions, no names or addresses
            </small>
          </div>
        </div>
        {tele.isPending ? (
          <div style={{ padding: 16 }}>
            <Skeleton w="100%" h={60} />
          </div>
        ) : tele.isError ? (
          <div className="erow">
            <b>Telemetry is off</b>
            Nothing is sent.
          </div>
        ) : (
          <details className="h0-sys-tele">
            <summary>Show the report</summary>
            <pre className="mono">{JSON.stringify(tele.data?.telemetry, null, 2)}</pre>
          </details>
        )}
      </section>
    </div>
  );
}
