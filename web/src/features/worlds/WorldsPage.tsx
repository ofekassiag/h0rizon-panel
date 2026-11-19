// Worlds (design system Worlds): the default world with a map of what is generated, dimension tabs with sizes,
// facts from level.dat (seed, difficulty, game mode, version), actions (download, back up, full map, reset a
// dimension), the other worlds you can load, a new-world dialog and game rules. Worlds are folders under the game
// root that hold a `region` folder; level.dat is gzipped NBT read with @h0/core/minecraft/nbt. The map draws one cell
// per region file (512×512 blocks) inside the border, with the spawn and online players' positions
// (playerdata/<uuid>.dat); the regions nearest the spawn get real terrain read from their region files (terrain.ts,
// M7), the rest keep a flat colour until "Draw more". Pre-generation (Pregen.tsx) runs Chunky from the console. Server settings change through server.properties (level-name, level-seed, level-type).
import { parseAnsi } from '@h0/core/ansi';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { chunkyState, pregenArea } from '@h0/core/extras';
import { bytes } from '@h0/core/format';
import { at } from '@h0/core/minecraft/gameRoot';
import type { Nbt } from '@h0/core/minecraft/nbt';
import { parseProperties, serializeProperties, toRecord } from '@h0/core/minecraft/properties';
import {
  dimensionDirs,
  hasBorder,
  mapFrame,
  parseWorldMarker,
  RULES,
  regionsOf,
  WORLD_MARKER,
  WORLD_MARKER_DIR,
  type WorldInfo,
  worldInfo,
} from '@h0/core/minecraft/world';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { ago } from '@h0/core/time';
import { uploadFile } from '@h0/core/upload';
import {
  Button,
  CheckField,
  ConfirmDialog,
  EmptyState,
  Field,
  Head,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Segmented,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useMinecraftStatus } from '@/api/h0rizon';
import { fileListQuery, files, listAll, uploadTransport } from '@/features/files/queries';
import { readText, useGameRoot, useServer, writeText } from '@/features/server/queries';
import { LockBanner, useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { Announcements } from '@/shell/Announcements';
import { markImported, readNbt, writeRulesOffline } from './levelDat';
import { Pregen } from './Pregen';
import { BATCH, MAX_REGIONS, pickRegions, type RegionFile, useTerrain } from './terrain';

type Dim = 'overworld' | 'nether' | 'end';
const DIMS: { k: Dim; label: string; icon: 'globe' | 'spark' | 'star'; mc: string }[] = [
  { k: 'overworld', label: 'Overworld', icon: 'globe', mc: 'minecraft:overworld' },
  { k: 'nether', label: 'Nether', icon: 'spark', mc: 'minecraft:the_nether' },
  { k: 'end', label: 'The End', icon: 'star', mc: 'minecraft:the_end' },
];
const TYPES = [
  { value: 'minecraft:normal', label: 'Default' },
  { value: 'minecraft:flat', label: 'Superflat' },
  { value: 'minecraft:amplified', label: 'Amplified' },
  { value: 'minecraft:large_biomes', label: 'Large biomes' },
] as const;
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });

export function WorldsPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="wdp" aria-busy="true" />;
  return <Worlds s={server.data} />;
}

function Worlds({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const { root } = useGameRoot(s);
  const home = root ?? '/';
  const store = useServerStore();
  const power = useConsole(store, (x) => x.power);
  const conn = useConsole(store, (x) => x.conn);
  const socket = useConsole(store, (x) => x.socket);
  const lines = useConsole(store, (x) => x.lines);
  const plain = useMemo(
    () =>
      lines
        .filter((l) => !l.kind)
        .slice(-400)
        .map((l) =>
          parseAnsi(l.text)
            .map((x) => x.text)
            .join(''),
        ),
    [lines],
  );
  const running = power === 'running';
  const readable = can(s, 'files.read-content') && root !== null && !s.is_suspended;
  const propsQ = useQuery({
    queryKey: ['server', id, 'files', 'mc', root, '/server.properties'],
    queryFn: async () => {
      const t = await readText(id, at(home, 'server.properties'));
      return t === null ? null : parseProperties(t);
    },
    enabled: readable,
    retry: false,
  });
  const props = propsQ.data ? toRecord(propsQ.data) : {};
  const level = props['level-name'] || 'world';
  const sizes = useQuery({
    queryKey: ['server', id, 'files', 'sizes', home, 2],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/directory-sizes', {
          params: { path: { server: id }, query: { directory: home, depth: 2 } },
        }),
      ).then((d) => d.directory_sizes),
    enabled: root !== null && can(s, 'files.read'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const top = sizes.data?.children ?? [];
  const topNames = new Set(top.map((c) => c.name));
  // a world is a top-level folder with a region folder; Paper's `<level>_nether`/`_the_end` belong to their world
  const worlds = top
    .filter((c) => c.children?.some((x) => x.name === 'region' || x.name === 'DIM-1' || x.name === 'DIM1'))
    .filter(
      (c) => !/_nether$|_the_end$/.test(c.name) || !topNames.has(c.name.replace(/_nether$|_the_end$/, '')),
    )
    .map((c) => {
      const extra = top
        .filter((x) => x.name === `${c.name}_nether` || x.name === `${c.name}_the_end`)
        .reduce((a, x) => a + x.size, 0);
      return {
        name: c.name,
        size: c.size + extra,
        marked: !!c.children?.some((x) => x.name === WORLD_MARKER_DIR),
      };
    });
  if (!worlds.some((w) => w.name === level) && propsQ.isSuccess)
    worlds.unshift({ name: level, size: 0, marked: false });
  // where an uploaded world came from: `<world>/.h0/world.json`, read only for folders that have a .h0 folder
  const sources = useQueries({
    queries: worlds.map((w) => ({
      queryKey: ['server', id, 'files', 'mc', 'marker', home, w.name],
      queryFn: async () => parseWorldMarker(await readText(id, at(home, `${w.name}/${WORLD_MARKER}`))),
      enabled: readable && w.marked,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const source = (name: string) => sources[worlds.findIndex((w) => w.name === name)]?.data?.source ?? null;
  const others = worlds.filter((w) => w.name !== level);
  const total = worlds.reduce((a, w) => a + w.size, 0);
  const infos = useQueries({
    queries: worlds.map((w) => ({
      queryKey: ['server', id, 'files', 'mc', 'level.dat', home, w.name],
      queryFn: async () => {
        const n = await readNbt(id, at(home, `${w.name}/level.dat`));
        return n ? worldInfo(n) : null;
      },
      enabled: readable,
      staleTime: 60_000,
      retry: false,
    })),
  });
  const info = (name: string) => infos[worlds.findIndex((w) => w.name === name)]?.data ?? null;
  const main = info(level);
  const [loadW, setLoadW] = useState<string | null>(null);
  const [newW, setNewW] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const live = running && conn === 'live' && can(s, 'control.console');
  const canWrite = can(s, 'files.create') && can(s, 'files.update');

  const setProps = async (values: Record<string, string>) => {
    const t = await readText(id, at(home, 'server.properties'));
    const doc = parseProperties(t ?? '');
    await writeText(id, at(home, 'server.properties'), serializeProperties(doc, values));
    await qc.invalidateQueries({ queryKey: ['server', id, 'files', 'mc'] });
  };
  const restart = async () => {
    if (!running || !can(s, 'control.restart')) return;
    await unwrap(
      api.POST('/api/client/servers/{server}/power', {
        params: { path: { server: id } },
        body: { action: 'restart' } as never,
      }),
    );
  };
  const upload = async (f: File) => {
    try {
      toast({ title: `Uploading ${f.name}…`, tone: 'working' });
      await uploadFile(uploadTransport(id), { file: f, directory: home, path: f.name });
      if (/\.(zip|tar\.gz|tgz|tar)$/i.test(f.name)) {
        const before = new Set((await listAll(id, home)).entries.map((e) => e.name));
        await files.decompress(id, home, f.name);
        // record where the world came from once its folder shows up ("Imported from event_2025.zip")
        void markImported(id, home, before, f.name)
          .then((names) => {
            if (names.length) void qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
          })
          .catch(() => {
            /* the world still works; it just shows its type instead of where it came from */
          });
        toast({
          title: `Unpacking ${f.name}`,
          description: 'The world shows under Other worlds when it’s done.',
          tone: 'working',
        });
        setTimeout(() => void qc.invalidateQueries({ queryKey: ['server', id, 'files'] }), 4000);
      }
    } catch (e) {
      fail('Couldn’t upload the world')(e);
    }
  };

  if (!can(s, 'files.read'))
    return (
      <div className="wdp">
        <EmptyState icon="lock" title="You can’t see this server’s files">
          Worlds are folders on the server; ask the owner for file access.
        </EmptyState>
      </div>
    );

  return (
    <div className="wdp">
      <div className="fm2-h">
        <div className="grow">
          <h2>Worlds</h2>
          <div className="meta">
            <span>
              <Icon name="globe" size={13} />
              {worlds.length} {worlds.length === 1 ? 'world' : 'worlds'}
            </span>
            <span>·</span>
            <span>{bytes(total)}</span>
            <span>·</span>
            <span>Default: {level}</span>
          </div>
        </div>
        {canWrite ? (
          <>
            <Button
              variant="outline"
              icon="upload"
              aria-label="Upload world"
              onClick={() => picker.current?.click()}
            >
              <span className="lbx">Upload world</span>
            </Button>
            <input
              ref={picker}
              type="file"
              accept=".zip,.tar,.tar.gz,.tgz"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void upload(f);
              }}
            />
            <Button variant="primary" icon="plus" onClick={() => setNewW(true)}>
              New world
            </Button>
          </>
        ) : null}
      </div>
      <Announcements server={s.uuid} />
      <LockBanner s={s} />
      <div className="wd-g">
        <div>
          <MainWorld
            s={s}
            home={home}
            level={level}
            info={main}
            loading={infos.some((q) => q.isPending) && readable}
            top={top}
            running={running}
            lines={plain}
          />
          <Pregen
            s={s}
            home={home}
            level={level}
            info={main}
            running={running}
            lines={plain}
            send={(c) => socket?.send('send command', c) ?? false}
          />
        </div>
        <div>
          <section>
            <div className="side-h" style={{ marginBottom: 8 }}>
              <h3>Other worlds</h3>
              <Link
                to="/servers/$id/files"
                params={{ id }}
                search={{ path: home === '/' ? undefined : home }}
              >
                Manage
              </Link>
            </div>
            <div className="wd-o">
              {others.map((w) => {
                const i = info(w.name);
                const from = source(w.name);
                return (
                  <div key={w.name}>
                    <span className="th">
                      <Thumb seed={w.name} flat={i?.type === 'Superflat'} />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <b>{w.name}</b>
                      <small>
                        {(from
                          ? [`Imported from ${from}`, bytes(w.size)]
                          : [
                              i?.type ?? 'World',
                              bytes(w.size),
                              i?.lastPlayed ? ago(new Date(i.lastPlayed).toISOString()) : null,
                            ]
                        )
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    {canWrite ? (
                      <Button variant="outline" size="sm" icon="play" onClick={() => setLoadW(w.name)}>
                        Load
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
              {canWrite ? (
                <div className="new">
                  <span className="th">
                    <Icon name="plus" size={16} />
                  </span>
                  <span>
                    <b>
                      <button type="button" className="h0-rowbtn h0-stretch" onClick={() => setNewW(true)}>
                        New world
                      </button>
                    </b>
                    <small>Pick a type, seed and generator</small>
                  </span>
                  <span />
                </div>
              ) : null}
            </div>
          </section>
          <GameRules
            s={s}
            info={main}
            live={live}
            offline={power === 'offline' && canWrite && readable && !!main}
            send={(c) => socket?.send('send command', c) ?? false}
            write={async (changes) => {
              await writeRulesOffline(id, at(home, `${level}/level.dat`), changes);
              await qc.invalidateQueries({
                queryKey: ['server', id, 'files', 'mc', 'level.dat', home, level],
              });
            }}
          />
        </div>
      </div>

      <ConfirmDialog
        open={!!loadW}
        onOpenChange={(o) => !o && setLoadW(null)}
        title={`Load ${loadW ?? ''}?`}
        description={`${running ? 'The server restarts into this world. ' : 'The server uses this world the next time it starts. '}${level} stays on disk, so you can switch back.`}
        icon="play"
        tone="warn"
        confirmLabel={running ? 'Load and restart' : 'Load'}
        onConfirm={async () => {
          const w = loadW;
          setLoadW(null);
          if (!w) return;
          try {
            await setProps({ 'level-name': w });
            await restart();
            toast({ title: `${w} is the default world`, tone: 'ok' });
          } catch (e) {
            fail('Couldn’t switch worlds')(e);
          }
        }}
      />
      <NewWorldDialog
        open={newW}
        taken={new Set(worlds.map((w) => w.name).concat([...topNames]))}
        running={running}
        onClose={() => setNewW(false)}
        onCreate={async (name, seed, type) => {
          await setProps({ 'level-name': name, 'level-seed': seed, 'level-type': type });
          await restart();
          toast({
            title: `${name} is set up`,
            description: running
              ? 'The server restarts and generates it.'
              : 'It’s generated the next time the server starts.',
            tone: 'ok',
          });
          setNewW(false);
        }}
      />
    </div>
  );
}

/* ---------------- the default world ---------------- */

function MainWorld({
  s,
  home,
  level,
  info,
  loading,
  top,
  running,
  lines,
}: {
  s: ApiServer;
  home: string;
  level: string;
  info: WorldInfo | null;
  loading: boolean;
  top: { name: string; size: number; children?: { name: string; size: number }[] }[];
  running: boolean;
  /** console lines, plain text (Chunky's progress for the lit area) */
  lines: readonly string[];
}) {
  const id = s.uuid_short;
  // the area Chunky has done, centred where Pregen starts it (the border's centre, else the spawn)
  const pg = useMemo(() => chunkyState(lines), [lines]);
  const pgBorder = info?.border && hasBorder(info.border) ? info.border : null;
  const lit =
    pg && (!pg.world || pg.world === level || pg.world === 'minecraft:overworld')
      ? pregenArea(pg, { x: pgBorder?.x ?? info?.spawn?.x ?? 0, z: pgBorder?.z ?? info?.spawn?.z ?? 0 })
      : null;
  const qc = useQueryClient();
  const [dim, setDim] = useState<Dim>('overworld');
  const [reset, setReset] = useState(false);
  const [full, setFull] = useState(false);
  const dirs = dimensionDirs(level, new Set(top.map((t) => t.name)));
  const dimSize = (k: Dim) => {
    const path = dirs[k].split('/');
    let node = top.find((t) => t.name === path[0]);
    for (const p of path.slice(1)) node = node?.children?.find((c) => c.name === p) as typeof node;
    if (!node) return null;
    if (k === 'overworld') {
      // the overworld folder holds the vanilla nether/end too
      const inner = (node.children ?? [])
        .filter((c) => c.name === 'DIM-1' || c.name === 'DIM1')
        .reduce((a, c) => a + c.size, 0);
      return node.size - inner;
    }
    return node.size;
  };
  const regions = useQuery({
    ...fileListQuery(id, at(home, `${dirs[dim]}/region`)),
    enabled: can(s, 'files.read'),
  });
  const levelDat = useQuery({
    ...fileListQuery(id, at(home, level)),
    enabled: can(s, 'files.read'),
  });
  const saved = levelDat.data?.entries.find((e) => e.name === 'level.dat')?.modified;
  const mc = useMinecraftStatus(id, running);
  const online = running && mc.data?.reachable ? (mc.data.sample ?? []) : [];
  const positions = useQueries({
    queries: online.map((p) => ({
      queryKey: ['server', id, 'files', 'mc', 'playerdata', level, p.id],
      queryFn: async () => {
        const n = await readNbt(id, at(home, `${level}/playerdata/${p.id}.dat`));
        const pos = n?.Pos as Nbt[] | undefined;
        if (!pos || pos.length < 3) return null;
        return {
          name: p.name,
          x: Number(pos[0]),
          z: Number(pos[2]),
          dim: typeof n?.Dimension === 'string' ? n.Dimension : 'minecraft:overworld',
        };
      },
      enabled: !!p.id && can(s, 'files.read-content'),
      staleTime: 30_000,
      refetchInterval: 60_000,
      retry: false,
    })),
  });
  const here = positions
    .map((q) => q.data)
    .filter((p): p is NonNullable<typeof p> => !!p && p.dim === DIMS.find((d) => d.k === dim)?.mc);
  const regs = regionsOf((regions.data?.entries ?? []).map((e) => e.name));
  const label = DIMS.find((d) => d.k === dim)?.label ?? '';
  // terrain tiles from the region files, nearest the spawn first (terrain.ts)
  const [drawN, setDrawN] = useState(BATCH);
  const regionFiles: RegionFile[] = (regions.data?.entries ?? []).flatMap((e) => {
    const m = /^r\.(-?\d+)\.(-?\d+)\.mca$/.exec(e.name);
    return m
      ? [
          {
            x: Number(m[1]),
            z: Number(m[2]),
            path: at(home, `${dirs[dim]}/region/${e.name}`),
            size: e.size,
            modified: e.modified,
          },
        ]
      : [];
  });
  const drawable = pickRegions(
    regionFiles,
    dim === 'overworld' ? (info?.spawn ?? null) : null,
    MAX_REGIONS,
  ).length;
  const picked = pickRegions(regionFiles, dim === 'overworld' ? (info?.spawn ?? null) : null, drawN);
  const terrain = useTerrain(id, picked, can(s, 'files.read-content') && !s.is_suspended);
  const backup = async () => {
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/backups', {
          params: { path: { server: id } },
          body: {
            name: `${level} · manual`,
            ignored_files: [],
            backup_group_uuid: null,
            database_instance_uuid: null,
          } as never,
        }),
      );
      toast({ title: 'Backup started', description: 'Find it under Files › Backups.', tone: 'working' });
      void qc.invalidateQueries({ queryKey: ['server', id, 'backups'] });
    } catch (e) {
      fail('Couldn’t start the backup')(e);
    }
  };
  const download = async () => {
    try {
      platform().download(await files.downloadUrl(id, home, [level], true));
    } catch (e) {
      fail('Couldn’t start the download')(e);
    }
  };
  const map = (big: boolean) => (
    <WorldMap
      dim={dim}
      label={label}
      regions={regs}
      border={info?.border ?? null}
      spawn={dim === 'overworld' ? (info?.spawn ?? null) : null}
      players={here}
      tiles={terrain.tiles}
      lit={dim === 'overworld' ? lit : null}
      loading={regions.isPending}
      big={big}
      onFull={() => setFull(true)}
    />
  );
  return (
    <section className="wd-main">
      <div className="wd-h">
        <h3>{level}</h3>
        <span className="chip">Default</span>
        <span className="chip">
          <span className={`dot ${running ? 'running' : ''}`} />
          {running ? 'Loaded' : 'Not loaded'}
        </span>
        <span className="grow" />
        {saved ? <span className="hint">Saved {ago(saved)}</span> : null}
      </div>
      <div className="tline" role="tablist" aria-label="Dimension">
        {DIMS.map((d) => {
          const sz = dimSize(d.k);
          return (
            <button
              key={d.k}
              type="button"
              role="tab"
              aria-selected={dim === d.k}
              className={dim === d.k ? 'on' : undefined}
              onClick={() => {
                setDim(d.k);
                setDrawN(BATCH);
              }}
            >
              <Icon name={d.icon} size={14} />
              {d.label}
              {sz !== null ? <small>{bytes(sz)}</small> : null}
            </button>
          );
        })}
      </div>
      {map(false)}
      <div className="wd-lg">
        <span>
          <i style={{ background: 'var(--map-gen, #5e9c39)' }} />
          Generated ({regs.length} {regs.length === 1 ? 'region' : 'regions'})
        </span>
        <span>
          <i style={{ background: 'var(--w3)' }} />
          Not generated yet
        </span>
        {regionFiles.length ? (
          <span>
            <Icon name="map" size={12} />
            {terrain.pending
              ? `Drawing terrain… ${terrain.tiles.size} of ${picked.length}`
              : `Terrain for ${terrain.tiles.size} of ${regionFiles.length} ${regionFiles.length === 1 ? 'region' : 'regions'}`}
            {!terrain.pending && drawN < drawable ? (
              <button type="button" className="h0-side-link" onClick={() => setDrawN((n) => n + BATCH)}>
                Draw more
              </button>
            ) : null}
          </span>
        ) : null}
        {info?.border && hasBorder(info.border) ? (
          <span>
            <i style={{ border: '1.5px dashed var(--text)', background: 'none' }} />
            Border · {Math.round(info.border.size).toLocaleString('en-US').replace(/,/g, ' ')} blocks
          </span>
        ) : null}
        {dim === 'overworld' && info?.spawn ? (
          <span>
            <Icon name="home" size={12} />
            Spawn
          </span>
        ) : null}
      </div>
      <div className="wd-st">
        <div>
          <small>Size</small>
          <b>{dimSize(dim) !== null ? bytes(dimSize(dim) ?? 0) : '—'}</b>
        </div>
        <div>
          <small>Seed</small>
          <b className="mono" style={{ fontSize: 12.5 }}>
            {info?.seed ? (
              <>
                <span className="h0-ell">{info.seed}</span>
                <IconButton
                  icon="copy"
                  label="Copy seed"
                  onClick={() =>
                    platform()
                      .copy(info.seed ?? '')
                      .then(() => toast({ title: 'Seed copied', tone: 'ok' }))
                  }
                />
              </>
            ) : loading ? (
              <Skeleton w={60} h={12} />
            ) : (
              '—'
            )}
          </b>
        </div>
        <div>
          <small>Difficulty</small>
          <b>{info?.hardcore ? 'Hardcore' : (info?.difficulty ?? '—')}</b>
        </div>
        <div>
          <small>Game mode</small>
          <b>{info?.gameMode ?? '—'}</b>
        </div>
        <div>
          <small>Players here</small>
          <b>{running ? here.length : '—'}</b>
        </div>
        <div>
          <small>Version</small>
          <b>{info?.version ?? '—'}</b>
        </div>
      </div>
      <div className="wd-ac">
        {can(s, 'files.read-content') ? (
          <Button variant="outline" icon="download" onClick={() => void download()}>
            Download
          </Button>
        ) : null}
        {can(s, 'backups.create') ? (
          <Button variant="outline" icon="shield" onClick={() => void backup()}>
            Back up now
          </Button>
        ) : null}
        <Button variant="outline" icon="map" onClick={() => setFull(true)}>
          Open full map
        </Button>
        <span className="grow" />
        {can(s, 'files.delete') ? (
          <Button variant="ghost" className="dng" icon="refresh" onClick={() => setReset(true)}>
            Reset {label}…
          </Button>
        ) : null}
        <Menu
          trigger={<IconButton icon="dots" label="More actions" />}
          items={[
            {
              label: 'Open the folder in Files',
              icon: 'folder',
              onSelect: () =>
                location.assign(`/servers/${id}/files?path=${encodeURIComponent(at(home, level))}`),
            },
            ...(info?.seed
              ? [
                  {
                    label: 'Copy seed',
                    icon: 'copy' as const,
                    onSelect: () => void platform().copy(info.seed ?? ''),
                  },
                ]
              : []),
          ]}
        />
      </div>
      <ResetDialog
        s={s}
        open={reset}
        onClose={() => setReset(false)}
        label={label}
        dimDir={at(home, dirs[dim])}
        level={level}
        running={running}
      />
      <RichDialog open={full} onOpenChange={setFull} title={`${level} · ${label}`} icon="map" size="xl">
        {map(true)}
      </RichDialog>
    </section>
  );
}

const MAP_GEN = ['#5e9c39', '#629f3e', '#568f35', '#4f8a33'];

function WorldMap({
  dim,
  label,
  regions,
  border,
  spawn,
  players,
  tiles,
  lit,
  loading,
  big,
  onFull,
}: {
  dim: Dim;
  label: string;
  regions: { x: number; z: number }[];
  /** terrain tiles (PNG data URLs) by "x,z" */
  tiles: Map<string, string>;
  /** the pre-generated area (Chunky), lit while the rest is dimmed */
  lit: { x: number; z: number; size: number } | null;
  border: WorldInfo['border'];
  spawn: WorldInfo['spawn'];
  players: { name: string; x: number; z: number }[];
  loading: boolean;
  big: boolean;
  onFull: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [coord, setCoord] = useState<string | null>(null);
  const base = useMemo(() => mapFrame(regions, border, spawn), [regions, border, spawn]);
  // the square frame must fit the box's height: the box is `aspect` times wider than tall
  const box = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(big ? 16 / 10 : 16 / 7);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const f = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setAspect(r.width / r.height);
    };
    f();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(f) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const size = (base.size * aspect) / zoom;
  const cx = base.minX + base.size / 2;
  const cz = base.minZ + base.size / 2;
  const f = { minX: cx - size / 2, minZ: cz - size / 2, size };
  const pct = (v: number, min: number) => `${((v - min) / f.size) * 100}%`;
  const colours =
    dim === 'nether'
      ? ['#7a2b25', '#86322a', '#6e2620', '#8f3a2d']
      : dim === 'end'
        ? ['#d9d6a0', '#cfcb92', '#e2dfab', '#c8c48a']
        : MAP_GEN;
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    // the map is wider than tall: blocks per pixel follow the width, centred vertically
    const x = f.minX + ((e.clientX - r.left) / r.width) * f.size;
    const z = cz + ((e.clientY - r.top - r.height / 2) / r.width) * f.size;
    setCoord(`x ${Math.round(x)} · z ${Math.round(z)}`);
  };
  // vertical placement uses the same scale as horizontal (square blocks), centred
  const vz = (z: number) => `calc(50% + ${((z - cz) / f.size) * 100}cqw)`;
  const vh = (h: number) => `${(h / f.size) * 100}cqw`;
  const gen = regions.length;
  return (
    <div
      ref={box}
      className={big ? 'wd-map h0-map big' : 'wd-map h0-map'}
      onPointerMove={onMove}
      onPointerLeave={() => setCoord(null)}
    >
      <div
        className="h0-map-layer"
        role="img"
        aria-label={`Map of the ${label.toLowerCase()}: ${gen} regions generated${spawn ? ', spawn marked' : ''}${players.length ? `, ${players.length} players` : ''}${border && hasBorder(border) ? `, border at ${Math.round(border.size)} blocks` : ''}`}
      >
        {regions.map((r) => (
          <span
            key={`${r.x},${r.z}`}
            className="h0-reg"
            style={{
              left: pct(r.x * 512, f.minX),
              top: vz(r.z * 512),
              width: vh(512),
              height: vh(512),
              background: colours[Math.abs(r.x * 7 + r.z * 13) % colours.length],
              ...(tiles.has(`${r.x},${r.z}`)
                ? {
                    backgroundImage: `url(${tiles.get(`${r.x},${r.z}`)})`,
                    backgroundSize: '100% 100%',
                    imageRendering: 'pixelated',
                  }
                : {}),
            }}
          />
        ))}
        {loading ? (
          <span className="h0-map-msg">Reading the map…</span>
        ) : gen === 0 ? (
          <span className="h0-map-msg">Nothing generated yet</span>
        ) : null}
        {lit ? (
          <div
            className="gen h0-gen"
            aria-hidden="true"
            style={{
              left: pct(lit.x - lit.size / 2, f.minX),
              top: vz(lit.z - lit.size / 2),
              width: vh(lit.size),
              height: vh(lit.size),
            }}
          />
        ) : null}
        {border && hasBorder(border) ? (
          <div
            className="bd"
            style={{
              left: pct(border.x - border.size / 2, f.minX),
              top: vz(border.z - border.size / 2),
              width: vh(border.size),
              height: vh(border.size),
            }}
          />
        ) : null}
        {spawn ? (
          <div className="pin sp" style={{ left: pct(spawn.x, f.minX), top: vz(spawn.z) }}>
            <span>
              <Icon name="home" size={12} />
              Spawn
            </span>
            <i />
          </div>
        ) : null}
        {players.map((p) => (
          <div key={p.name} className="pin" style={{ left: pct(p.x, f.minX), top: vz(p.z) }}>
            <span>
              <Head name={p.name} size={16} />
              {p.name}
            </span>
            <i />
          </div>
        ))}
      </div>
      <div className="tools">
        <button aria-label="Zoom in" type="button" onClick={() => setZoom((z) => Math.min(16, z * 2))}>
          <Icon name="plus" size={14} />
        </button>
        <button aria-label="Zoom out" type="button" onClick={() => setZoom((z) => Math.max(1, z / 2))}>
          <Icon name="minus" size={14} />
        </button>
        {big ? null : (
          <button aria-label="Open the full map" type="button" onClick={onFull}>
            <Icon name="map" size={14} />
          </button>
        )}
      </div>
      {coord ? <span className="coord">{coord}</span> : null}
    </div>
  );
}

/** A small deterministic thumbnail for other worlds (a picture, like the preview's; not their real terrain). */
function Thumb({ seed, flat }: { seed: string; flat: boolean }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const cells = [];
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 12; x++) {
      h = (h * 1103515245 + 12345) >>> 0;
      const v = (h >>> 16) % 100;
      const c = flat
        ? (x + y) % 2
          ? '#5d9b3a'
          : '#629f3e'
        : v < 18
          ? '#3b72b4'
          : v < 24
            ? '#d8cc8a'
            : v < 80
              ? '#5e9c39'
              : '#2f6d2a';
      cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={c} />);
    }
  return (
    <svg
      className="px"
      viewBox="0 0 12 12"
      preserveAspectRatio="none"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {cells}
    </svg>
  );
}

/* ---------------- game rules ---------------- */

function GameRules({
  s,
  info,
  live,
  offline,
  send,
  write,
}: {
  s: ApiServer;
  info: WorldInfo | null;
  /** running with a live console: rules change with /gamerule */
  live: boolean;
  /** stopped and level.dat writable: rules are written into level.dat */
  offline: boolean;
  send: (c: string) => boolean;
  write: (changes: Record<string, string>) => Promise<void>;
}) {
  const [over, setOver] = useState<Record<string, string>>({});
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const rules = { ...(info?.gameRules ?? {}), ...over };
  const keys = Object.keys(rules);
  const featured = ['keepInventory', 'doDaylightCycle', 'mobGriefing', 'doFireTick'].filter(
    (k) => k in rules,
  );
  const set = async (k: string, v: string) => {
    if (!/^[A-Za-z_]+$/.test(k) || !/^[A-Za-z0-9_.-]+$/.test(v)) return;
    if (live) {
      if (!send(`minecraft:gamerule ${k} ${v}`))
        return toast({ title: 'The console isn’t connected', tone: 'error' });
      setOver((o) => ({ ...o, [k]: v }));
      return;
    }
    if (!offline) return;
    setBusy(true);
    try {
      await write({ [k]: v });
      setOver((o) => ({ ...o, [k]: v }));
      toast({
        title: `${RULES[k]?.name ?? k} saved`,
        description: 'It applies when the server starts.',
        tone: 'ok',
      });
    } catch (e) {
      fail('Couldn’t change the rule')(e);
    } finally {
      setBusy(false);
    }
  };
  const canChange = (live || offline) && !busy;
  const hint = live
    ? 'Changes apply now, without a restart.'
    : offline
      ? 'The server is stopped: changes are saved to level.dat and apply when it starts.'
      : can(s, 'control.console')
        ? 'Start the server to change rules.'
        : 'You can’t send console commands on this server.';
  const row = (k: string) => {
    const v = rules[k] ?? '';
    const meta = RULES[k];
    const bool = v === 'true' || v === 'false';
    return (
      <div key={k} className="swr">
        <div className="grow">
          <b>{meta?.name ?? k}</b>
          <small>
            <code>{k}</code>
            {meta?.note ? ` · ${meta.note}` : ''}
          </small>
        </div>
        {bool ? (
          <Switch
            checked={v === 'true'}
            onChange={(on) => void set(k, String(on))}
            label={meta?.name ?? k}
            disabled={!canChange}
          />
        ) : (
          <input
            className="inp h0-rule-num"
            aria-label={meta?.name ?? k}
            defaultValue={v}
            disabled={!canChange}
            onBlur={(e) => e.target.value !== v && void set(k, e.target.value)}
          />
        )}
      </div>
    );
  };
  return (
    <section>
      <div className="side-h" style={{ marginBottom: 8 }}>
        <h3>Game rules</h3>
        {keys.length ? (
          <button type="button" className="h0-linkbtn" onClick={() => setAll(true)}>
            All {keys.length}
          </button>
        ) : null}
      </div>
      {featured.length ? (
        <div className="wd-gr">{featured.map(row)}</div>
      ) : (
        <EmptyState icon="gear" title={info ? 'No game rules saved yet' : 'Reading level.dat…'} small />
      )}
      <span className="hint" style={{ display: 'block', marginTop: 6 }}>
        {hint}
      </span>
      <RichDialog
        open={all}
        onOpenChange={setAll}
        title="Game rules"
        icon="gear"
        size="md"
        description={hint}
      >
        <SearchRules q={q} setQ={setQ} />
        <div className="wd-gr h0-rules-all">
          {keys
            .filter(
              (k) =>
                !q ||
                k.toLowerCase().includes(q.toLowerCase()) ||
                RULES[k]?.name.toLowerCase().includes(q.toLowerCase()),
            )
            .sort()
            .map(row)}
        </div>
      </RichDialog>
    </section>
  );
}

function SearchRules({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  return (
    <Field label="Find a rule">
      {({ id }) => (
        <Input
          id={id}
          lead="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="keepInventory"
        />
      )}
    </Field>
  );
}

/* ---------------- dialogs ---------------- */

function ResetDialog({
  s,
  open,
  onClose,
  label,
  dimDir,
  level,
  running,
}: {
  s: ApiServer;
  open: boolean;
  onClose: () => void;
  label: string;
  dimDir: string;
  level: string;
  running: boolean;
}) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const [backup, setBackup] = useState(true);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      if (running)
        throw new Error('Stop the server first: a running server would save the old chunks again.');
      if (backup && can(s, 'backups.create'))
        await unwrap(
          api.POST('/api/client/servers/{server}/backups', {
            params: { path: { server: id } },
            body: {
              name: `Before resetting ${level} ${label}`,
              ignored_files: [],
              backup_group_uuid: null,
              database_instance_uuid: null,
            } as never,
          }),
        );
      const list = await unwrap(
        api.GET('/api/client/servers/{server}/files/list', {
          params: {
            path: { server: id },
            query: { directory: dimDir, page: 1, per_page: 100, sort: 'name_asc' } as never,
          },
        }),
      );
      const names = (list.entries.data as { name: string }[])
        .map((e) => e.name)
        .filter((n) => ['region', 'entities', 'poi'].includes(n));
      if (!names.length) throw new Error('There is nothing generated to reset.');
      await files.remove(id, dimDir, names);
      toast({
        title: `${label} reset`,
        description: 'It generates again from the same seed when the server starts.',
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
      onClose();
    } catch (e) {
      fail('Couldn’t reset')(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Reset ${label}?`}
      description={`Everything built in the ${label.toLowerCase()} of ${level} goes to the Trash, and it generates again from the same seed. Player inventories and the other dimensions stay.${running ? ' Stop the server first.' : ''}`}
      icon="refresh"
      tone="bad"
      confirmLabel={`Reset ${label}`}
      typeToConfirm={level}
      busy={busy}
      onConfirm={() => void go()}
    >
      {can(s, 'backups.create') ? (
        <CheckField
          checked={backup}
          onChange={setBackup}
          title="Back up the server first"
          description="A backup you can restore under Files › Backups."
        />
      ) : null}
    </ConfirmDialog>
  );
}

function NewWorldDialog({
  open,
  taken,
  running,
  onClose,
  onCreate,
}: {
  open: boolean;
  taken: Set<string>;
  running: boolean;
  onClose: () => void;
  onCreate: (name: string, seed: string, type: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [seed, setSeed] = useState('');
  const [type, setType] = useState<(typeof TYPES)[number]['value']>('minecraft:normal');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const n = name.trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(n)) return setErr('Use 1–40 letters, numbers, - or _.');
    if (taken.has(n)) return setErr('A folder with that name already exists.');
    setBusy(true);
    try {
      await onCreate(n, seed.trim(), type);
      setName('');
      setSeed('');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="New world"
      icon="globe"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} onClick={() => void submit()}>
            {running ? 'Create and restart' : 'Create'}
          </Button>
        </>
      }
    >
      <Field label="Name" error={err ?? undefined} hint="The folder the world is saved in">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={name}
            invalid={!!err}
            placeholder="survival_2"
            onChange={(e) => {
              setName(e.target.value);
              setErr(null);
            }}
          />
        )}
      </Field>
      <Field label="Type">
        {() => (
          <Segmented
            label="Type"
            value={type}
            onChange={setType}
            options={TYPES.map((t) => ({ value: t.value, label: t.label }))}
          />
        )}
      </Field>
      <Field label="Seed" hint="Leave empty for a random one">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            mono
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}
