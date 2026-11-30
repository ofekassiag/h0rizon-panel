// SpigotMC plugins (Spiget, owner request 2026-11-17): the install dialog and the item page. The extension's engine
// doesn't know SpigotMC, so a Spigot-only plugin is installed the simple way: Wings downloads the jar into the
// target's `plugins/` folder (core `files/pull`, in the foreground). No dependency resolution or restore point:
// the dialog says so. External and premium resources can't be downloaded and open on SpigotMC instead.

import { api, unwrap } from '@h0/core/api/client';
import { platformLogo } from '@h0/core/logos';
import { compactNumber, httpsOnly } from '@h0/core/marketCatalog';
import type { MarketTarget } from '@h0/core/marketCompat';
import { cleanDescription } from '@h0/core/marketText';
import { platform } from '@h0/core/platform';
import { getSpigot, getSpigotAuthor, spigotDownload, spigotPage, toListing } from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Icon, RichDialog, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { Markdown } from '@/shell/Markdown';
import { ReportDialog, type ReportTarget } from './Community';
import { hueFor, Px } from './CreatorPage';
import { compat, useChecks } from './checked';
import { Mosaic, Verdict } from './Fused';
import { SavePop, VoteWidget, WatchButton } from './SocialParts';
import { targetLabel, useMarketTarget } from './target';

export interface SpigotItem {
  id: number;
  title: string;
  author: string;
  downloads: number;
  icon: string | null;
}

/** A plugin file name from the resource name: letters, digits, dot, dash and underscore only. */
export const jarName = (title: string, id: number) =>
  `${title.replace(/[^A-Za-z0-9._-]+/g, '').slice(0, 48) || `spigot-${id}`}.jar`;

export async function installSpigot(t: MarketTarget, item: { id: number; title: string }) {
  const dir = `${t.root.replace(/\/$/, '')}/plugins`;
  await unwrap(
    api.POST('/api/client/servers/{server}/files/create-directory', {
      params: { path: { server: t.server } },
      body: { root: t.root || '/', name: 'plugins' },
    }),
  ).catch(() => undefined);
  await unwrap(
    api.POST('/api/client/servers/{server}/files/pull', {
      params: { path: { server: t.server } },
      body: { root: dir, url: spigotDownload(item.id), name: jarName(item.title, item.id), foreground: true },
    }),
  );
}

export function SpigotInstallDialog({
  item,
  target,
  onClose,
}: {
  item: SpigotItem | null;
  target: MarketTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!item || !target) return;
    setBusy(true);
    try {
      await installSpigot(target, item);
      toast({ title: `${item.title} installed`, description: 'Restart the server to load it.', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['server', target.server, 'content'] });
      onClose();
    } catch (e) {
      toast({ title: 'Install failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title={`Install ${item?.title ?? ''}`}
      description="from SpigotMC"
      icon="plug"
      iconTone="acc"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" busy={busy} disabled={!target} onClick={() => void go()}>
            Install
          </Button>
        </>
      }
    >
      <dl className="kvl" style={{ margin: 0 }}>
        <div>
          <dt>Into</dt>
          <dd>{targetLabel(target)}</dd>
        </div>
        <div>
          <dt>File</dt>
          <dd className="mono">plugins/{item ? jarName(item.title, item.id) : ''}</dd>
        </div>
      </dl>
      <p className="hint" style={{ margin: 0 }}>
        SpigotMC plugins are downloaded as they are: nothing else it needs is added and no restore point is
        made. Only install plugins you trust.
      </p>
    </RichDialog>
  );
}

/** `/market/spigot/:id`: a SpigotMC resource styled on the fused `.mf-item` layout (votes, watch, save, install). */
export function SpigotItemPage() {
  useChecks();
  const { id } = useParams({ strict: false }) as { id: string };
  const navigate = useNavigate();
  const rid = Number.parseInt(id, 10);
  const t = useMarketTarget();
  const [install, setInstall] = useState<SpigotItem | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const q = useQuery({
    queryKey: ['market', 'spigot', rid],
    queryFn: ({ signal }) => getSpigot(rid, signal),
    enabled: rid > 0,
    retry: false,
  });
  const author = useQuery({
    queryKey: ['market', 'spigot', 'author', q.data?.author],
    queryFn: ({ signal }) => getSpigotAuthor(q.data?.author ?? 0, signal),
    enabled: !!q.data?.author,
    staleTime: 3_600_000,
    retry: false,
  });
  if (q.isPending)
    return (
      <div className="scr">
        <Skeleton w="100%" h={320} />
      </div>
    );
  const d = q.data;
  if (q.isError || !d)
    return (
      <div className="scr">
        <EmptyState icon="store" title="This plugin isn’t here">
          {q.isError ? (q.error as Error).message : null}{' '}
          <Link className="lnk" to="/market" search={{ category: 'plugin' } as never}>
            Back to plugins
          </Link>
        </EmptyState>
      </div>
    );
  const l = toListing(d, author.data);
  const v = compat(l, 'plugin', t.target);
  const canGet = !d.external && !d.premium;
  const icon = httpsOnly(d.icon);
  const pid = String(d.id);
  const logo = platformLogo('spigot');
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: '/market', search: { category: 'plugin' } as never });
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ title: 'Link copied', tone: 'ok' });
    } catch {
      toast({ title: 'Couldn’t copy the link', description: window.location.href, tone: 'error' });
    }
  };
  const opts: { value: string; label: string }[] = [];
  for (const s of t.servers) {
    if (s.uuid_short === t.server?.uuid_short && t.targets.length)
      for (const x of t.targets)
        opts.push({ value: `${s.uuid_short}|${x.instance ?? ''}`, label: targetLabel(x) });
    else opts.push({ value: `${s.uuid_short}|`, label: s.name });
  }
  const targetVal = t.target ? `${t.target.server}|${t.target.instance ?? ''}` : (opts[0]?.value ?? '');

  return (
    <div className="scr mkf mf-item">
      <button type="button" className="mf-back" onClick={back}>
        <Icon name="arrl" size={14} />
        Back
      </button>
      <div className="mf-banner" aria-hidden="true">
        <Mosaic seed={`${d.name}b`} cols={48} rows={9} />
      </div>
      <div className="mf-ihead">
        <span className="mf-iico">
          {icon ? (
            <img className="mf-px" src={icon} alt="" width={112} height={112} style={{ borderRadius: 22 }} />
          ) : (
            <Px name={d.name} hue={hueFor(d.name)} size={112} r={22} />
          )}
        </span>
        <div className="t">
          <h1 className="mf-big">{d.name}</h1>
          <div className="mf-imeta">
            <span className="mf-chip">
              <Icon name="plug" size={12} />
              Plugin
            </span>
            <span className="mf-mi">
              <span className="by">by {author.data ?? 'a SpigotMC author'}</span>
            </span>
            <span className="mf-mi">
              <span className="sep" aria-hidden="true" />
              <span>{compactNumber(d.downloads)} downloads</span>
            </span>
            {d.updated ? (
              <span className="mf-mi">
                <span className="sep" aria-hidden="true" />
                <span>Updated {ago(d.updated)}</span>
              </span>
            ) : null}
            <span className="sep" aria-hidden="true" />
            <span className="mf-chip">SpigotMC</span>
          </div>
        </div>
        <div className="mf-ivote">
          <VoteWidget k={{ provider: 'spigot', project_id: pid }} name={d.name} fetch />
        </div>
      </div>

      <div className="mf-ilayout">
        <div className="mf-imain">
          <div className="mf-ipanel">
            <div className="mf-prose">
              <Markdown
                rich
                text={cleanDescription(d.html, d.name, 20_000, { rich: true }) || d.tag || 'No description.'}
              />
            </div>
          </div>
        </div>

        <aside className="mf-ibox" aria-label="Install">
          <div className="mf-ipan">
            <label className="l" htmlFor="mf-sp-srv">
              Install on
            </label>
            <select
              id="mf-sp-srv"
              className="mf-isel"
              value={targetVal}
              disabled={!opts.length}
              onChange={(e) => {
                const [server = '', instance = ''] = e.target.value.split('|');
                t.set({ server, instance: instance || null });
              }}
            >
              {opts.length ? (
                opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))
              ) : (
                <option value="">{t.loading ? 'Loading servers…' : 'No server you can install on'}</option>
              )}
            </select>
            <div className="mf-iverd">
              <Verdict v={v} />
              {v.tone === 'ok' || v.unchecked ? <span>{v.text}</span> : null}
            </div>
            {canGet ? (
              <button
                type="button"
                className="mf-btn pri mf-ibig"
                disabled={!t.target || v.action === 'none'}
                onClick={() =>
                  setInstall({
                    id: d.id,
                    title: d.name,
                    author: author.data ?? '',
                    downloads: d.downloads,
                    icon: d.icon,
                  })
                }
              >
                {t.target ? 'Install' : 'Pick a server first'}
              </button>
            ) : (
              <p className="mf-isize" style={{ textAlign: 'left', margin: 0 }}>
                {d.premium
                  ? 'A paid plugin: buy it on SpigotMC.'
                  : 'Hosted outside SpigotMC: download it from its page.'}
              </p>
            )}
            <button
              type="button"
              className="mf-btn mf-ibig"
              onClick={() => platform().openExternal(spigotPage(d.id))}
            >
              <Icon name="out" size={14} />
              Open on SpigotMC
            </button>
          </div>
          <div className="mf-irow">
            <WatchButton
              k={{ provider: 'spigot', project_id: pid }}
              meta={{ category: 'plugin', title: d.name, icon_url: icon }}
              className="mf-btn sm"
            />
            <SavePop
              items={[
                { provider: 'spigot', project_id: pid, category: 'plugin', title: d.name, icon_url: icon },
              ]}
              trigger={
                <button type="button" className="mf-btn sm">
                  <Icon name="layers" size={13} />
                  Save
                </button>
              }
            />
            <button type="button" className="mf-btn sm" onClick={() => void share()}>
              <Icon name="copy" size={13} />
              Share
            </button>
            <button
              type="button"
              className="mf-btn sm icon"
              aria-label={`Report ${d.name}`}
              title="Report"
              onClick={() => setReporting({ kind: 'listing', ref: `spigot/${d.id}`, name: d.name })}
            >
              <Icon name="shield" size={13} />
            </button>
          </div>
          <div className="mf-ipan mf-ikv">
            <dl>
              <dt>Tested on</dt>
              <dd className="mcv">{d.tested.length ? d.tested.join(', ') : 'Not stated'}</dd>
              <dt>Source</dt>
              <dd className="src">
                {logo ? <img src={logo} alt="" width={14} height={14} /> : null}
                <a href={spigotPage(d.id)} target="_blank" rel="noreferrer noopener">
                  SpigotMC
                </a>
              </dd>
            </dl>
          </div>
        </aside>
      </div>
      <SpigotInstallDialog item={install} target={t.target} onClose={() => setInstall(null)} />
      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
    </div>
  );
}
