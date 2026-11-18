// Marketplace › My library (`/market/library`, under the marketplace bar): everything the person's servers carry from
// the marketplace, with waiting updates and security flags, plus their marketplace history and their own presets.
// Extension routes [Verified: routes/library.rs, routes/presets.rs]: GET …/market/library, …/library/history,
// …/presets/mine. The design system names the button (MarketplaceHome `.mk3-top`) but draws no library page: built
// from `.hm-sec`, Tabs, `.igrp .irow.sm`, `.kvl .ev` and EmptyState.
import {
  getLibrary,
  getLibraryHistory,
  getMyPresets,
  httpsOnly,
  type LibraryEvent,
  type LibraryItem,
} from '@h0/core/marketCatalog';
import { hueOf } from '@h0/core/marketCompat';
import { ago } from '@h0/core/time';
import { Chip, EmptyState, Icon, Skeleton, Tabs } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useServers } from '@/api/queries';

type Tab = 'installed' | 'history' | 'presets';

const KIND: Record<string, string> = {
  plugin: 'Plugin',
  mod: 'Mod',
  datapack: 'Datapack',
  resourcepack: 'Resource pack',
  modpack: 'Modpack',
  world: 'World',
};

const ACTION: Record<string, string> = {
  install: 'Installed',
  update: 'Updated',
  remove: 'Removed',
  rollback: 'Rolled back',
  preset: 'Applied a preset',
  preset_create: 'Made a preset',
};

function eventText(e: LibraryEvent): string {
  const verb = ACTION[e.subject?.kind ?? e.action] ?? ACTION[e.action] ?? e.action.replace(/_/g, ' ');
  const items = (e.subject?.items ?? []).map((i) => i.title || i.project || i.id).filter(Boolean);
  return items.length
    ? `${verb} ${items.slice(0, 3).join(', ')}${items.length > 3 ? ` +${items.length - 3}` : ''}`
    : verb;
}

export function LibraryPage() {
  const [tab, setTab] = useState<Tab>('installed');
  const servers = useServers('', false);
  const nameOf = (uuid?: string | null) => servers.data?.find((s) => s.uuid === uuid)?.name;
  const shortOf = (uuid?: string | null) => servers.data?.find((s) => s.uuid === uuid)?.uuid_short;
  const lib = useQuery({ queryKey: ['market', 'library'], queryFn: () => getLibrary(), retry: false });
  const hist = useQuery({
    queryKey: ['market', 'library', 'history'],
    queryFn: () => getLibraryHistory(),
    enabled: tab === 'history',
    retry: false,
  });
  const mine = useQuery({
    queryKey: ['market', 'presets', 'mine'],
    queryFn: () => getMyPresets(),
    enabled: tab === 'presets',
    retry: false,
  });
  const items = lib.data ?? [];
  const updates = items.filter((i) => i.update).length;
  const flagged = items.filter((i) => i.flag).length;
  // one row per project, listing every server it's on
  const byProject = new Map<string, LibraryItem[]>();
  for (const i of items) {
    const k = `${i.provider}:${i.project_id || i.path}`;
    byProject.set(k, [...(byProject.get(k) ?? []), i]);
  }
  const rows = [...byProject.values()].sort(
    (a, b) =>
      Number(!!b.some((x) => x.flag)) - Number(!!a.some((x) => x.flag)) ||
      Number(!!b.some((x) => x.update)) - Number(!!a.some((x) => x.update)) ||
      (a[0]?.title ?? '').localeCompare(b[0]?.title ?? ''),
  );

  return (
    <div className="h0-lib">
      <div className="hm-sec">
        <h2 className="h0-h3">My library</h2>
        <span className="hint">
          {lib.data
            ? `${byProject.size} on your servers${updates ? ` · ${updates} updates` : ''}${flagged ? ` · ${flagged} flagged` : ''}`
            : ''}
        </span>
      </div>
      <Tabs
        label="Library"
        value={tab}
        onChange={(t) => setTab(t as Tab)}
        items={[
          { value: 'installed', label: 'Installed', count: byProject.size || undefined },
          { value: 'history', label: 'History' },
          { value: 'presets', label: 'My presets' },
        ]}
      />
      {tab === 'installed' ? (
        lib.isPending ? (
          <Skeleton w="100%" h={160} />
        ) : lib.data === null ? (
          <EmptyState icon="store" title="Your library isn’t available">
            The H0rizon extension on this panel doesn’t serve it yet.
          </EmptyState>
        ) : lib.isError ? (
          <EmptyState icon="x" title="Couldn’t load your library">
            {lib.error.message}
          </EmptyState>
        ) : !rows.length ? (
          <EmptyState icon="store" title="Nothing installed from the marketplace yet">
            What you install from here shows up in your library, across all your servers.
          </EmptyState>
        ) : (
          <div className="igrp">
            {rows.map((g) => {
              const i = g[0] as LibraryItem;
              const icon = httpsOnly(i.icon_url);
              const upd = g.find((x) => x.update);
              const flag = g.find((x) => x.flag)?.flag;
              return (
                <div key={`${i.provider}:${i.project_id || i.path}`} className="irow sm">
                  <span
                    className="irow-m"
                    style={{ background: `hsl(${hueOf(i.title ?? i.path)} 55% 55%/.22)` }}
                  >
                    {icon ? (
                      <img src={icon} alt="" width={20} height={20} style={{ borderRadius: 6 }} />
                    ) : (
                      <Icon name="plug" size={16} />
                    )}
                  </span>
                  <span className="irow-c">
                    <b>
                      {i.title || i.path.split('/').pop()}{' '}
                      {upd ? `${upd.version_number} → ${upd.latest_version_number}` : i.version_number}
                    </b>
                    <small>
                      {KIND[i.category] ?? 'Add-on'} ·{' '}
                      {g
                        .map(
                          (x) =>
                            `${x.server_name ?? nameOf(x.server) ?? 'a server'}${x.instance ? ` › ${x.instance}` : ''}`,
                        )
                        .join(', ')}
                    </small>
                  </span>
                  <span className="irow-a">
                    {flag ? (
                      <Chip tone="error">{flag.level === 'malicious' ? 'Malicious' : 'Flagged'}</Chip>
                    ) : upd ? (
                      <Chip tone="starting">Update</Chip>
                    ) : null}
                    {shortOf(i.server) ? (
                      <Link
                        className="pbtn ol"
                        to="/servers/$id/content"
                        params={{ id: shortOf(i.server) ?? '' }}
                        aria-label={`Open ${i.title ?? 'it'} on ${i.server_name ?? 'its server'}`}
                      >
                        Open
                      </Link>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'history' ? (
        hist.isPending ? (
          <Skeleton w="100%" h={160} />
        ) : !hist.data?.length ? (
          <EmptyState icon="clock" title="No history yet">
            Installs, updates and removals you make from the marketplace are listed here.
          </EmptyState>
        ) : (
          <div className="kvl">
            {hist.data.map((e) => (
              <div key={e.id} className="ev">
                <span
                  className={`dot ${e.outcome === 'failed' ? 'error' : e.outcome === 'ok' || e.outcome === 'done' ? 'running' : ''}`}
                />
                <div className="grow">
                  <b>{eventText(e)}</b>
                  <small>
                    {nameOf(e.server_uuid) ?? (e.server_uuid ? 'A server' : 'Marketplace')}
                    {e.instance_slug ? ` › ${e.instance_slug}` : ''} · {e.outcome}
                  </small>
                </div>
                <small className="mute">{ago(e.at)}</small>
              </div>
            ))}
          </div>
        )
      ) : mine.isPending ? (
        <Skeleton w="100%" h={160} />
      ) : !mine.data?.length ? (
        <EmptyState icon="layers" title="You haven’t made a preset yet">
          Use Publish preset to share a server’s plugins and settings as a preset.
        </EmptyState>
      ) : (
        <div className="igrp">
          {mine.data.map((p) => (
            <div key={p.id} className="irow sm">
              <span className="irow-m" style={{ background: `hsl(${hueOf(p.name)} 55% 55%/.22)` }}>
                <Icon name="layers" size={16} />
              </span>
              <span className="irow-c">
                <b>{p.name}</b>
                <small>
                  {p.summary || 'No summary'} · {p.visibility ?? 'private'}
                </small>
              </span>
              <span className="irow-a">
                <Chip
                  tone={p.status === 'published' ? 'running' : p.status === 'rejected' ? 'error' : 'starting'}
                >
                  {p.status === 'pending' ? 'Pending review' : (p.status ?? 'draft')}
                </Chip>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
