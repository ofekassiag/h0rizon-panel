// Ctrl K "Search all" (design system CommandPalette; owner 2026-11-17: deep search and the quick look). One box finds
// servers, actions, players online, files (the current server deeply by name, the other servers by file name) and the
// marketplace, shows the highlighted result in a quick-look pane (`.cp2-p`), and switches modes with prefixes:
// `>` console (the scope chip names the server; completions from the console's command list), `@` players, `/` files.
// The admin area passes its own rows (`extra`) and keeps the single-column list.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { type Listing, searchCatalog } from '@h0/core/marketCatalog';
import { commandList, isMinecraftEgg, suggest } from '@h0/core/minecraft/commands';
import { serverTypeLabel } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import { Head, Icon, type IconName, toast } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Dialog as D } from 'radix-ui';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { mcStatusQuery } from '@/api/h0rizon';
import { CLASSIC } from '@/app/handoff';
import { readText } from '@/features/server/queries';

/** Extra rows a place adds (the admin area: servers, users, nodes, eggs, pages; AdminSearch). */
export interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon: IconName;
  /** `.tt2` type tag on the right ("Server", "User", "Page") */
  tag: string;
  /** an app route, or `href` for a page outside the app (the classic admin) */
  to?: string;
  href?: string;
}

type Scope = 'all' | 'servers' | 'actions' | 'players' | 'files' | 'market';
const TABS: [Scope, string][] = [
  ['all', 'All'],
  ['servers', 'Servers'],
  ['actions', 'Actions'],
  ['players', 'Players'],
  ['files', 'Files'],
  ['market', 'Marketplace'],
];
const GROUP_SCOPE: Record<string, Scope> = {
  Servers: 'servers',
  Actions: 'actions',
  Players: 'players',
  Files: 'files',
  Marketplace: 'market',
  Commands: 'actions',
};

type FileHit = { server: ApiServer; path: string; size: number; modified: string; directory: boolean };
type Kind = 'server' | 'action' | 'player' | 'file' | 'market' | 'page' | 'entry' | 'command';

interface Item {
  id: string;
  kind: Kind;
  group: string;
  label: string;
  sub?: string;
  icon?: IconName;
  tag?: string;
  right?: ReactNode;
  tile?: { text: string; hue: number };
  head?: string;
  server?: ApiServer;
  file?: FileHit;
  listing?: Listing & { category: 'plugin' | 'mod' };
  players?: { name: string; servers: ApiServer[] };
  /** what the quick look says for actions and pages */
  about?: string;
  run: () => void;
}

/** All words must appear (v1 rank rule). */
export function matches(label: string, q: string) {
  const l = label.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => l.includes(w));
}

/** The text with each typed word in `<mark>` (`.cp2-r mark`: bold + accent underline). */
export function Hl({ text, q }: { text: string; q: string }) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return <>{text}</>;
  const lower = text.toLowerCase();
  const marks: [number, number][] = [];
  for (const w of words) {
    const i = lower.indexOf(w);
    if (i >= 0) marks.push([i, i + w.length]);
  }
  marks.sort((a, b) => a[0] - b[0]);
  const out: ReactNode[] = [];
  let at = 0;
  for (const [a, b] of marks) {
    if (a < at) continue;
    if (a > at) out.push(text.slice(at, a));
    out.push(<mark key={a}>{text.slice(a, b)}</mark>);
    at = b;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

export function usePaletteHotkey(open: () => void, help: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.(
        'input, textarea, [contenteditable=true], [role=dialog]',
      );
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      } else if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        help();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, help]);
}

const initials = (n: string) =>
  n
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || '··';
const glob = (q: string) => `*${q.replace(/[*?[\]\\!]/g, '')}*`;
const TEXT_FILE = /\.(ya?ml|json|properties|txt|log|toml|cfg|conf|ini|md|sk|js|mcfunction|csv|xml|sh)$/i;

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function CommandPalette({
  open,
  onOpenChange,
  servers,
  current,
  extra,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  servers: ApiServer[];
  /** the server whose pages are open: its files are searched deeply and console mode starts on it */
  current?: ApiServer;
  /** replaces the default rows (the admin area brings its own groups) */
  extra?: PaletteEntry[];
}) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [scope, setScope] = useState<Scope>('all');
  const [conSrv, setConSrv] = useState<string | null>(null);
  const [hist, setHist] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  // prefixes: `>` console, `@` players, `/` files
  const mode: 'console' | 'search' = !extra && q.startsWith('>') ? 'console' : 'search';
  const prefix = !extra && (q.startsWith('@') || q.startsWith('/')) ? q[0] : '';
  const text = mode === 'console' ? q.slice(1).trimStart() : prefix ? q.slice(1) : q;
  const effScope: Scope = prefix === '@' ? 'players' : prefix === '/' ? 'files' : scope;
  const dq = useDebounced(text.trim(), 250);
  const close = () => onOpenChange(false);

  const home = current ?? servers[0];
  const others = servers
    .filter((s) => s.uuid !== home?.uuid && !s.is_suspended && can(s, 'files.read'))
    .slice(0, 4);
  const want = (s: Scope) => open && !extra && mode === 'search' && (effScope === 'all' || effScope === s);

  // players online: the extension's status ping of up to 8 servers (cached; the server pages refresh it)
  const pingable = servers.filter((s) => !s.is_suspended).slice(0, 8);
  const pings = useQueries({
    queries: pingable.map((s) => mcStatusQuery(s.uuid_short, want('players') && (!!dq || prefix === '@'))),
  });
  // files: the current server by name anywhere in its tree, the other servers by file name
  const fileQ = (s: ApiServer, max: number) => ({
    queryKey: ['palette', 'files', s.uuid_short, dq, max],
    queryFn: () =>
      unwrap(
        api.POST('/api/client/servers/{server}/files/search', {
          params: { path: { server: s.uuid_short } },
          body: {
            root: '/',
            path_filter: { include: [glob(dq)], exclude: [], case_insensitive: true },
          } as never,
        }),
      ).then((d) =>
        (d.entries as { name: string; size: number; modified: string; directory: boolean }[])
          .slice(0, max)
          .map((e) => ({
            server: s,
            path: `/${e.name.replace(/^\/+/, '')}`,
            size: e.size,
            modified: e.modified,
            directory: e.directory,
          })),
      ),
    enabled: want('files') && dq.length >= 2 && can(s, 'files.read'),
    staleTime: 30_000,
    retry: false,
  });
  const files = useQueries({
    queries: [...(home ? [fileQ(home, 8)] : []), ...others.map((s) => fileQ(s, 3))],
  });
  const market = useQueries({
    queries: (['plugin', 'mod'] as const).map((category) => ({
      queryKey: ['palette', 'market', category, dq],
      queryFn: () => searchCatalog('modrinth', { category, q: dq }),
      enabled: want('market') && dq.length >= 2,
      staleTime: 60_000,
      retry: false,
    })),
  });

  const conServer = servers.find((s) => s.uuid_short === conSrv) ?? current ?? servers[0];

  // biome-ignore lint/correctness/useExhaustiveDependencies: the query results are the inputs; close and pingable follow them
  const items = useMemo<Item[]>(() => {
    const go = (to: string, params?: Record<string, string>, search?: Record<string, string>) => () => {
      close();
      void nav({ to: to as never, params: params as never, search: search as never });
    };
    if (extra) {
      const all: Item[] = extra.map((e) => ({
        ...e,
        kind: 'entry' as const,
        run: () => {
          close();
          if (e.href) location.assign(e.href);
          else void nav({ to: e.to as never });
        },
      }));
      const hits = q.trim() ? all.filter((i) => matches(`${i.label} ${i.sub ?? ''} ${i.tag ?? ''}`, q)) : all;
      const per = new Map<string, number>();
      return hits.filter((i) => {
        const n = (per.get(i.group) ?? 0) + 1;
        per.set(i.group, n);
        return n <= (q.trim() ? 8 : 4);
      });
    }
    if (mode === 'console') {
      if (!conServer) return [];
      const sw = conServer.egg?.name;
      const list = suggest(text || '/', hist, isMinecraftEgg(sw), 40, sw);
      return list.map((c, i) => ({
        id: `cmd-${i}-${c.value}`,
        kind: 'command' as const,
        icon: (c.hint === 'From history' ? 'clock' : 'bolt') as IconName,
        group: c.hint === 'From history' ? 'From your history' : 'Commands',
        label: c.value,
        right: <span className="rt">{c.hint === 'From history' ? '' : c.hint}</span>,
        run: () => setQ(`> ${c.value}${c.value.includes(' ') ? '' : ' '}`),
      }));
    }
    const t = text.trim();
    const out: Item[] = [];
    // servers
    const srvHits = servers.filter((s) => !t || matches(`${s.name} ${s.node_name} ${s.egg?.name ?? ''}`, t));
    for (const s of srvHits.slice(0, t ? 6 : 8))
      out.push({
        id: `s-${s.uuid}`,
        kind: 'server',
        group: 'Servers',
        label: s.name,
        sub: serverTypeLabel(s.egg?.name),
        tile: { text: initials(s.name), hue: hue(s.name) },
        server: s,
        right: s.uuid === current?.uuid ? <span className="rt">This server</span> : undefined,
        run: go('/servers/$id', { id: s.uuid_short }),
      });
    // actions, verb first, only what the user may do (README)
    const actOn = t ? srvHits.slice(0, 2) : current ? [current] : [];
    for (const s of actOn) {
      const power = (action: 'start' | 'stop' | 'restart', word: string) => () => {
        close();
        void unwrap(
          api.POST('/api/client/servers/{server}/power', {
            params: { path: { server: s.uuid_short } },
            body: { action },
          }),
        ).then(
          () => toast({ title: `${word} ${s.name}…`, tone: 'working' }),
          (e) =>
            toast({
              title: `Couldn’t ${action} ${s.name}`,
              description: (e as Error).message,
              tone: 'error',
            }),
        );
      };
      const acts: [string, IconName, boolean, () => void, string][] = [
        [
          `Open the console of ${s.name}`,
          'list',
          can(s, 'control.read-console'),
          go('/servers/$id', { id: s.uuid_short }),
          'The live console and stats.',
        ],
        [
          `Restart ${s.name}`,
          'refresh',
          can(s, 'control.restart'),
          power('restart', 'Restarting'),
          'Players are disconnected; worlds are saved first.',
        ],
        [
          `Start ${s.name}`,
          'play',
          can(s, 'control.start'),
          power('start', 'Starting'),
          'Starts the server.',
        ],
        [
          `Stop ${s.name}`,
          'stop',
          can(s, 'control.stop'),
          power('stop', 'Stopping'),
          'Saves and stops the server.',
        ],
        [
          `Back up ${s.name}`,
          'archive',
          can(s, 'backups.create'),
          go('/servers/$id/files', { id: s.uuid_short }, { tab: 'backups' }),
          'Opens Backups, where Back up now makes one.',
        ],
        [
          `Browse the files of ${s.name}`,
          'folder',
          can(s, 'files.read'),
          go('/servers/$id/files', { id: s.uuid_short }),
          'Files, folders and the editor.',
        ],
        [
          `Manage players on ${s.name}`,
          'users',
          true,
          go('/servers/$id/players', { id: s.uuid_short }),
          'Online now, whitelist, operators and bans.',
        ],
        [
          `Change settings of ${s.name}`,
          'gear',
          can(s, 'settings.rename') || can(s, 'startup.read'),
          go('/servers/$id/settings', { id: s.uuid_short }),
          'Name, software, memory and more.',
        ],
      ];
      for (const [label, icon, ok, run, about] of acts)
        if (ok && (!t || matches(label, t) || srvHits.includes(s)))
          out.push({
            id: `a-${s.uuid}-${label}`,
            kind: 'action',
            group: 'Actions',
            label,
            icon,
            server: s,
            about,
            run,
          });
    }
    // console commands that match what was typed (DS: "Search … players, files, commands"): Enter puts the command
    // in console mode on the current server, where Enter again sends it
    if (t.length >= 2 && conServer && can(conServer, 'control.console')) {
      const sw = conServer.egg?.name;
      const word = t.replace(/^\//, '').toLowerCase();
      const cmds = word.includes(' ')
        ? []
        : commandList(isMinecraftEgg(sw) ? sw || 'vanilla' : sw).filter((c) => c.name.startsWith(word));
      for (const c of cmds.slice(0, 4).map((x) => ({ value: x.name, hint: x.hint }))) {
        out.push({
          id: `c-${c.value}`,
          kind: 'command',
          icon: 'bolt',
          group: 'Commands',
          label: c.value,
          server: conServer,
          about: `${c.hint ? `${c.hint}. ` : ''}Opens console mode on ${conServer.name}; Enter sends it.`,
          right: <span className="rt">Console · {conServer.name}</span>,
          run: () => {
            setConSrv(conServer.uuid_short);
            setQ(`> ${c.value}${c.value.includes(' ') ? '' : ' '}`);
          },
        });
      }
    }
    // players online
    const byName = new Map<string, ApiServer[]>();
    pings.forEach((p, i) => {
      const s = pingable[i];
      if (!s || !p.data?.reachable) return;
      for (const pl of p.data.sample ?? []) byName.set(pl.name, [...(byName.get(pl.name) ?? []), s]);
    });
    for (const [name, on] of byName)
      if (!t || name.toLowerCase().includes(t.toLowerCase()))
        out.push({
          id: `p-${name}`,
          kind: 'player',
          group: 'Players',
          label: name,
          head: name,
          players: { name, servers: on },
          right: <span className="rt">Online on {on.map((s) => s.name).join(', ')}</span>,
          run: go('/servers/$id/players', { id: on[0]?.uuid_short ?? '' }),
        });
    // files
    for (const f of files.flatMap((x) => x.data ?? []))
      out.push({
        id: `f-${f.server.uuid}-${f.path}`,
        kind: 'file',
        group: 'Files',
        label: f.path.slice(1),
        icon: f.directory ? 'folder' : 'file',
        file: f,
        right: <span className="rt">{f.server.name}</span>,
        run: go(
          '/servers/$id/files',
          { id: f.server.uuid_short },
          { path: f.directory ? f.path : f.path.replace(/\/[^/]*$/, '') || '/' },
        ),
      });
    // marketplace
    market.forEach((m, k) => {
      const category = k === 0 ? 'plugin' : 'mod';
      for (const l of (m.data?.hits ?? []).slice(0, 3))
        out.push({
          id: `m-${category}-${l.project_id}`,
          kind: 'market',
          group: 'Marketplace',
          label: l.title,
          sub: `by ${l.author}`,
          icon: category === 'plugin' ? 'plug' : 'box',
          listing: { ...l, category },
          right: <span className="rt">{category === 'plugin' ? 'Plugin' : 'Mod'}</span>,
          run: go(
            '/market/$provider/$id',
            { provider: 'modrinth', id: l.slug || l.project_id },
            { category },
          ),
        });
    });
    // pages
    const pages: [string, IconName, string, string][] = [
      ['Home', 'home', '/', 'All your servers at a glance.'],
      ['Marketplace', 'store', '/market', 'Plugins, mods, modpacks and presets.'],
      ['Account settings', 'gear', '/me', 'Profile, password, two-step, passkeys and keys.'],
      ['Account activity', 'clock', '/activity', 'What happened on your account.'],
    ];
    for (const [label, icon, to, about] of pages)
      if (!t || matches(label, t))
        out.push({ id: `pg-${to}`, kind: 'page', group: 'Pages', label, icon, about, run: go(to) });
    if (!t || matches('classic panel', t))
      out.push({
        id: 'pg-classic',
        kind: 'page',
        group: 'Pages',
        label: 'Classic panel',
        icon: 'out',
        about: 'The stock Calagopus panel, in a new page.',
        run: () => {
          close();
          location.assign(CLASSIC);
        },
      });
    return out;
  }, [servers, current, extra, q, text, mode, nav, hist, conServer, pings, files, market]);

  const counts = useMemo(() => {
    const c: Record<Scope, number> = {
      all: items.length,
      servers: 0,
      actions: 0,
      players: 0,
      files: 0,
      market: 0,
    };
    for (const i of items) {
      const sc = GROUP_SCOPE[i.group];
      if (sc) c[sc]++;
    }
    return c;
  }, [items]);
  const shown =
    extra || mode === 'console' || effScope === 'all'
      ? items
      : items.filter((i) => GROUP_SCOPE[i.group] === effScope);
  const loading =
    (want('files') && files.some((f) => f.isFetching)) ||
    (want('market') && market.some((m) => m.isFetching));

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the highlight whenever the query or scope changes
  useEffect(() => setSel(0), [q, scope]);
  useEffect(() => {
    if (!open) {
      setQ('');
      setScope('all');
      setConSrv(null);
    }
  }, [open]);
  useEffect(() => {
    document.getElementById(`h0-cp-${shown[sel]?.id}`)?.scrollIntoView({ block: 'nearest' });
  }, [sel, shown]);

  const runCommand = () => {
    const s = conServer;
    const c = text.trim().replace(/^\//, '');
    if (!s || !c) return;
    if (!can(s, 'control.console')) {
      toast({ title: 'You may not send commands to this server', tone: 'error' });
      return;
    }
    setHist((h) => [c, ...h.filter((x) => x !== c)].slice(0, 20));
    close();
    void unwrap(
      api.POST('/api/client/servers/{server}/command', {
        params: { path: { server: s.uuid_short } },
        body: { command: c },
      }),
    ).then(
      () => {
        toast({ title: `Sent to ${s.name}`, description: c, tone: 'ok' });
        void nav({ to: '/servers/$id', params: { id: s.uuid_short } });
      },
      (e) => toast({ title: 'The command wasn’t sent', description: (e as Error).message, tone: 'error' }),
    );
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(shown.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'console') runCommand();
      else shown[sel]?.run();
    } else if (e.key === 'Tab' && !extra) {
      e.preventDefault();
      if (mode === 'console') shown[sel]?.run();
      else {
        const k = TABS.findIndex(([s]) => s === scope);
        const n = (k + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length;
        setScope(TABS[n]?.[0] ?? 'all');
      }
    } else if (e.key === 'Backspace' && mode === 'console' && q.trim() === '>') {
      e.preventDefault();
      setQ('');
    }
  };

  const cur = shown[sel];
  const preview = !extra && mode === 'search';
  let last = '';
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="scrim h0-scrim" />
        <div className="h0-dlgwrap h0-cpwrap">
          <D.Content
            className={`cp2 h0-cp${preview ? ' h0-cpx' : ''}`}
            aria-describedby={undefined}
            onKeyDown={onKey}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              input.current?.focus();
            }}
          >
            <D.Title className="h0-sr">{mode === 'console' ? 'Run a console command' : 'Search'}</D.Title>
            <div className="cp2-in">
              {mode === 'console' && conServer ? (
                <>
                  <span className="scope">
                    {conServer.name}
                    <select
                      className="h0-cp-scope"
                      aria-label="Change server"
                      value={conServer.uuid_short}
                      onChange={(e) => setConSrv(e.target.value)}
                    >
                      {servers.map((s) => (
                        <option key={s.uuid} value={s.uuid_short}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <Icon name="chev" size={12} />
                  </span>
                  <span className="pfx">&gt;</span>
                </>
              ) : (
                <Icon name="search" size={18} />
              )}
              <input
                ref={input}
                className={mode === 'console' ? 'mono' : undefined}
                aria-label={extra ? 'Search everything' : mode === 'console' ? 'Command' : 'Search all'}
                role="combobox"
                aria-expanded="true"
                aria-controls="h0-cp-list"
                aria-activedescendant={cur ? `h0-cp-${cur.id}` : undefined}
                value={mode === 'console' ? text : q}
                onChange={(e) => setQ(mode === 'console' ? `> ${e.target.value}` : e.target.value)}
                placeholder={
                  extra
                    ? 'Search everything: servers, users, nodes, settings…'
                    : mode === 'console'
                      ? 'Type a command…'
                      : 'Search servers, players, files, commands, the marketplace…'
                }
                spellCheck={false}
                autoComplete="off"
              />
              {loading ? <span className="h0-cp-spin" role="status" aria-label="Searching" /> : null}
              <kbd>Esc</kbd>
            </div>
            {!extra && mode === 'search' ? (
              <div className="cp2-tabs" role="tablist" aria-label="Scopes">
                {TABS.map(([s, label]) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={effScope === s}
                    tabIndex={-1}
                    onClick={() => {
                      setScope(s);
                      if (prefix) setQ(text);
                      input.current?.focus();
                    }}
                  >
                    {label}
                    <small>{counts[s]}</small>
                  </button>
                ))}
              </div>
            ) : null}
            <div className={preview ? 'cp2-b' : 'cp2-b h0-cp1'}>
              <div className="cp2-l" role="listbox" id="h0-cp-list" aria-label="Results">
                {shown.length === 0 ? (
                  <div className="ml">
                    {loading
                      ? 'Searching…'
                      : mode === 'console'
                        ? 'No matching commands. Enter sends what you typed.'
                        : text.trim()
                          ? `No results for “${text.trim()}”`
                          : 'Nothing here yet.'}
                  </div>
                ) : null}
                {shown.map((it, i) => {
                  const head =
                    it.group !== last ? (
                      <div className="ml" role="presentation">
                        {it.group}
                      </div>
                    ) : null;
                  last = it.group;
                  return (
                    <div key={it.id} role="presentation">
                      {head}
                      <button
                        type="button"
                        id={`h0-cp-${it.id}`}
                        className="cp2-r"
                        role="option"
                        aria-selected={i === sel}
                        tabIndex={-1}
                        onMouseMove={() => setSel(i)}
                        onClick={it.run}
                      >
                        <span className="ti">
                          {it.tile ? (
                            <span
                              className="h0-cptile"
                              style={{ background: `hsl(${it.tile.hue} 50% 50% / .22)` }}
                            >
                              {it.tile.text}
                            </span>
                          ) : it.head ? (
                            <Head name={it.head} size={28} />
                          ) : it.icon ? (
                            <Icon name={it.icon} size={16} />
                          ) : null}
                        </span>
                        <span className={it.kind === 'command' ? 'tx mono' : 'tx'}>
                          <Hl text={it.label} q={it.kind === 'command' ? text : text.trim()} />
                          {it.sub ? <small>{it.sub}</small> : null}
                        </span>
                        {it.right ?? (it.tag ? <span className="tt2">{it.tag}</span> : <span />)}
                      </button>
                    </div>
                  );
                })}
              </div>
              {preview ? <QuickLook it={cur} onClose={close} /> : null}
            </div>
            {mode === 'console' && conServer ? (
              <div className="cp2-con">
                Runs in the console of {conServer.name}. Output opens in the Console.
              </div>
            ) : null}
            <div className="cp2-ft">
              {mode === 'console' ? (
                <>
                  <span>
                    <kbd>Tab</kbd>Complete
                  </span>
                  <span>
                    <kbd>Enter</kbd>Run
                  </span>
                  <span className="grow" />
                  <span>
                    <kbd>Backspace</kbd>Back to search
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <kbd>↑</kbd>
                    <kbd>↓</kbd>Move
                  </span>
                  <span>
                    <kbd>Enter</kbd>Open
                  </span>
                  {extra ? null : (
                    <span>
                      <kbd>Tab</kbd>Scope
                    </span>
                  )}
                  <span className="grow" />
                  {extra ? (
                    <span>
                      <kbd>Esc</kbd>Close
                    </span>
                  ) : (
                    <>
                      <span className="opt">
                        <kbd>&gt;</kbd>Console
                      </span>
                      <span className="opt">
                        <kbd>@</kbd>Players
                      </span>
                      <span className="opt">
                        <kbd>/</kbd>Files
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </D.Content>
        </div>
      </D.Portal>
    </D.Root>
  );
}

/** The quick look (`.cp2-p`): what the highlighted result is, before opening it. */
function QuickLook({ it, onClose }: { it: Item | undefined; onClose: () => void }) {
  const nav = useNavigate();
  const s = it?.server;
  const res = useQuery({
    queryKey: ['palette', 'resources', s?.uuid_short],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/resources', {
          params: { path: { server: s?.uuid_short ?? '' } },
        }),
      ).then(
        (d) => d.resources as { state: string; cpu_absolute: number; memory_bytes: number; uptime: number },
      ),
    enabled: it?.kind === 'server' && !!s && !s.is_suspended,
    staleTime: 15_000,
    retry: false,
  });
  const ping = useQuery({
    ...mcStatusQuery(s?.uuid_short ?? '', it?.kind === 'server' && !!s),
    staleTime: 30_000,
  });
  const f = it?.file;
  const peek = useQuery({
    queryKey: ['palette', 'peek', f?.server.uuid_short, f?.path],
    queryFn: () => readText(f?.server.uuid_short ?? '', f?.path ?? ''),
    enabled:
      !!f &&
      !f.directory &&
      f.size < 256 * 1024 &&
      TEXT_FILE.test(f.path) &&
      can(f.server, 'files.read-content'),
    staleTime: 30_000,
    retry: false,
  });
  if (!it)
    return (
      <aside className="cp2-p" aria-label="Preview">
        <span className="hint">Pick a result to see it here.</span>
      </aside>
    );
  const go = (to: string, params?: Record<string, string>, search?: Record<string, string>) => () => {
    onClose();
    void nav({ to: to as never, params: params as never, search: search as never });
  };
  if (it.kind === 'server' && s) {
    const st = res.data?.state ?? (s.is_suspended ? 'suspended' : null);
    const dot = st === 'running' ? 'running' : st === 'starting' || st === 'stopping' ? 'starting' : '';
    const up =
      res.data && st === 'running'
        ? ` · ${Math.floor(res.data.uptime / 3_600_000)} h ${Math.floor((res.data.uptime % 3_600_000) / 60_000)} m`
        : '';
    const a = s.allocation;
    return (
      <aside className="cp2-p" aria-label="Preview">
        <div className="h">
          <span className="tile" style={{ background: `hsl(${hue(s.name)} 50% 50% / .22)` }}>
            {initials(s.name)}
          </span>
          <div>
            <b>{s.name}</b>
            <span className="cn-st">
              <span className={`dot ${dot}`} />
              {st ? `${st[0]?.toUpperCase()}${st.slice(1)}${up}` : 'Checking…'}
            </span>
          </div>
        </div>
        <dl>
          <dt>Software</dt>
          <dd>{ping.data?.version ?? serverTypeLabel(s.egg?.name)}</dd>
          <dt>Players</dt>
          <dd>
            {ping.data?.reachable ? `${ping.data.players_online ?? 0} / ${ping.data.players_max ?? 0}` : '—'}
          </dd>
          <dt>Address</dt>
          <dd className="mono" style={{ fontSize: 12 }}>
            {a ? `${a.ip_alias || a.ip}:${a.port}` : '—'}
          </dd>
          <dt>Node</dt>
          <dd>{s.node_name}</dd>
          {res.data && st === 'running' ? (
            <>
              <dt>CPU now</dt>
              <dd>{Math.round(res.data.cpu_absolute)} %</dd>
              <dt>Memory</dt>
              <dd>{bytes(res.data.memory_bytes)}</dd>
            </>
          ) : null}
        </dl>
        <div className="acts">
          <button type="button" className="pbtn ol btn-sm" onClick={go('/servers/$id', { id: s.uuid_short })}>
            Console
          </button>
          <button
            type="button"
            className="pbtn ol btn-sm"
            onClick={go('/servers/$id/files', { id: s.uuid_short })}
          >
            Files
          </button>
          <button
            type="button"
            className="pbtn ol btn-sm"
            onClick={go('/servers/$id/players', { id: s.uuid_short })}
          >
            Players
          </button>
          <button
            type="button"
            className="pbtn ol btn-sm"
            onClick={go('/servers/$id/settings', { id: s.uuid_short })}
          >
            Settings
          </button>
        </div>
      </aside>
    );
  }
  if (it.kind === 'player' && it.players)
    return (
      <aside className="cp2-p" aria-label="Preview">
        <div className="h">
          <Head name={it.players.name} size={44} />
          <div>
            <b>{it.players.name}</b>
            <span className="cn-st">
              <span className="dot running" />
              Online now
            </span>
          </div>
        </div>
        <dl>
          <dt>Playing on</dt>
          <dd>{it.players.servers.map((x) => x.name).join(', ')}</dd>
        </dl>
        <div className="acts">
          {it.players.servers.slice(0, 2).map((x) => (
            <button
              key={x.uuid}
              type="button"
              className="pbtn ol btn-sm"
              onClick={go('/servers/$id/players', { id: x.uuid_short })}
            >
              Players on {x.name}
            </button>
          ))}
        </div>
      </aside>
    );
  if (it.kind === 'file' && f) {
    const folder = f.path.replace(/\/[^/]*$/, '') || '/';
    return (
      <aside className="cp2-p" aria-label="Preview">
        <div className="h">
          <span className="tile" style={{ background: 'var(--w2)' }}>
            <Icon name={f.directory ? 'folder' : 'file'} size={20} />
          </span>
          <div style={{ minWidth: 0 }}>
            <b className="h0-cp-trunc">{f.path.split('/').pop()}</b>
            <span className="hint">{f.server.name}</span>
          </div>
        </div>
        <dl>
          <dt>Folder</dt>
          <dd className="mono h0-cp-trunc" style={{ fontSize: 12 }}>
            {folder}
          </dd>
          {f.directory ? null : (
            <>
              <dt>Size</dt>
              <dd>{bytes(f.size)}</dd>
            </>
          )}
          <dt>Changed</dt>
          <dd>{ago(f.modified)}</dd>
        </dl>
        {peek.data != null ? (
          <pre className="h0-cp-peek">{peek.data.split('\n').slice(0, 14).join('\n') || ' '}</pre>
        ) : null}
        <div className="acts">
          <button
            type="button"
            className="pbtn ol btn-sm"
            onClick={go(
              '/servers/$id/files',
              { id: f.server.uuid_short },
              { path: f.directory ? f.path : folder },
            )}
          >
            {f.directory ? 'Open folder' : 'Show in folder'}
          </button>
        </div>
      </aside>
    );
  }
  if (it.kind === 'market' && it.listing) {
    const l = it.listing;
    return (
      <aside className="cp2-p" aria-label="Preview">
        <div className="h">
          <span className="tile" style={{ background: `hsl(${hue(l.title)} 50% 50% / .22)` }}>
            {l.icon_url?.startsWith('https://') ? (
              <img src={l.icon_url} alt="" width={44} height={44} style={{ borderRadius: 12 }} />
            ) : (
              <Icon name={l.category === 'plugin' ? 'plug' : 'box'} size={20} />
            )}
          </span>
          <div style={{ minWidth: 0 }}>
            <b className="h0-cp-trunc">{l.title}</b>
            <span className="hint">by {l.author}</span>
          </div>
        </div>
        <p className="h0-cp-desc">{l.description}</p>
        <dl>
          <dt>Downloads</dt>
          <dd>{l.downloads.toLocaleString('en')}</dd>
          <dt>Type</dt>
          <dd>{l.category === 'plugin' ? 'Plugin' : 'Mod'}</dd>
        </dl>
        <div className="acts">
          <button type="button" className="pbtn ol btn-sm" onClick={it.run}>
            View in the marketplace
          </button>
        </div>
      </aside>
    );
  }
  return (
    <aside className="cp2-p" aria-label="Preview">
      <div className="h">
        <span className="tile" style={{ background: 'var(--w2)' }}>
          {it.icon ? <Icon name={it.icon} size={20} /> : null}
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{it.label}</b>
          <span className="hint">
            {it.kind === 'action' ? 'Action' : it.kind === 'command' ? 'Command' : 'Page'}
          </span>
        </div>
      </div>
      {it.about ? <p className="h0-cp-desc">{it.about}</p> : null}
      <div className="acts">
        <button type="button" className="pbtn ol btn-sm" onClick={it.run}>
          {it.kind === 'action' ? 'Do it' : 'Open'}
        </button>
      </div>
    </aside>
  );
}
