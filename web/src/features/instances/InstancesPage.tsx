// Instances (design system Instances): several installs in one server, one running at a time. Only servers on the
// H0rizon egg (startup `sh .h0/boot.sh`) have them; flows in ./api.ts, model in @h0/core/instances.
import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import {
  freeSlug,
  type Instance,
  type InstanceState,
  instanceHue,
  instanceState,
  javaImage,
  memoryNeedMiB,
  memoryWarning,
  ROOT,
  softwareLabel,
} from '@h0/core/instances';
import { isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Button,
  CheckField,
  Chip,
  ConfirmDialog,
  Dot,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  RichDialog,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useMinecraftStatus } from '@/api/h0rizon';
import { useAccount } from '@/api/queries';
import { fileListQuery } from '@/features/files/queries';
import { PublishWizard } from '@/features/market/PublishWizard';
import { useServer } from '@/features/server/queries';
import { LockBanner, useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { Announcements } from '@/shell/Announcements';
import {
  activateInstance,
  backupInstance,
  deleteInstance,
  duplicateInstance,
  instancesKey,
  reinstallInstance,
  renameInstance,
  useInstanceSizes,
  useInstances,
} from './api';
import { InstanceWizard } from './InstanceWizard';

const MiB = 1024 * 1024;
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error)?.message ?? String(e), tone: 'error' });
const nameOf = (i: Instance) => i.meta?.name || i.slug;
const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—';

export function InstancesPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="fm2" aria-busy="true" />;
  return <Instances s={server.data} />;
}

/** What each instance folder holds: worlds (folders with a level.dat-style name), plugin or mod jars. */
function useCounts(id: string, slug: string, enabled: boolean) {
  const base = `${ROOT}/${slug}`;
  const top = useQuery({ ...fileListQuery(id, base), enabled });
  const names = new Set((top.data?.entries ?? []).filter((e) => !e.file).map((e) => e.name));
  const sub = names.has('plugins') ? 'plugins' : names.has('mods') ? 'mods' : null;
  const jars = useQuery({ ...fileListQuery(id, `${base}/${sub ?? 'plugins'}`), enabled: enabled && !!sub });
  const worlds = [...names].filter(
    (n) => /^world/.test(n) || n.endsWith('_nether') || n.endsWith('_the_end'),
  ).length;
  return {
    worlds: top.data ? worlds : null,
    kind: sub === 'mods' ? 'Mods' : sub === 'plugins' ? 'Plugins' : null,
    jars: jars.data
      ? jars.data.entries.filter((e) => e.file && /\.jar$/i.test(e.name)).length
      : sub
        ? null
        : 0,
  };
}

function Instances({ s }: { s: ApiServer }) {
  const account = useAccount();
  const id = s.uuid_short;
  const qc = useQueryClient();
  const multi = isMultiInstance(s);
  const installing = s.status === 'installing';
  const list = useInstances(id, multi && can(s, 'files.read-content'), installing);
  const sizes = useInstanceSizes(id, multi && can(s, 'files.read'));
  const store = useServerStore();
  const power = useConsole(store, (x) => x.power);
  const mc = useMinecraftStatus(id, true);
  const search = useSearch({ strict: false }) as { preset?: string; modpack?: string };
  const nav = useNavigate();
  const [wizard, setWizard] = useState(!!search.preset || !!search.modpack);
  const [sw, setSw] = useState<Instance | null>(null);
  const [rename, setRename] = useState<Instance | null>(null);
  const [del, setDel] = useState<Instance | null>(null);
  const [dup, setDup] = useState<Instance | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id] });

  if (!multi)
    return (
      <div className="fm2">
        <div className="fm2-h">
          <div className="grow">
            <h2>Instances</h2>
          </div>
        </div>
        <EmptyState icon="layers" title="This server runs one setup">
          Instances let one server hold several installs (say, a Paper survival world and a Fabric test world)
          and run one at a time. An admin can unlock them by moving the server to H0rizon.
        </EmptyState>
      </div>
    );

  const data = list.data;
  const items = data?.items ?? [];
  const slugs = items.map((i) => i.slug);
  const ctx = { active: data?.active ?? null, queued: data?.queued ?? null, serverInstalling: installing };
  const active = items.find((i) => i.slug === data?.active) ?? null;
  const others = items.filter((i) => i !== active);
  const limit = s.limits.disk * MiB;
  const used = Object.values(sizes.data ?? {}).reduce((a, b) => a + b, 0);
  const canWrite = can(s, 'files.create') && can(s, 'settings.install');
  const canSwitch = can(s, 'files.create') && can(s, 'control.start') && can(s, 'control.stop');
  const running = power === 'running' || power === 'starting';

  const doSwitch = async (target: Instance, backup: boolean) => {
    setSw(null);
    setBusy(target.slug);
    try {
      await activateInstance(id, {
        slug: target.slug,
        all: slugs,
        current: active?.slug ?? null,
        currentName: active ? nameOf(active) : '',
        java: target.meta?.java,
        currentImage: s.image,
        images: Object.values(s.egg?.docker_images ?? {}),
        canImage: can(s, 'startup.docker-image'),
        backup: backup && can(s, 'backups.create'),
        start: true,
        onStep: (t) => toast({ title: t, tone: 'working' }),
        by: account.data?.username,
      });
      toast({ title: `Switched to ${nameOf(target)}`, description: 'It’s starting now.', tone: 'ok' });
    } catch (e) {
      fail('Couldn’t switch')(e);
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const menu = (i: Instance, st: InstanceState): MenuEntry[] => [
    ...(can(s, 'files.create') && i.meta
      ? [{ label: 'Rename…', icon: 'edit', onSelect: () => setRename(i) } as MenuEntry]
      : []),
    ...(can(s, 'files.create') && i.meta?.installed && !(st === 'active' && running)
      ? [{ label: 'Duplicate…', icon: 'copy', onSelect: () => setDup(i) } as MenuEntry]
      : []),
    ...(can(s, 'backups.create')
      ? [
          {
            label: 'Back up this instance',
            icon: 'archive',
            onSelect: () =>
              void backupInstance(id, i.slug, slugs, nameOf(i)).then(
                () =>
                  toast({
                    title: 'Backup started',
                    description: 'Find it under Files › Backups.',
                    tone: 'working',
                  }),
                fail('Couldn’t start the backup'),
              ),
          } as MenuEntry,
        ]
      : []),
    ...(canWrite && (st === 'not-installed' || st === 'queued' || st === 'ready')
      ? [
          {
            label: st === 'ready' ? 'Reinstall software' : 'Install again',
            icon: 'refresh',
            disabled: !i.meta,
            onSelect: () =>
              i.meta &&
              void reinstallInstance(id, {
                slug: i.slug,
                software: i.meta.software,
                version: i.meta.version,
                // never offered on the running instance: nothing to stop or start
                active: false,
                start: false,
                currentImage: s.image,
                images: Object.values(s.egg?.docker_images ?? {}),
                canImage: can(s, 'startup.docker-image'),
                onStep: (t) => toast({ title: t, tone: 'working' }),
              }).then(() => {
                toast({ title: `${nameOf(i)} is reinstalled`, tone: 'ok' });
                return refresh();
              }, fail('Couldn’t reinstall')),
          } as MenuEntry,
        ]
      : []),
    ...(can(s, 'files.delete') && st !== 'active' && st !== 'installing'
      ? [
          { kind: 'separator' } as MenuEntry,
          { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => setDel(i) } as MenuEntry,
        ]
      : []),
  ];

  return (
    <div className="fm2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Instances</h2>
          <div className="meta">
            <span>
              <Icon name="box" size={13} />
              {s.name}
            </span>
            <span>·</span>
            <span>
              {items.length} {items.length === 1 ? 'instance' : 'instances'}, one runs at a time
            </span>
            {limit ? (
              <>
                <span>·</span>
                <span>
                  {bytes(used)} of {bytes(limit)}
                </span>
              </>
            ) : null}
          </div>
        </div>
        <Button
          variant="outline"
          icon="upload"
          aria-label="Import"
          disabled
          title="Importing a zip comes with Marketplace presets"
        >
          <span className="lbx">Import</span>
        </Button>
        {canWrite ? (
          <Button variant="primary" icon="plus" onClick={() => setWizard(true)}>
            New instance
          </Button>
        ) : null}
      </div>
      <Announcements server={s.uuid} />
      <LockBanner s={s} />
      <div className="pg3-two">
        <div>
          {list.isPending ? (
            <Skeleton w="100%" h={120} />
          ) : active ? (
            <ActiveCard
              s={s}
              i={active}
              size={sizes.data?.[active.slug]}
              players={mc.data?.reachable ? (mc.data.players_online ?? 0) : null}
              running={running}
              menu={menu(active, 'active')}
            />
          ) : (
            <EmptyState icon="layers" title={items.length ? 'No instance is active' : 'No instances yet'}>
              {items.length
                ? 'Switch to one below to run it.'
                : 'Create the first instance: pick the software and version, and it installs into its own folder.'}
            </EmptyState>
          )}
          <div className="hm-sec">
            <h3>Other instances</h3>
            <span className="hint">Switching stops the server for about 20 s</span>
          </div>
          <div className="ins-g">
            {others.map((i) => {
              const st = instanceState(i, ctx);
              return (
                <OtherCard
                  key={i.slug}
                  s={s}
                  i={i}
                  st={st}
                  size={sizes.data?.[i.slug]}
                  busy={busy === i.slug}
                  canSwitch={canSwitch && !busy && !installing}
                  onSwitch={() => setSw(i)}
                  menu={menu(i, st)}
                />
              );
            })}
            {canWrite ? (
              <button type="button" className="ins-c add" onClick={() => setWizard(true)}>
                <span className="ic">
                  <Icon name="plus" size={18} />
                </span>
                <b>New instance</b>
                <small>Blank, with your pick of software and version</small>
              </button>
            ) : null}
          </div>
        </div>
        <div>
          <div className="side-h">
            <h3>How switching works</h3>
          </div>
          <div className="kvl">
            <ol className="ins-steps">
              <li>
                <span>
                  The server stops and saves
                  <small>Players are disconnected; worlds are saved first.</small>
                </span>
              </li>
              <li>
                <span>
                  A backup of the current instance
                  <small>If Back up first is on.</small>
                </span>
              </li>
              <li>
                <span>
                  The folder is swapped
                  <small>Each instance keeps its own worlds and plugins.</small>
                </span>
              </li>
              <li>
                <span>
                  The new instance starts
                  <small>Same address, same players list.</small>
                </span>
              </li>
            </ol>
          </div>
          <div className="side-h">
            <h3>Storage</h3>
          </div>
          <StorageCard items={items} sizes={sizes.data} used={used} limit={limit} />
          <div className="side-h">
            <h3>Switch history</h3>
            <Link to="/servers/$id/activity" params={{ id }}>
              Activity
            </Link>
          </div>
          <History items={items} active={data?.active ?? null} />
        </div>
      </div>

      <InstanceWizard
        s={s}
        open={wizard}
        preset={search.preset}
        modpack={search.modpack}
        onClose={() => {
          setWizard(false);
          if (search.preset || search.modpack) void nav({ to: '.', search: {} as never, replace: true });
        }}
        items={items}
        active={active}
        running={running}
        onDone={refresh}
      />
      <SwitchDialog
        s={s}
        target={sw}
        active={active}
        players={mc.data?.players_online ?? null}
        onClose={() => setSw(null)}
        onSwitch={doSwitch}
      />
      <NameDialog
        title={rename ? `Rename ${nameOf(rename)}` : ''}
        open={!!rename}
        initial={rename ? nameOf(rename) : ''}
        label="Save name"
        onClose={() => setRename(null)}
        onSave={async (name) => {
          const i = rename;
          setRename(null);
          if (!i) return;
          try {
            await renameInstance(id, i.slug, name);
            toast({ title: 'Renamed', tone: 'ok' });
            await qc.invalidateQueries({ queryKey: instancesKey(id) });
          } catch (e) {
            fail('Couldn’t rename')(e);
          }
        }}
      />
      <NameDialog
        title={dup ? `Duplicate ${nameOf(dup)}` : ''}
        open={!!dup}
        initial={dup ? `${nameOf(dup)} copy` : ''}
        label="Duplicate"
        hint={
          dup
            ? `Copies instances/${dup.slug} with its worlds, plugins and configs. Big folders take a while.`
            : ''
        }
        onClose={() => setDup(null)}
        onSave={async (name) => {
          const i = dup;
          setDup(null);
          if (!i) return;
          const to = freeSlug(name, slugs);
          if (!to) return fail('Pick another name')(new Error('It doesn’t make a valid folder name.'));
          setBusy(i.slug);
          toast({ title: `Copying ${nameOf(i)}…`, tone: 'working' });
          try {
            await duplicateInstance(id, i.slug, to, name);
            toast({ title: `${name} is ready`, tone: 'ok' });
          } catch (e) {
            fail('Couldn’t duplicate')(e);
          } finally {
            setBusy(null);
            await qc.invalidateQueries({ queryKey: instancesKey(id) });
          }
        }}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={`Delete ${del ? nameOf(del) : ''}?`}
        description={del ? `instances/${del.slug} moves to Files › Trash, with its worlds and plugins.` : ''}
        icon="trash"
        tone="bad"
        confirmLabel="Delete instance"
        typeToConfirm={del ? nameOf(del) : undefined}
        onConfirm={async () => {
          const i = del;
          setDel(null);
          if (!i) return;
          try {
            await deleteInstance(id, i.slug, data?.queued === i.slug);
            toast({ title: `${nameOf(i)} deleted`, description: 'It’s in the trash for now.', tone: 'ok' });
          } catch (e) {
            fail('Couldn’t delete')(e);
          } finally {
            await qc.invalidateQueries({ queryKey: ['server', id] });
          }
        }}
      />
    </div>
  );
}

const KIND_ICON: Record<string, 'layers' | 'box' | 'spark'> = {
  paper: 'layers',
  purpur: 'layers',
  fabric: 'box',
  vanilla: 'spark',
};

function Art({
  slug,
  size = 30,
  hero,
  software,
}: {
  slug: string;
  size?: 20 | 30;
  hero?: boolean;
  software?: string;
}) {
  return (
    <span className="ins-art" style={{ '--h': instanceHue(slug) } as React.CSSProperties} aria-hidden="true">
      <Icon name={hero ? 'globe' : (KIND_ICON[software ?? ''] ?? 'layers')} size={size} />
    </span>
  );
}

function ActiveCard({
  s,
  i,
  size,
  players,
  running,
  menu,
}: {
  s: ApiServer;
  i: Instance;
  size?: number;
  players: number | null;
  running: boolean;
  menu: MenuEntry[];
}) {
  const id = s.uuid_short;
  const [pub, setPub] = useState(false);
  const c = useCounts(id, i.slug, can(s, 'files.read'));
  const m = i.meta;
  return (
    <article className="ins-act">
      <Art slug={i.slug} hero />
      <div style={{ minWidth: 0 }}>
        <h3>
          {nameOf(i)}
          <Chip>
            <Dot tone={running ? 'running' : 'idle'} />
            {running ? 'Active · Running' : 'Active · Stopped'}
          </Chip>
        </h3>
        <div className="sub">
          {m ? `${softwareLabel(m.software)} ${m.version}` : 'Unknown software'}
          {m?.build ? ` · build ${m.build}` : ''}
          {m?.java ? ` · Java ${m.java}` : ''} · <code className="mono">{`${ROOT}/${i.slug}`}</code>
        </div>
        <div className="ins-figs">
          <div>
            <small>Worlds</small>
            <b>{c.worlds ?? '—'}</b>
          </div>
          {c.kind ? (
            <div>
              <small>{c.kind}</small>
              <b>{c.jars ?? '—'}</b>
            </div>
          ) : null}
          <div>
            <small>Size</small>
            <b>{size != null ? bytes(size) : '—'}</b>
          </div>
          <div>
            <small>Players now</small>
            <b>{players ?? '—'}</b>
          </div>
          <div>
            <small>Active since</small>
            <b>{day(m?.activated ?? m?.installed)}</b>
          </div>
        </div>
      </div>
      <div className="acts2">
        <Link
          className="pbtn ol"
          to="/servers/$id/files"
          params={{ id }}
          search={{ path: `${ROOT}/${i.slug}` }}
        >
          <Icon name="folder" size={14} />
          Files
        </Link>
        <Button variant="outline" icon="layers" onClick={() => setPub(true)}>
          Export as preset
        </Button>
        <PublishWizard
          open={pub}
          onClose={() => setPub(false)}
          source={{
            server: id,
            serverName: s.name,
            instance: i.slug,
            software: m?.software ? softwareLabel(m.software) : null,
            version: m?.version ?? null,
          }}
        />
        {menu.length ? (
          <Menu trigger={<IconButton icon="dots" label={`More for ${nameOf(i)}`} />} items={menu} />
        ) : null}
      </div>
    </article>
  );
}

const STATE_CAP: Record<InstanceState, string> = {
  active: 'Active',
  ready: 'Ready',
  installing: 'Installing…',
  queued: 'Install queued',
  'not-installed': 'Not installed',
  broken: 'No instance.json',
};

function OtherCard({
  s,
  i,
  st,
  size,
  busy,
  canSwitch,
  onSwitch,
  menu,
}: {
  s: ApiServer;
  i: Instance;
  st: InstanceState;
  size?: number;
  busy: boolean;
  canSwitch: boolean;
  onSwitch: () => void;
  menu: MenuEntry[];
}) {
  const c = useCounts(s.uuid_short, i.slug, can(s, 'files.read') && st !== 'broken');
  const m = i.meta;
  const images = Object.values(s.egg?.docker_images ?? {});
  const javaOk = !m?.java || images.includes(javaImage(m.java)) || javaImage(m.java) === s.image;
  const why = st !== 'ready' ? STATE_CAP[st] : !javaOk ? `Needs Java ${m?.java}, not offered here` : null;
  // a rule-of-thumb estimate, so it warns but doesn't block the switch (DESIGN_GAPS deliberate fix)
  const mem =
    m && st === 'ready'
      ? memoryWarning(memoryNeedMiB(m.software, m.version, c.jars ?? 0), s.limits.memory)
      : null;
  return (
    <article className="ins-c">
      <div className="hd">
        <Art slug={i.slug} size={20} software={i.meta?.software} />
        <div className="grow" style={{ minWidth: 0 }}>
          <b>{nameOf(i)}</b>
          <small>
            {m ? `${softwareLabel(m.software)} ${m.version}` : `instances/${i.slug}`}
            {m?.origin ? ` · ${m.origin}` : ''}
          </small>
        </div>
        {menu.length ? (
          <Menu trigger={<IconButton icon="dots" label={`More for ${nameOf(i)}`} />} items={menu} />
        ) : null}
      </div>
      <dl>
        <div>
          <dt>{c.kind ?? 'Worlds'}</dt>
          <dd>{(c.kind ? c.jars : c.worlds) ?? '—'}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{size != null ? bytes(size) : '—'}</dd>
        </div>
        <div>
          <dt>Last ran</dt>
          <dd>{m?.activated ? ago(m.activated) : 'Never'}</dd>
        </div>
      </dl>
      <div className="ft3">
        <span className="cap">
          {!why && mem ? (
            <span
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              title="An estimate from the software and how many mods or plugins it has. It may run, just slowly."
            >
              <Dot tone="starting" />
              {mem}
            </span>
          ) : why && st !== 'not-installed' && st !== 'broken' && st !== 'queued' && st !== 'installing' ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Dot tone="starting" />
              {why}
            </span>
          ) : st === 'installing' || st === 'queued' ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Dot tone="starting" />
              {STATE_CAP[st]}
            </span>
          ) : (
            STATE_CAP[st]
          )}
        </span>
        <Button
          variant={why ? 'secondary' : 'accent'}
          icon="refresh"
          busy={busy}
          disabled={!!why || !canSwitch}
          onClick={onSwitch}
        >
          Switch to
        </Button>
      </div>
    </article>
  );
}

function StorageCard({
  items,
  sizes,
  used,
  limit,
}: {
  items: Instance[];
  sizes?: Record<string, number>;
  used: number;
  limit: number;
}) {
  const parts = items
    .map((i) => ({ i, size: sizes?.[i.slug] ?? 0 }))
    .sort((a, b) => b.size - a.size)
    .slice(0, 4);
  const total = Math.max(limit, used, 1);
  return (
    <div className="fm-st">
      <div className="fst-t">
        <b>{bytes(used)}</b>
        {limit ? <small>of {bytes(limit)}</small> : null}
      </div>
      <div
        className="sbar"
        role="img"
        aria-label={parts.map((p) => `${nameOf(p.i)} ${bytes(p.size)}`).join(', ') || 'No instances'}
      >
        {parts.map((p, k) => (
          <i key={p.i.slug} className={`k${k + 1}`} style={{ flex: Math.max(p.size / total, 0.005) * 100 }} />
        ))}
        <i style={{ flex: (Math.max(total - used, 0) / total) * 100 }} />
      </div>
      <ul>
        {parts.map((p, k) => (
          <li key={p.i.slug}>
            <i className={`k${k + 1}`} />
            {/* the preview's legend uses short names (first word) so name and size share one line */}
            <span title={nameOf(p.i)}>{nameOf(p.i).split(/\s+/)[0]}</span>
            <em>{bytes(p.size)}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Built from instance.json times: when each became active and when it was created. */
function History({ items, active }: { items: Instance[]; active: string | null }) {
  const ev = items
    .flatMap((i) => [
      // named switches (H0rizon writes who switched into instance.json); older files only have `activated`
      ...(i.meta?.switches?.length
        ? i.meta.switches.map((w, k) => ({
            at: w.at,
            text: `Switched to ${nameOf(i)}`,
            on: k === 0 && i.slug === active,
            sub: [w.by ? `by ${w.by}` : '', w.from ? `from ${w.from}` : ''].filter(Boolean).join(' · '),
          }))
        : i.meta?.activated
          ? [{ at: i.meta.activated, text: `Switched to ${nameOf(i)}`, on: i.slug === active }]
          : []),
      ...(i.meta?.created
        ? [{ at: i.meta.created, text: `Created ${nameOf(i)}`, on: false, sub: i.meta.origin }]
        : []),
    ])
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  return (
    <div className="kvl">
      {ev.length ? (
        ev.map((e) => (
          <div className="ev" key={`${e.at}${e.text}`}>
            <Dot tone={e.on ? 'running' : 'idle'} />
            <div className="grow">
              {e.text}
              {'sub' in e && e.sub ? <small>{e.sub}</small> : null}
            </div>
            <time dateTime={e.at}>{day(e.at)}</time>
          </div>
        ))
      ) : (
        <div className="ev">
          <div className="grow">
            Nothing yet<small>Switches and new instances show here.</small>
          </div>
        </div>
      )}
    </div>
  );
}

function SwitchDialog({
  s,
  target,
  active,
  players,
  onClose,
  onSwitch,
}: {
  s: ApiServer;
  target: Instance | null;
  active: Instance | null;
  players: number | null;
  onClose: () => void;
  onSwitch: (t: Instance, backup: boolean) => void;
}) {
  const [backup, setBackup] = useState(true);
  const a = s.allocation;
  const addr = a ? `${a.ip_alias || a.ip}${a.port === 25565 ? '' : `:${a.port}`}` : '';
  const desc = (i: Instance | null) => (i?.meta ? `${softwareLabel(i.meta.software)} ${i.meta.version}` : '');
  return (
    <RichDialog
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={`Switch to ${target ? nameOf(target) : ''}?`}
      description={
        active
          ? `${nameOf(active)} stops and ${target ? nameOf(target) : ''} starts in its place.`
          : 'It starts as the server’s instance.'
      }
      tile={target ? <Art slug={target.slug} size={20} software={target.meta?.software} /> : undefined}
      meta={
        <>
          <span>
            <Icon name="users" size={12} />
            Players are disconnected
          </span>
          <span>
            <Icon name="clock" size={12} />
            ~20 s downtime
          </span>
        </>
      }
      size="sm"
      footerStart={
        <span className="keys">
          <kbd>Esc</kbd>Cancel
        </span>
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => target && onSwitch(target, backup)}>
            Switch instance
          </Button>
        </>
      }
    >
      <dl className="sum" style={{ margin: 0 }}>
        {active ? (
          <div>
            <dt>Stops</dt>
            <dd>
              {nameOf(active)} · {desc(active)}
              {players ? ` · ${players} players` : ''}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Starts</dt>
          <dd>
            {target ? nameOf(target) : ''} · {desc(target)}
          </dd>
        </div>
        {addr ? (
          <div>
            <dt>Address</dt>
            <dd className="mono">{addr}</dd>
          </div>
        ) : null}
      </dl>
      {active && can(s, 'backups.create') ? (
        <CheckField
          title={`Back up ${nameOf(active)} first`}
          description="Only this instance’s folder; it counts toward your backups."
          checked={backup}
          onChange={setBackup}
        />
      ) : null}
    </RichDialog>
  );
}

function NameDialog({
  title,
  open,
  initial,
  label,
  hint,
  onClose,
  onSave,
}: {
  title: string;
  open: boolean;
  initial: string;
  label: string;
  hint?: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [v, setV] = useState<string | null>(null);
  const val = v ?? initial;
  const ok = val.trim().length > 0 && val.trim().length <= 64;
  const close = () => {
    setV(null);
    onClose();
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title={title}
      icon="edit"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!ok}
            onClick={() => {
              setV(null);
              onSave(val.trim());
            }}
          >
            {label}
          </Button>
        </>
      }
    >
      <Field label="Instance name" hint={hint ?? 'Shown in the switcher and on the Instances page.'}>
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={val}
            maxLength={64}
            onChange={(e) => setV(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}
