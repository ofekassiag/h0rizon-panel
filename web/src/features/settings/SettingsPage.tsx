// Server settings (design system ServerSettings): one long page of cards with a sticky section index (`.tvert`),
// and one save bar for every unsaved field (`.savebar`). Lists (databases, ports, users) act right away; fields
// wait for Save. Each section reads and writes stock Calagopus routes; see the section files for the list.
import type { ApiServer } from '@h0/core/api/types';
import { detectSoftware } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { Button, Icon, type IconName, toast } from '@h0/ds';
import { useParams } from '@tanstack/react-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DbInstances } from '@/features/databases/Instances';
import { useGameRoot, useServer } from '@/features/server/queries';
import { LockBanner } from '@/features/server/ServerLayout';
import { TunnelSection } from '@/features/tunnel/Tunnel';
import { Announcements } from '@/shell/Announcements';
import { type Pending, SaveCtx } from './kit';
import { Automation, Danger, Storage, Users, useSubusers } from './sectionsBehaviour';
import {
  type Attachable,
  Attachables,
  Databases,
  Network,
  useAllocations,
  useAttachables,
  useDatabases,
} from './sectionsResources';
import {
  Configuration,
  General,
  JavaImage,
  Software,
  Startup,
  useSoftwareUpdate,
  useVariables,
} from './sectionsServer';

/** Whether Settings lists the Mounts or Devices section for this server. `list` is what core says this server may
 *  attach (user-attachable ones its node and egg allow; `created` set = attached); undefined while loading, or when
 *  the person lacks `mounts.read` / `devices.read`. */
export function showAttachSection(list: Attachable[] | undefined): boolean {
  // Hidden when there is nothing to attach: most servers have no mounts or devices, and an empty entry is clutter.
  return (list?.length ?? 0) > 0;
}

export function SettingsPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="fm2" aria-busy="true" />;
  return <Settings s={server.data} />;
}

type Entry =
  | { id: string; label: string; icon: IconName; count?: number; danger?: boolean; dot?: string }
  | { group: string };

function Settings({ s }: { s: ApiServer }) {
  const { root, multi } = useGameRoot(s);
  const vars = useVariables(s);
  const swUpdate = useSoftwareUpdate(s, vars.data);
  const dbs = useDatabases(s);
  const allocs = useAllocations(s);
  const mounts = useAttachables(s, 'mounts');
  const devices = useAttachables(s, 'devices');
  const attachedCount = (l?: Attachable[]) => l?.filter((x) => x.created).length || undefined;
  const subs = useSubusers(s);

  // ---- save bar registry ----
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const set = useCallback((sid: string, p: Pending | null) => {
    setPending((m) => {
      if (!p) {
        if (!(sid in m)) return m;
        const { [sid]: _, ...rest } = m;
        return rest;
      }
      return { ...m, [sid]: p };
    });
  }, []);
  const ctx = useMemo(() => ({ set }), [set]);
  const [saving, setSaving] = useState(false);
  const list = Object.values(pending);
  const labels = list.flatMap((p) => p.labels);
  const restart = list.some((p) => p.restart);
  const save = async () => {
    setSaving(true);
    const failed: string[] = [];
    for (const [sid, p] of Object.entries(pending)) {
      try {
        await p.save();
      } catch (e) {
        failed.push(sid);
        toast({
          title: `Couldn’t save ${p.labels.join(', ')}`,
          description: (e as Error)?.message ?? String(e),
          tone: 'error',
        });
      }
    }
    setSaving(false);
    if (!failed.length)
      toast({
        title: 'Settings saved',
        description: restart ? 'Restart the server for them to take effect.' : undefined,
        tone: 'ok',
      });
  };
  const discard = () => {
    for (const p of list) p.discard();
  };
  useEffect(() => {
    if (!labels.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [labels.length]);

  // ---- section index: one section at a time (owner 2026-11-17: one long scroll of every setting was too much) ----
  // Startup and Java & image sit under "For experts"; Mounts and Devices follow showAttachSection.
  const entries: Entry[] = [
    { group: 'Server' },
    { id: 'general', label: 'General', icon: 'gear' },
    { id: 'software', label: 'Software', icon: 'box', dot: swUpdate.newer ? 'Update available' : undefined },
    { id: 'configuration', label: 'Game settings', icon: 'file' },
    { group: 'Resources' },
    { id: 'databases', label: 'Databases', icon: 'layers', count: dbs.data?.length },
    { id: 'network', label: 'Network & firewall', icon: 'plug', count: allocs.data?.length },
    ...(showAttachSection(mounts.data)
      ? [{ id: 'mounts', label: 'Mounts', icon: 'folder', count: attachedCount(mounts.data) } as Entry]
      : []),
    ...(showAttachSection(devices.data)
      ? [{ id: 'devices', label: 'Devices', icon: 'bolt', count: attachedCount(devices.data) } as Entry]
      : []),
    { group: 'Behaviour' },
    { id: 'automation', label: 'Automation', icon: 'clock' },
    { id: 'storage', label: 'Storage & trash', icon: 'archive' },
    { id: 'users', label: 'Users', icon: 'users', count: subs.data?.length },
    { group: 'For experts' },
    ...(can(s, 'startup.read') ? [{ id: 'startup', label: 'Startup command', icon: 'play' } as Entry] : []),
    { id: 'java', label: 'Java & image', icon: 'gauge' },
    // plan §5: both need host setup this panel doesn't have yet; they load only when opened
    { id: 'dbinstances', label: 'Database servers', icon: 'layers' },
    { id: 'tunnel', label: 'Private link', icon: 'plug' },
    { group: '' },
    { id: 'danger', label: 'Danger zone', icon: 'trash', danger: true },
  ];
  const ids = entries.flatMap((e) => ('id' in e ? [e.id] : []));
  const [on, setOn] = useState(() => {
    const h = typeof location === 'undefined' ? '' : location.hash.replace(/^#/, '');
    return h || 'general';
  });
  const cur = ids.includes(on) ? on : 'general';
  const content = useRef<HTMLDivElement>(null);
  const jump = (sid: string) => {
    setOn(sid);
    history.replaceState(history.state, '', `#${sid}`);
    content.current?.scrollIntoView({ block: 'nearest' });
  };
  const show = (sid: string, node: ReactNode) => (
    <div hidden={cur !== sid} className="h0-setpane">
      {node}
    </div>
  );

  // ---- header meta ----
  const det = detectSoftware({
    consoleLines: [],
    pingVersion: null,
    jar: null,
    eggName: s.egg?.name ?? null,
  });
  const exportSettings = async () => {
    const data = {
      exported: new Date().toISOString(),
      server: { name: s.name, description: s.description, timezone: s.timezone },
      software: { egg: s.egg?.name, image: s.image, startup: s.startup },
      variables: Object.fromEntries(
        (vars.data ?? []).filter((v) => !v.is_secret).map((v) => [v.env_variable, v.value]),
      ),
      automation: { auto_start_behavior: s.auto_start_behavior, auto_kill: s.auto_kill },
      trash: s.trash.custom
        ? { retention: s.trash.retention, usage_threshold: s.trash.usage_threshold }
        : 'default',
      ports: (allocs.data ?? []).map((a) => ({
        port: a.port,
        primary: a.is_primary,
        notes: a.notes ?? null,
      })),
    };
    await platform().saveFile(
      `${s.name.replace(/[^\w.-]+/g, '-')}-settings.json`,
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
  };

  return (
    <SaveCtx.Provider value={ctx}>
      <div className="fm2">
        <div className="fm2-h">
          <div className="grow">
            <h2>Settings</h2>
            <div className="meta">
              <span>
                <Icon name="box" size={13} />
                {s.name}
              </span>
              {det.name ? (
                <>
                  <span>·</span>
                  <span>{det.name}</span>
                </>
              ) : null}
              <span>·</span>
              <span>{s.node_name}</span>
              <span>·</span>
              <span>ID {s.uuid_short}</span>
            </div>
          </div>
          <Button
            variant="outline"
            icon="upload"
            aria-label="Export settings"
            onClick={() => void exportSettings()}
          >
            <span className="lbx">Export settings</span>
          </Button>
        </div>
        <Announcements server={s.uuid} />
        <LockBanner s={s} />
        <div className="sst">
          <div className="tvert" role="tablist" aria-orientation="vertical" aria-label="Settings sections">
            {entries.map((e, i) =>
              'group' in e ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed list; the last group has no name
                <div key={`g${i}`} className="tv-lb">
                  {e.group}
                </div>
              ) : (
                <button
                  key={e.id}
                  type="button"
                  role="tab"
                  aria-selected={cur === e.id}
                  aria-controls={`set-${e.id}`}
                  className={
                    [cur === e.id ? 'on' : '', e.danger ? 'dng' : ''].filter(Boolean).join(' ') || undefined
                  }
                  onClick={() => jump(e.id)}
                >
                  <Icon name={e.icon} size={16} />
                  {e.label}
                  {e.count ? <small>{e.count}</small> : null}
                  {e.dot ? <span className="wd" role="img" aria-label={e.dot} title={e.dot} /> : null}
                </button>
              ),
            )}
          </div>
          <div className="sst-c" ref={content}>
            {show('general', <General s={s} root={root} />)}
            {show('software', <Software s={s} vars={vars.data} />)}
            {can(s, 'startup.read') ? show('startup', <Startup s={s} vars={vars.data} />) : null}
            {show('configuration', <Configuration s={s} root={root} />)}
            {show('java', <JavaImage s={s} />)}
            {show('databases', <Databases s={s} />)}
            {show('network', <Network s={s} />)}
            {showAttachSection(mounts.data) ? show('mounts', <Attachables s={s} kind="mounts" />) : null}
            {showAttachSection(devices.data) ? show('devices', <Attachables s={s} kind="devices" />) : null}
            {show('automation', <Automation s={s} />)}
            {show('storage', <Storage s={s} />)}
            {show('users', <Users s={s} />)}
            {cur === 'dbinstances' ? show('dbinstances', <DbInstances s={s} />) : null}
            {cur === 'tunnel' ? show('tunnel', <TunnelSection s={s} />) : null}
            {show('danger', <Danger s={s} multi={multi} />)}
            {labels.length ? (
              <div className="savebar" role="region" aria-label="Unsaved changes">
                <span className="grow">
                  <span className="dot" />
                  Unsaved changes · {labels.join(', ')}
                  {restart ? ' · needs a restart' : ''}
                </span>
                <Button variant="ghost" onClick={discard} disabled={saving}>
                  Discard
                </Button>
                <Button variant="primary" busy={saving} onClick={() => void save()}>
                  Save
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </SaveCtx.Provider>
  );
}
