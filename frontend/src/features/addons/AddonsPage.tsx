import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { at, NoActiveInstance, useActiveInstanceMeta, useGameRoot } from '@/features/instances/gameRoot';
import { api, unwrap } from '@/lib/api/client';
import { useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { bytes } from '@/lib/format';
import {
  getProviders,
  HANGAR_PLATFORMS,
  installableFrom,
  type ProviderId,
  pageUrl,
  pickInstallable,
  providerVersions,
  searchProvider,
} from '@/lib/market';
import {
  type Hit,
  installable,
  KINDS,
  type Kind,
  modrinthReachable,
  pickVersion,
  projectTitles,
  projectVersions,
  requiredDeps,
  searchModrinth,
  searchUrl,
  versionsUrl,
} from '@/lib/modrinth';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { installFile } from './install';

/** Guess plugins vs mods from the egg name (Paper/Purpur/Spigot → plugins; Fabric/Forge/NeoForge/Quilt → mods). */
export function guessKind(eggName: string): { kind: Kind; loader: string | null } {
  const n = eggName.toLowerCase();
  // longest first, so "neoforge" isn't taken for "forge"
  for (const l of [...KINDS.mod.loaders].sort((a, b) => b.length - a.length))
    if (n.includes(l)) return { kind: 'mod', loader: l };
  for (const l of KINDS.plugin.loaders) if (n.includes(l)) return { kind: 'plugin', loader: null };
  return { kind: 'plugin', loader: null };
}

export function AddonsPage() {
  const { id = '' } = useParams();
  return <ServerAddons id={id} />;
}

/** The add-on browser for one server: the server's Add-ons page and the global Marketplace use it. */
export function ServerAddons({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const server = useServer(id);
  // plugins/ and mods/ sit next to the game: `/` or the active instance's folder
  const game = useGameRoot(server.data);
  const meta = useActiveInstanceMeta(server.data, game);
  if (server.isPending || game.pending || (game.instance && meta.isPending))
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  const s = server.data;
  if (!can(s, 'files.create') || !can(s, 'files.read') || !can(s, 'files.read-content'))
    return (
      <EmptyState>Installing add-ons needs permission to create and read files on this server.</EmptyState>
    );
  if (game.error) return <ErrorState error={game.error} />;
  if (!game.root) return <NoActiveInstance serverId={id} />;
  return (
    <Addons
      key={game.root}
      embedded={embedded}
      server={s}
      root={game.root}
      software={meta.data?.software ?? null}
      version={meta.data?.version ?? ''}
    />
  );
}

type Entry = { name: string; size: number; modified: string; file: boolean };

/** `.jar` files already in the add-on folder, with Remove (to trash, files.delete). */
function Installed({
  server,
  folder,
  refreshKey,
}: {
  server: ApiServer;
  folder: string;
  refreshKey: number;
}) {
  const qc = useQueryClient();
  const key = ['server', server.uuid, 'files', 'addons', folder, refreshKey];
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/list', {
          params: {
            path: { server: server.uuid },
            query: { directory: folder, page: 1, per_page: 200 } as never,
          },
        }),
      ).then((d) => (d.entries.data as Entry[]).filter((e) => e.file && /\.jar$/i.test(e.name))),
    retry: false,
  });
  const remove = async (name: string) => {
    const ok = await confirmDialog({
      title: `Remove ${name}?`,
      message: 'It goes to the server trash. Restart the server afterwards.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/files/delete', {
          params: { path: { server: server.uuid } },
          body: { root: folder, files: [name], permanent: false },
        }),
      );
      toast(`Removed ${name}`);
      void qc.invalidateQueries({ queryKey: ['server', server.uuid, 'files'] });
    } catch (e) {
      toastError((e as Error).message || 'Remove failed');
    }
  };
  if (list.isPending || list.error || !list.data?.length) return null;
  return (
    <section className="card" aria-label="Installed" style={{ marginBottom: 12 }}>
      <h3 style={{ marginTop: 0 }}>
        Installed <span className="chip">{list.data.length}</span>
      </h3>
      <div className="lst">
        {list.data.map((e) => (
          <div key={e.name} className="lr">
            <Icon name="box" size={14} />
            <span className="mono grow" style={{ minWidth: 0, wordBreak: 'break-all' }}>
              {e.name}
            </span>
            <small className="mute">
              {bytes(e.size)} · {ago(e.modified)}
            </small>
            {can(server, 'files.delete') ? (
              <button type="button" className="pbtn dng" onClick={() => void remove(e.name)}>
                Remove
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function Addons({
  embedded,
  server,
  root,
  software,
  version,
}: {
  /** inside the Marketplace page, which has its own header */
  embedded: boolean;
  server: ApiServer;
  root: string;
  /** the active instance's software, which beats the egg name for guessing plugins vs mods */
  software: string | null;
  version: string;
}) {
  const guess = guessKind(software ?? server.egg?.name ?? '');
  const [kind, setKind] = useState<Kind>(guess.kind);
  const [loader, setLoader] = useState<string>(guess.loader ?? KINDS.mod.loaders[0] ?? 'fabric');
  const [gameVersion, setGameVersion] = useState(version);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [installs, setInstalls] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  // extension v0.5 providers; null = older extension (or none): Modrinth straight from the browser, as before
  const providers = useQuery({
    queryKey: ['h0rizon', 'market', 'providers'],
    queryFn: ({ signal }) => getProviders(signal).catch(() => null),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const market = providers.data ?? null;
  const usable = (market ?? []).filter((p) => p.enabled);
  const [providerPick, setProvider] = useState<ProviderId>('modrinth');
  const provider = usable.find((p) => p.id === providerPick) ?? usable[0] ?? null;
  const providerName = provider?.name ?? 'Modrinth';
  const kindsHere = provider?.kinds ?? (Object.keys(KINDS) as Kind[]);
  const k: Kind = kindsHere.includes(kind) ? kind : (kindsHere[0] ?? 'plugin');
  const [platform, setPlatform] = useState<string>(/velocity/i.test(software ?? '') ? 'velocity' : 'paper');
  const loaders = provider?.id === 'hangar' ? [platform] : k === 'plugin' ? KINDS.plugin.loaders : [loader];

  const reach = useQuery({
    queryKey: ['modrinth', 'reachable'],
    queryFn: ({ signal }) => modrinthReachable(signal),
    staleTime: 60_000,
    enabled: providers.isSuccess && market === null,
  });
  const ready = provider ? true : market === null && reach.data === true;
  const folder = at(root, KINDS[k].folder);
  const url = searchUrl(debounced, k, loaders, gameVersion);
  const paged = useInfiniteQuery({
    queryKey: provider
      ? ['h0rizon', 'market', provider.id, debounced, k, loaders, gameVersion]
      : ['modrinth', 'search', url],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      provider
        ? searchProvider(provider.id, debounced, k, loaders, gameVersion, pageParam, signal)
        : searchModrinth(searchUrl(debounced, k, loaders, gameVersion, pageParam), signal),
    getNextPageParam: (last) =>
      last.offset + last.hits.length < last.total_hits ? last.offset + last.hits.length : undefined,
    enabled: ready,
    staleTime: 60_000,
  });
  const results = {
    isPending: paged.isPending,
    error: paged.error,
    data: paged.data ? { hits: paged.data.pages.flatMap((pg) => pg.hits) } : undefined,
  };

  const install = async (h: Hit) => {
    setBusy(h.project_id);
    try {
      const vs = provider
        ? await providerVersions(provider.id, h.project_id, k, loaders, gameVersion)
        : await projectVersions(versionsUrl(h.project_id, loaders, gameVersion));
      const v = provider ? pickInstallable(vs) : pickVersion(vs);
      if (!v) return void toastError(`No ${h.title} version matches ${gameVersion || 'these loaders'}.`);
      const pick = provider ? installableFrom(provider.id, v, providerName) : installable(v);
      if ('error' in pick) return void toastError(pick.error);
      const required = (v.dependencies ?? []).filter((d) => d.dependency_type === 'required');
      const deps: { title: string }[] =
        !provider || provider.id === 'modrinth'
          ? await projectTitles(requiredDeps(v)).catch(() => [])
          : required.map((d) => ({ title: d.name || `project ${d.project_id ?? '?'}` }));
      const algo = pick.file.hashes.sha512 ? 'SHA-512' : pick.file.hashes.sha256 ? 'SHA-256' : 'SHA-1';
      const ok = await confirmDialog({
        title: `Install ${h.title}?`,
        message: (
          <span style={{ display: 'block', textAlign: 'left' }}>
            <b>{v.name || v.version_number}</b> ({v.loaders.join(', ')} ·{' '}
            {v.game_versions.slice(-3).join(', ')})
            <br />
            <span className="mono">
              {folder}/{pick.file.filename}
            </span>{' '}
            · {bytes(pick.file.size)}
            <br />
            {deps.length ? (
              <>
                <b>Also needs:</b> {deps.map((d) => d.title).join(', ')}. Install those too if you don't have
                them.
                <br />
              </>
            ) : null}
            The server downloads it from {providerName} and the file is checked against {providerName}'s{' '}
            {algo} checksum. Restart the server to load it.
          </span>
        ),
        confirmLabel: 'Install',
      });
      if (!ok) return;
      toast(`Downloading ${pick.file.filename}…`);
      const r = await installFile(server.uuid, folder, pick.file, undefined, {
        canDelete: can(server, 'files.delete'),
        providerName,
      });
      setInstalls((n) => n + 1);
      if (r.ok) toast(`${h.title} installed and verified. Restart the server to load it.`);
      else toastError(r.reason);
    } catch (e) {
      toastError((e as Error).message || 'Install failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {embedded ? null : (
        <div className="hdr">
          <div>
            <h2>Add-ons</h2>
            <p className="mute">
              Plugins and mods from{' '}
              {usable.length > 1
                ? new Intl.ListFormat('en', { type: 'conjunction' }).format(usable.map((p) => p.name))
                : providerName}
              , downloaded by the server itself and checked against the provider's checksum.
            </p>
          </div>
        </div>
      )}
      <Installed server={server} folder={folder} refreshKey={installs} />
      {providers.isPending || (market === null && reach.isPending) ? (
        <Loading>
          <Skeleton h={120} r={14} />
        </Loading>
      ) : !ready ? (
        <div className="card ck2 wn" role="status">
          <Icon name="bulb" />
          <span>
            This panel can't reach Modrinth from your browser yet. The panel's security policy has to allow{' '}
            <code>api.modrinth.com</code> first (an administrator change). Until then, copy a download link
            from Modrinth and use <b>Files → From URL</b> in the <code>{folder}</code> folder.
          </span>
        </div>
      ) : (
        <>
          <div className="hdr" style={{ flexWrap: 'wrap' }}>
            {usable.length > 1 ? (
              <div className="seg" role="group" aria-label="Source">
                {usable.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={provider?.id === p.id ? 'on' : undefined}
                    aria-pressed={provider?.id === p.id}
                    onClick={() => setProvider(p.id)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="seg" role="group" aria-label="Type">
              {kindsHere.map((x) => (
                <button
                  key={x}
                  type="button"
                  className={k === x ? 'on' : undefined}
                  aria-pressed={k === x}
                  onClick={() => setKind(x)}
                >
                  {KINDS[x].label}
                </button>
              ))}
            </div>
            {provider?.id === 'hangar' ? (
              <Select
                aria-label="Platform"
                value={platform}
                onChange={setPlatform}
                options={HANGAR_PLATFORMS.map((x) => ({ value: x.value, label: x.label }))}
              />
            ) : null}
            {k === 'mod' ? (
              <Select
                aria-label="Mod loader"
                value={loader}
                onChange={setLoader}
                options={KINDS.mod.loaders.map((l) => ({ value: l, label: l }))}
              />
            ) : null}
            <label className="spill" style={{ width: 150 }}>
              <input
                aria-label="Minecraft version"
                placeholder="MC version, e.g. 1.21.4"
                value={gameVersion}
                onChange={(e) => setGameVersion(e.target.value.replace(/[^0-9a-z.-]/gi, ''))}
              />
            </label>
            <label className="spill grow">
              <Icon name="search" size={14} />
              <input
                aria-label={`Search ${providerName}`}
                placeholder={`Search ${KINDS[k].label.toLowerCase()}`}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          </div>
          {results.isPending ? (
            <Loading>
              <Skeleton h={200} r={14} />
            </Loading>
          ) : results.error ? (
            <p className="bad">{providerName} search failed. Try again in a moment.</p>
          ) : !results.data?.hits.length ? (
            <EmptyState>No {KINDS[k].label.toLowerCase()} found.</EmptyState>
          ) : (
            <div className="lst">
              {results.data.hits.map((h) => (
                <div key={h.project_id} className="lr">
                  {h.icon_url ? (
                    <img
                      src={h.icon_url}
                      alt=""
                      width={32}
                      height={32}
                      style={{ borderRadius: 8 }}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span
                      className="tile"
                      style={{ width: 32, height: 32, background: 'var(--w2)' }}
                      aria-hidden
                    >
                      <Icon name="box" />
                    </span>
                  )}
                  <div className="grow" style={{ minWidth: 0 }}>
                    <b>
                      <a href={pageUrl(h, k)} target="_blank" rel="noopener noreferrer">
                        {h.title}
                      </a>
                    </b>
                    <small className="mute" style={{ display: 'block' }}>
                      by {h.author} · {h.downloads.toLocaleString()} downloads
                    </small>
                    <small
                      style={{
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {h.description}
                    </small>
                  </div>
                  <button type="button" className="pbtn wh" disabled={!!busy} onClick={() => void install(h)}>
                    {busy === h.project_id ? 'Installing…' : 'Install'}
                  </button>
                </div>
              ))}
              {paged.hasNextPage ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 8 }}>
                  <button
                    type="button"
                    className="pbtn ol"
                    disabled={paged.isFetchingNextPage}
                    onClick={() => void paged.fetchNextPage()}
                  >
                    {paged.isFetchingNextPage ? 'Loading…' : 'Load more'}
                  </button>
                </div>
              ) : null}
            </div>
          )}
          <p className="cap">
            Installs go to <span className="mono">{folder}</span>. Manage or remove them in{' '}
            <Link to={`/servers/${server.uuid}/files${folder}`}>Files</Link>. {providerName} content is
            published by its authors; only install what you trust.
          </p>
        </>
      )}
    </>
  );
}
