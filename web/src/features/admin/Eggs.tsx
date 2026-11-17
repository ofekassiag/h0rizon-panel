// Admin › Software › Nests & eggs, from the admin templates (D-031): the list (T1, eggs grouped by nest, with how
// many servers use each, Import egg) and an egg (T2: header, `.tline` tabs Overview / Variables / Servers / Settings,
// `.kvl` facts). Variables are added, edited and deleted here and Settings edits the egg (EggEdit.tsx); config-file
// parsers, startup-done patterns, features and the file deny list stay in the classic admin.
// Core routes [Verified: openapi 1.2.9]: GET /api/admin/nests, /nests/{nest}/eggs, /nests/{nest}/eggs/{egg},
// /eggs/{egg}/variables, /eggs/{egg}/servers.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Skeleton,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { all, useAdminServers } from './api';
import { EggSettings, type EggVar, VariableDialog } from './EggEdit';
import { ImportEggDialog } from './EggImport';

interface Nest {
  uuid: string;
  name: string;
  description?: string | null;
}
interface Egg {
  uuid: string;
  name: string;
  description?: string | null;
  author: string;
  docker_images: Record<string, string>;
  startup_commands: Record<string, string>;
  features: string[];
  egg_repository_egg?: { egg_repository?: { name?: string } } | null;
  created: string;
}
interface Var {
  name: string;
  description?: string | null;
  env_variable: string;
  default_value?: string | null;
  user_viewable: boolean;
  user_editable: boolean;
  is_secret: boolean;
  rules: string[];
}
const H0 = /h0rizon/i;

function useNestsWithEggs() {
  return useQuery({
    queryKey: ['admin', 'nests', 'full'],
    queryFn: async () => {
      const nests = await all<Nest>('/api/admin/nests', 'nests');
      return Promise.all(
        nests.map(async (n) => ({
          nest: n,
          eggs: await all<Egg>(`/api/admin/nests/${n.uuid}/eggs`, 'eggs').catch(() => []),
        })),
      );
    },
    staleTime: 300_000,
  });
}

export function EggList() {
  const q = useNestsWithEggs();
  const servers = useAdminServers().data;
  const nav = useNavigate();
  const [find, setFind] = useState('');
  const [importing, setImporting] = useState(false);
  const used = (egg: Egg) => (servers ? servers.filter((s) => s.egg.uuid === egg.uuid).length : undefined);
  const f = find.trim().toLowerCase();
  const groups = (q.data ?? [])
    .map((g) => ({
      ...g,
      eggs: g.eggs.filter((e) => !f || `${e.name} ${e.author} ${g.nest.name}`.toLowerCase().includes(f)),
    }))
    .filter((g) => g.eggs.length);
  const total = (q.data ?? []).reduce((n, g) => n + g.eggs.length, 0);
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>Software</span>
        <Icon name="chevr" size={14} />
        <span>Nests & eggs</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Nests & eggs <small>{total || ''}</small>
          </h2>
          <p>The server types people can run: their images, startup commands and settings.</p>
        </div>
        <a className="pbtn ol" href={`${CLASSIC}/admin/nests`}>
          <Icon name="out" size={14} />
          Edit in classic admin
        </a>
        {canAdmin('eggs.create') ? (
          <Button
            variant="primary"
            icon="upload"
            disabled={!q.data?.length}
            onClick={() => setImporting(true)}
          >
            Import egg
          </Button>
        ) : null}
      </div>
      <div className="atool">
        <div className="spill" style={{ width: 240 }}>
          <Icon name="search" size={14} />
          <input
            aria-label="Find an egg"
            placeholder="Name or author"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={200} />
      ) : q.isError ? (
        <div className="acard">
          <div className="erow">
            <b>Eggs aren’t available</b>
            {(q.error as Error).message}
          </div>
        </div>
      ) : groups.length ? (
        groups.map((g) => (
          <div
            key={g.nest.uuid}
            className="acard atb"
            style={{ ['--cols' as string]: '28px minmax(0,1.6fr) minmax(0,1fr) 90px 80px' }}
          >
            <div className="r h">
              <span />
              <span>{g.nest.name}</span>
              <span className="x">Author</span>
              <span className="x">Images</span>
              <span className="x">Servers</span>
            </div>
            {g.eggs.map((e) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name link is the keyboard path; the row click is a shortcut
              <div
                className="r"
                key={e.uuid}
                onClick={(ev) => {
                  if ((ev.target as HTMLElement).closest('a,button')) return;
                  void nav({ to: '/manage/eggs/$nest/$id', params: { nest: g.nest.uuid, id: e.uuid } });
                }}
              >
                <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                  <Icon name={H0.test(e.name) ? 'layers' : 'box'} size={14} />
                </span>
                <span className="nm" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <span className="nm">
                    <Link
                      to="/manage/eggs/$nest/$id"
                      params={{ nest: g.nest.uuid, id: e.uuid }}
                      className="h0-plain"
                    >
                      <b>{e.name}</b>
                    </Link>
                    <small>{e.description?.split('\n')[0] || 'No description'}</small>
                  </span>
                  {H0.test(e.name) ? (
                    <span className="atag">
                      <Icon name="layers" size={12} />
                      Instances
                    </span>
                  ) : null}
                </span>
                <span className="x mute">{e.author}</span>
                <span className="x">{Object.keys(e.docker_images ?? {}).length}</span>
                <span className="x">{used(e) ?? '—'}</span>
              </div>
            ))}
          </div>
        ))
      ) : (
        <EmptyState icon="box" title={f ? 'No egg matches' : 'No eggs yet'}>
          {f ? 'Try another name.' : 'Import eggs in the classic admin to let people create servers.'}
        </EmptyState>
      )}
      <ImportEggDialog open={importing} onOpenChange={setImporting} nests={q.data ?? []} />
    </div>
  );
}

export function EggDetail() {
  const { nest, id } = useParams({ strict: false }) as { nest: string; id: string };
  const [tab, setTab] = useState<'overview' | 'variables' | 'servers' | 'settings'>('overview');
  const qc = useQueryClient();
  const [varEdit, setVarEdit] = useState<EggVar | 'new' | null>(null);
  const [varDel, setVarDel] = useState<EggVar | null>(null);
  const [busyVar, setBusyVar] = useState(false);
  const deleteVar = async () => {
    if (!varDel) return;
    setBusyVar(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/nests/{nest}/eggs/{egg}/variables/{variable}', {
          params: { path: { nest, egg: id, variable: varDel.uuid } },
        } as never),
      );
      toast({ title: `${varDel.name} deleted`, tone: 'ok' });
      setVarDel(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'egg', id, 'variables'] });
    } catch (err) {
      toast({ title: 'Couldn’t delete it', description: (err as Error).message, tone: 'error' });
    } finally {
      setBusyVar(false);
    }
  };
  const p = { params: { path: { nest, egg: id } } } as never;
  const egg = useQuery({
    queryKey: ['admin', 'egg', id, 'detail'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/nests/{nest}/eggs/{egg}', p)).then((d) => (d as { egg: Egg }).egg),
  });
  const vars = useQuery({
    queryKey: ['admin', 'egg', id, 'variables'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/nests/{nest}/eggs/{egg}/variables', p)).then(
        (d) => (d as { variables: Var[] }).variables,
      ),
  });
  const servers = useQuery({
    queryKey: ['admin', 'egg', id, 'servers'],
    queryFn: () => all<AdminServer>(`/api/admin/nests/${nest}/eggs/${id}/servers`, 'servers'),
  });
  if (egg.isPending) return <Skeleton w="100%" h={320} />;
  if (!egg.data)
    return (
      <div className="adm2">
        <EmptyState icon="box" title="This egg doesn’t exist">
          <Link to="/manage/eggs">Back to eggs</Link>
        </EmptyState>
      </div>
    );
  const e = egg.data;
  const images = Object.entries(e.docker_images ?? {});
  const starts = Object.entries(e.startup_commands ?? {});
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/eggs">
          Nests & eggs
        </Link>
        <Icon name="chevr" size={14} />
        <span>{e.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ background: 'var(--w2)' }}>
          <Icon name={H0.test(e.name) ? 'layers' : 'box'} size={18} />
        </span>
        <div className="grow">
          <h2>
            {e.name}
            {H0.test(e.name) ? (
              <span className="atag">
                <Icon name="layers" size={12} />
                Instances
              </span>
            ) : null}
          </h2>
          <div className="meta">
            <span>
              <Icon name="at" size={13} />
              {e.author}
            </span>
            <span>
              {images.length} {images.length === 1 ? 'image' : 'images'}
            </span>
            {servers.data ? (
              <span>
                {servers.data.length} {servers.data.length === 1 ? 'server' : 'servers'}
              </span>
            ) : null}
          </div>
        </div>
        <div className="acts">
          <a className="pbtn ol" href={`${CLASSIC}/admin/nests/${nest}/eggs/${id}`}>
            <Icon name="out" size={14} />
            Config files in classic admin
          </a>
        </div>
      </div>
      <Tabs
        label="Egg"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'overview', label: 'Overview' },
          { value: 'variables', label: 'Variables', count: vars.data?.length },
          { value: 'servers', label: 'Servers', count: servers.data?.length },
          ...(canAdmin('eggs.update') ? [{ value: 'settings' as const, label: 'Settings' }] : []),
        ]}
      >
        <TabPanel value="overview">
          <div className="ag2" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px' }}>
            <div className="acol">
              <div className="acard">
                <div className="acard-h">
                  <div className="grow">
                    <h3>Startup commands</h3>
                    <small>The first is used for new servers.</small>
                  </div>
                </div>
                {starts.map(([label, cmd]) => (
                  <div className="frow" key={label}>
                    <div className="fl2">
                      <b>{label}</b>
                    </div>
                    <code className="mono" style={{ fontSize: 12.5, wordBreak: 'break-all', flex: 1 }}>
                      {cmd}
                    </code>
                  </div>
                ))}
              </div>
              <div className="acard">
                <div className="acard-h">
                  <div className="grow">
                    <h3>Images</h3>
                    <small>The Java or runtime versions people can switch between.</small>
                  </div>
                </div>
                {images.map(([label, img]) => (
                  <div className="frow" key={label}>
                    <div className="fl2">
                      <b>{label}</b>
                    </div>
                    <code className="mono" style={{ fontSize: 12.5, wordBreak: 'break-all', flex: 1 }}>
                      {img}
                    </code>
                  </div>
                ))}
              </div>
            </div>
            <dl className="kvl" style={{ margin: 0 }}>
              <div>
                <dt>Author</dt>
                <dd>{e.author}</dd>
              </div>
              <div>
                <dt>From</dt>
                <dd className={e.egg_repository_egg ? undefined : 'mute'}>
                  {e.egg_repository_egg?.egg_repository?.name ?? 'Imported by hand'}
                </dd>
              </div>
              <div>
                <dt>Features</dt>
                <dd className={e.features?.length ? undefined : 'mute'}>
                  {e.features?.join(', ') || 'None'}
                </dd>
              </div>
              <div>
                <dt>Added</dt>
                <dd>{new Date(e.created).toLocaleDateString(undefined, { dateStyle: 'medium' })}</dd>
              </div>
              {e.description ? (
                <div>
                  <dt>About</dt>
                  <dd>{e.description}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </TabPanel>
        <TabPanel value="variables">
          <div
            className="acard atb"
            style={{ ['--cols' as string]: 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) 150px 32px' }}
          >
            <div className="r h">
              <span>Variable</span>
              <span className="x">Default</span>
              <span className="x">Rules</span>
              <span className="x">Owners</span>
              <span />
            </div>
            {(vars.data ?? []).map((v) => (
              <div className="r" key={v.env_variable}>
                <span className="nm">
                  <b>{v.name}</b>
                  <small className="mono">{v.env_variable}</small>
                </span>
                <span className="x mono" style={{ fontSize: 12.5 }}>
                  {v.is_secret ? '••••' : v.default_value || '—'}
                </span>
                <span className="x mono mute" style={{ fontSize: 12 }}>
                  {v.rules.join(' · ') || '—'}
                </span>
                <span className="x">
                  {v.user_editable ? 'Can change' : v.user_viewable ? 'Can see' : 'Hidden'}
                </span>
                <span className="acts">
                  {canAdmin('eggs.update') ? (
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for ${v.name}`} />}
                      items={[
                        { label: 'Edit…', icon: 'edit', onSelect: () => setVarEdit(v as EggVar) },
                        { kind: 'separator' },
                        {
                          label: 'Delete…',
                          icon: 'trash',
                          danger: true,
                          onSelect: () => setVarDel(v as EggVar),
                        },
                      ]}
                    />
                  ) : null}
                </span>
              </div>
            ))}
            {vars.data && !vars.data.length ? <EmptyState icon="list" title="No variables" /> : null}
          </div>
          {canAdmin('eggs.update') ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <Button variant="outline" size="sm" icon="plus" onClick={() => setVarEdit('new')}>
                Add variable
              </Button>
            </div>
          ) : null}
          <VariableDialog
            nest={nest}
            id={id}
            variable={varEdit === 'new' ? null : varEdit}
            open={!!varEdit}
            count={vars.data?.length ?? 0}
            onOpenChange={(o) => !o && setVarEdit(null)}
          />
          <ConfirmDialog
            open={!!varDel}
            onOpenChange={(o) => !o && setVarDel(null)}
            tone="bad"
            icon="trash"
            title={`Delete ${varDel?.name}?`}
            description="Servers using this egg lose the variable and its value."
            confirmLabel="Delete"
            busy={busyVar}
            onConfirm={() => void deleteVar()}
          />
        </TabPanel>
        <TabPanel value="settings">
          <EggSettings key={e.uuid} nest={nest} id={id} egg={e as never} />
        </TabPanel>
        <TabPanel value="servers">
          <div
            className="acard atb"
            style={{ ['--cols' as string]: 'minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)' }}
          >
            <div className="r h">
              <span>Server</span>
              <span className="x">Owner</span>
              <span className="x">Node</span>
            </div>
            {(servers.data ?? []).map((s) => (
              <div className="r" key={s.uuid}>
                <span className="nm">
                  <Link to="/manage/servers/$id" params={{ id: s.uuid }} className="h0-plain">
                    <b>{s.name}</b>
                  </Link>
                  <small className="mono">{s.uuid_short}</small>
                </span>
                <span className="x">{s.owner.username}</span>
                <span className="x">{s.node.name}</span>
              </div>
            ))}
            {servers.data && !servers.data.length ? (
              <EmptyState icon="box" title="No servers use it" />
            ) : null}
          </div>
        </TabPanel>
      </Tabs>
    </div>
  );
}
