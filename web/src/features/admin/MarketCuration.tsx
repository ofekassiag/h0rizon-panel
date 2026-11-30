// Admin › Marketplace › Sources (plus shared Shell used by OfficialPresets).
// Legacy `MarketFeatured` was superseded by in-page Edit Discover on /market; `MarketFlags` merged into Moderation.
// Extension routes:
//   GET/PUT /api/admin/h0rizon/market/sources {disabled: string[]}
//   GET/PUT /api/admin/h0rizon/market/curseforge {api_key|null} → {configured, accepted?}

import { platformLogo } from '@h0/core/logos';
import { canAdmin } from '@h0/core/permissions';
import { Button, ConfirmDialog, Field, Icon, Input, RichDialog, Skeleton, Switch, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { h0json } from './api';
import './adminMarket.css';

const A = '/api/admin/h0rizon/market';
const cfKey = ['admin', 'market', 'curseforge'] as const;
const sourcesKey = ['admin', 'market', 'sources'] as const;

export function Shell({
  crumb,
  title,
  sub,
  right,
  children,
}: {
  crumb: string;
  title: string;
  sub: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="scr amx">
      <div className="amx-head">
        <div>
          <div className="amx-crumb">
            <Link to="/manage/market">Marketplace</Link>
            <span aria-hidden="true">›</span>
            <span>{crumb}</span>
          </div>
          <h2>{title}</h2>
          <p className="sub">{sub}</p>
        </div>
        <div className="acts">
          {right}
          <Link to="/market" className="h0-btn sm">
            <Icon name="store" size={14} />
            Open Marketplace
          </Link>
        </div>
      </div>
      {children}
    </div>
  );
}

/* ---------------- Sources ---------------- */

interface CfStatus {
  configured: boolean;
  accepted: boolean | null;
}

interface SourcesStatus {
  disabled: string[];
}

interface SourceCardMeta {
  id: 'modrinth' | 'hangar' | 'curseforge' | 'spigot' | 'ftb' | 'atlauncher';
  name: string;
  scope: string;
  detail: string;
  needsKey?: boolean;
}

const CATALOG_SOURCES: SourceCardMeta[] = [
  {
    id: 'modrinth',
    name: 'Modrinth',
    scope: 'Plugins · Mods · Modpacks · Datapacks · Resource packs',
    detail: 'Primary open catalog for server plugins, mods, datapacks, and packs. No API key required.',
  },
  {
    id: 'hangar',
    name: 'Hangar',
    scope: 'Paper · Velocity · Waterfall plugins',
    detail: 'PaperMC’s official plugin repository, fused with Modrinth listings. No API key required.',
  },
  {
    id: 'curseforge',
    name: 'CurseForge',
    scope: 'Worlds · Modpacks · Mods',
    detail: 'Powers the Worlds catalog and CurseForge modpacks. Requires a CurseForge Core API key.',
    needsKey: true,
  },
  {
    id: 'spigot',
    name: 'SpigotMC',
    scope: 'Spigot & Bukkit plugins (Spiget)',
    detail: 'Community SpigotMC plugin directory queried via Spiget and fused into Browse results.',
  },
  {
    id: 'ftb',
    name: 'FTB',
    scope: 'Feed The Beast modpacks',
    detail: 'Official FTB modpacks available in the New Instance modpack picker.',
  },
  {
    id: 'atlauncher',
    name: 'ATLauncher',
    scope: 'ATLauncher modpacks',
    detail: 'Community modpacks available in the New Instance modpack picker.',
  },
];

export function MarketSources() {
  const canEdit = canAdmin('settings.update');
  const qc = useQueryClient();

  const cf = useQuery({
    queryKey: cfKey,
    queryFn: () => h0json<CfStatus>('GET', `${A}/curseforge`),
    retry: false,
  });

  const src = useQuery({
    queryKey: sourcesKey,
    queryFn: () => h0json<SourcesStatus>('GET', `${A}/sources`),
    retry: false,
  });

  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const disabled = new Set(src.data?.disabled ?? []);
  const enabledCount = CATALOG_SOURCES.filter(
    (s) => !disabled.has(s.id) && (!s.needsKey || !!cf.data?.configured),
  ).length;

  const toggleSource = async (id: string, enable: boolean) => {
    const next = new Set(disabled);
    if (enable) next.delete(id);
    else next.add(id);
    const list = [...next];
    setToggling(id);
    try {
      const saved = await h0json<SourcesStatus>('PUT', `${A}/sources`, { disabled: list });
      qc.setQueryData(sourcesKey, saved);
      void qc.invalidateQueries({ queryKey: ['market', 'categories'] });
      void qc.invalidateQueries({ queryKey: ['market', 'disabled-sources'] });
      void qc.invalidateQueries({ queryKey: ['market', 'search'] });
      const label = CATALOG_SOURCES.find((s) => s.id === id)?.name ?? id;
      toast({
        title: enable ? `${label} enabled` : `${label} disabled`,
        description: enable
          ? 'Players can browse and install from this source again.'
          : 'Hidden from Marketplace browse and catalog searches.',
        tone: 'ok',
      });
    } catch (e) {
      toast({ title: 'Could not update source', description: (e as Error).message, tone: 'error' });
    } finally {
      setToggling(null);
    }
  };

  const saveKey = async (api_key: string | null) => {
    setBusy(true);
    try {
      const r = await h0json<CfStatus>('PUT', `${A}/curseforge`, { api_key });
      qc.setQueryData(cfKey, r);
      void qc.invalidateQueries({ queryKey: ['market', 'categories'] });
      if (api_key === null) toast({ title: 'CurseForge key removed', tone: 'ok' });
      else if (r.accepted === false) toast({ title: 'CurseForge refused this key', tone: 'error' });
      else toast({ title: 'CurseForge key saved', tone: 'ok' });
      setOpen(false);
      setKey('');
    } catch (e) {
      toast({ title: 'Could not save key', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const cfData = cf.data;
  const cfState = !cfData
    ? null
    : !cfData.configured
      ? { label: 'Needs API key', tone: '' }
      : cfData.accepted === false
        ? { label: 'Refused by CurseForge', tone: 'bad' }
        : cfData.accepted === true
          ? { label: 'Connected', tone: 'ok' }
          : { label: 'Key saved', tone: 'warn' };

  return (
    <Shell
      crumb="Sources"
      title="Catalog sources"
      sub={`${enabledCount} of ${CATALOG_SOURCES.length} sources active · toggle any provider on or off panel-wide`}
    >
      {cf.isPending && src.isPending ? (
        <Skeleton w="100%" h={200} />
      ) : (
        <div className="amx-src-grid">
          {CATALOG_SOURCES.map((s) => {
            const logo = platformLogo(s.id);
            const isOff = disabled.has(s.id);
            const badge = isOff
              ? { label: 'Disabled', tone: '' }
              : s.needsKey
                ? (cfState ?? { label: 'Needs API key', tone: '' })
                : { label: 'Active', tone: 'ok' };
            return (
              <div key={s.id} className={`amx-src-card${isOff ? ' off' : ''}`}>
                <div className="amx-src-top">
                  <div className="amx-src-id">
                    <span className="amx-src-logo" aria-hidden="true">
                      {logo ? (
                        <img src={logo} alt="" width={24} height={24} />
                      ) : (
                        <Icon name="store" size={20} />
                      )}
                    </span>
                    <div>
                      <b>{s.name}</b>
                      <small>{s.scope}</small>
                    </div>
                  </div>
                  <div className="amx-src-ctrl">
                    <span className={`amx-pill ${badge.tone}`}>{badge.label}</span>
                    {canEdit && !src.isError ? (
                      <Switch
                        checked={!isOff}
                        disabled={toggling === s.id}
                        label={`Enable ${s.name}`}
                        onChange={(on) => void toggleSource(s.id, on)}
                      />
                    ) : null}
                  </div>
                </div>
                <p className="amx-src-desc">
                  {s.needsKey && cfData?.accepted === false
                    ? 'CurseForge refused the saved key — replace it to re-enable Worlds and CurseForge modpacks.'
                    : s.detail}
                </p>
                {s.needsKey && canEdit ? (
                  <div className="amx-src-foot">
                    <Button size="sm" onClick={() => setOpen(true)}>
                      {cfData?.configured ? 'Replace' : 'Set'}
                    </Button>
                    {cfData?.configured ? (
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)}>
                        Remove
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <RichDialog
        open={open}
        onOpenChange={(o) => {
          if (!o) {
            setOpen(false);
            setKey('');
          }
        }}
        size="sm"
        title={cfData?.configured ? 'Replace CurseForge key' : 'Set CurseForge key'}
        description="Stored encrypted on the panel and never shown back. Create one at console.curseforge.com."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              busy={busy}
              disabled={!key.trim()}
              onClick={() => void saveKey(key.trim())}
            >
              Save key
            </Button>
          </>
        }
      >
        <Field label="API key">
          {({ id }) => (
            <Input
              id={id}
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Paste key…"
            />
          )}
        </Field>
      </RichDialog>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={(o) => !o && setConfirmRemove(false)}
        title="Remove CurseForge key?"
        description="Worlds and CurseForge modpacks stop appearing in the marketplace until a new key is saved."
        confirmLabel="Remove key"
        tone="bad"
        onConfirm={() => saveKey(null)}
      />
    </Shell>
  );
}
