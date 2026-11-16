// Server settings (design system ServerSettings): one long page of cards with a sticky section index (`.tvert`),
// and one save bar for every unsaved field (`.savebar`). Lists (databases, ports, users) act right away; fields
// wait for Save. Each section reads and writes stock Calagopus routes; see the section files for the list.
import type { ApiServer } from '@h0/core/api/types';
import { detectSoftware } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { Button, Icon, type IconName, toast } from '@h0/ds';
import { useParams } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameRoot, useServer } from '@/features/server/queries';
import { LockBanner } from '@/features/server/ServerLayout';
import { Announcements } from '@/shell/Announcements';
import { type Pending, SaveCtx } from './kit';
import { Automation, Danger, Storage, Users, useSubusers } from './sectionsBehaviour';
import { Databases, Mounts, Network, useAllocations, useDatabases, useMounts } from './sectionsResources';
import { Configuration, General, JavaImage, Software, Startup, useVariables } from './sectionsServer';

export function SettingsPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="fm2" aria-busy="true" />;
  return <Settings s={server.data} />;
}

type Entry =
  | { id: string; label: string; icon: IconName; count?: number; danger?: boolean }
  | { group: string };

function Settings({ s }: { s: ApiServer }) {
  const { root, multi } = useGameRoot(s);
  const vars = useVariables(s);
  const dbs = useDatabases(s);
  const allocs = useAllocations(s);
  const mounts = useMounts(s);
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

  // ---- section index with scroll spy ----
  const entries: Entry[] = [
    { group: 'Server' },
    { id: 'general', label: 'General', icon: 'gear' },
    { id: 'software', label: 'Software', icon: 'box' },
    { id: 'startup', label: 'Startup', icon: 'play' },
    { id: 'configuration', label: 'Configuration', icon: 'file' },
    { group: 'Resources' },
    { id: 'java', label: 'Java & image', icon: 'gauge' },
    { id: 'databases', label: 'Databases', icon: 'layers', count: dbs.data?.length },
    { id: 'network', label: 'Network & firewall', icon: 'plug', count: allocs.data?.length },
    { id: 'mounts', label: 'Mounts', icon: 'folder', count: mounts.data?.length },
    { group: 'Behaviour' },
    { id: 'automation', label: 'Automation', icon: 'clock' },
    { id: 'storage', label: 'Storage & trash', icon: 'archive' },
    { id: 'users', label: 'Users', icon: 'users', count: subs.data?.length },
    { group: '' },
    { id: 'danger', label: 'Danger zone', icon: 'trash', danger: true },
  ];
  const [on, setOn] = useState('general');
  const content = useRef<HTMLDivElement>(null);
  const jumping = useRef(0);
  useEffect(() => {
    const box = content.current;
    if (!box || typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es)
          seen.set(
            e.target.id.replace(/^set-/, ''),
            e.isIntersecting ? e.boundingClientRect.top : Number.POSITIVE_INFINITY,
          );
        if (Date.now() < jumping.current) return;
        const top = [...seen.entries()]
          .filter(([, t]) => t !== Number.POSITIVE_INFINITY)
          .sort((a, b) => a[1] - b[1])[0];
        if (top) setOn(top[0]);
      },
      { rootMargin: '-10% 0px -60% 0px' },
    );
    for (const sec of box.querySelectorAll('section[id^="set-"]')) io.observe(sec);
    return () => io.disconnect();
  }, []);
  const jump = (sid: string) => {
    setOn(sid);
    jumping.current = Date.now() + 800;
    const el = document.getElementById(`set-${sid}`);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    el?.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  };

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
                  aria-selected={on === e.id}
                  aria-controls={`set-${e.id}`}
                  className={
                    [on === e.id ? 'on' : '', e.danger ? 'dng' : ''].filter(Boolean).join(' ') || undefined
                  }
                  onClick={() => jump(e.id)}
                >
                  <Icon name={e.icon} size={16} />
                  {e.label}
                  {e.count ? <small>{e.count}</small> : null}
                </button>
              ),
            )}
          </div>
          <div className="sst-c" ref={content}>
            <General s={s} root={root} />
            <Software s={s} root={root} vars={vars.data} />
            {can(s, 'startup.read') ? <Startup s={s} vars={vars.data} /> : null}
            <Configuration s={s} root={root} />
            <JavaImage s={s} />
            <Databases s={s} />
            <Network s={s} />
            <Mounts s={s} />
            <Automation s={s} />
            <Storage s={s} />
            <Users s={s} />
            <Danger s={s} multi={multi} />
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
