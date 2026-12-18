// Marketplace › Profile & Upload Studio (/market/profile):
// Lets signed-in users view and edit their creator profile, publish a server preset or add-on bundle
// (plugins, mods, worlds, datapacks, resource packs) to the marketplace moderation queue, upload a
// custom plugin/mod/datapack/world file directly to one of their servers, and track their submissions.

import type { ProviderId } from '@h0/core/market';
import {
  type CategoryId,
  compactNumber,
  getPublisher,
  getVersions,
  httpsOnly,
  type Listing,
  publishPreset,
  putMyProfile,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import {
  deletePreset,
  type ManifestComponent,
  myPresets,
  type PresetCard,
  type PresetStatus,
  submitPreset,
} from '@h0/core/marketPresets';
import { uploadFile } from '@h0/core/upload';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  type IconName,
  Input,
  RichDialog,
  Select,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useAccount } from '@/api/queries';
import { uploadTransport } from '@/features/files/queries';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { hueFor, Px } from './CreatorPage';
import { ItemIcon, MarketImage, Mosaic } from './Fused';
import { useMarketCopy } from './i18n';
import { PublishWizard } from './PublishWizard';
import { useMarketTarget } from './target';
import './profile.css';

const STATUS_LABEL: Record<PresetStatus, string> = {
  draft: 'Draft',
  pending: 'Pending review',
  published: 'Published',
  rejected: 'Needs changes',
  removed: 'Removed',
};

type UploadKind = 'plugin' | 'mod' | 'datapack' | 'world' | 'resourcepack';
const UPLOAD_TARGETS: {
  id: UploadKind;
  label: string;
  dir: string;
  accept: string;
  hint: string;
  icon: IconName;
}[] = [
  {
    id: 'plugin',
    label: 'Plugin (.jar)',
    dir: '/plugins',
    accept: '.jar',
    hint: 'Uploaded directly into /plugins on the selected server',
    icon: 'plug',
  },
  {
    id: 'mod',
    label: 'Mod (.jar)',
    dir: '/mods',
    accept: '.jar',
    hint: 'Uploaded directly into /mods on the selected server',
    icon: 'box',
  },
  {
    id: 'world',
    label: 'World (.zip)',
    dir: '/',
    accept: '.zip',
    hint: 'Uploaded to server root so you can extract or load it in Worlds',
    icon: 'globe',
  },
  {
    id: 'datapack',
    label: 'Data pack (.zip)',
    dir: '/world/datapacks',
    accept: '.zip',
    hint: 'Uploaded directly into /world/datapacks',
    icon: 'file',
  },
  {
    id: 'resourcepack',
    label: 'Resource pack (.zip)',
    dir: '/',
    accept: '.zip',
    hint: 'Uploaded to server root',
    icon: 'star',
  },
];

const BUNDLE_KINDS: { value: CategoryId; label: string }[] = [
  { value: 'plugin', label: 'Plugins' },
  { value: 'mod', label: 'Mods' },
  { value: 'world', label: 'Worlds' },
  { value: 'datapack', label: 'Data packs' },
  { value: 'resourcepack', label: 'Resource packs' },
];

export function MarketProfilePage() {
  const copy = useMarketCopy();
  const me = useAccount().data;
  const qc = useQueryClient();
  const t = useMarketTarget();
  const target = t.target;

  const [editOpen, setEditOpen] = useState(false);
  const [pubOpen, setPubOpen] = useState(false);
  const [bundleOpen, setBundleOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | PresetStatus>('all');
  const [deleting, setDeleting] = useState<PresetCard | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const pub = useQuery({
    queryKey: ['market', 'publisher', me?.uuid],
    queryFn: ({ signal }) => (me?.uuid ? getPublisher(me.uuid, signal) : null),
    enabled: !!me?.uuid,
    retry: false,
  });

  const mine = useQuery({
    queryKey: ['market', 'presets', 'mine'],
    queryFn: () => myPresets(),
    retry: false,
  });

  const profile = pub.data?.publisher;
  const presets = mine.data ?? [];
  const publishedCount = presets.filter((p) => p.status === 'published').length;
  const pendingCount = presets.filter((p) => p.status === 'pending').length;
  const totalInstalls = presets.reduce((n, p) => n + (p.downloads ?? 0), 0);
  const displayName = profile?.name || me?.username || 'Your profile';
  const avatar = httpsOnly(me?.avatar);

  const visiblePresets =
    statusFilter === 'all' ? presets : presets.filter((p) => (p.status ?? 'draft') === statusFilter);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['market', 'presets', 'mine'] });
    void qc.invalidateQueries({ queryKey: ['market', 'publisher', me?.uuid] });
  };

  const doSubmit = async (p: PresetCard) => {
    setSubmittingId(p.id);
    try {
      await submitPreset(p.id);
      toast({ title: `${p.name} submitted for review`, tone: 'ok' });
      refresh();
    } catch (e) {
      toast({ title: 'Could not submit', description: (e as Error).message, tone: 'error' });
    } finally {
      setSubmittingId(null);
    }
  };

  const doDelete = async () => {
    if (!deleting) return;
    try {
      await deletePreset(deleting.id);
      toast({ title: `Deleted ${deleting.name}`, tone: 'ok' });
      setDeleting(null);
      refresh();
    } catch (e) {
      toast({ title: 'Could not delete', description: (e as Error).message, tone: 'error' });
    }
  };

  return (
    <div className="scr mkf mf-prof">
      <section className="mf-prof-hero" aria-label="Your marketplace profile">
        <div className="mf-prof-banner" aria-hidden="true">
          <Mosaic seed={displayName} cols={40} rows={7} />
        </div>
        <div className="mf-prof-id">
          <div className="mf-prof-who">
            <span className="mf-prof-av">
              {avatar ? (
                <MarketImage
                  src={avatar}
                  alt=""
                  width={72}
                  height={72}
                  fallback={<Px name={displayName} hue={hueFor(displayName)} size={72} r={14} />}
                />
              ) : (
                <Px name={displayName} hue={hueFor(displayName)} size={72} r={14} />
              )}
            </span>
            <div className="mf-prof-meta">
              <div className="mf-prof-name">
                <h1>{displayName}</h1>
                {profile?.verified ? (
                  <span className="mf-prof-ver">
                    <Icon name="check" size={12} />
                    Verified creator
                  </span>
                ) : null}
              </div>
              <p className="mf-prof-bio">
                {profile?.bio || 'Add a short bio so server owners know who built your presets and packs.'}
              </p>
            </div>
          </div>
          <div className="mf-prof-acts">
            <Link className="mf-btn sm" to="/market/library">
              <Icon name="layers" size={13} />
              {copy('My library', 'הספרייה שלי')}
            </Link>
            <button type="button" className="mf-btn sm" onClick={() => setEditOpen(true)}>
              <Icon name="edit" size={13} />
              {copy('Edit profile', 'עריכת פרופיל')}
            </button>
            {me?.uuid ? (
              <Link
                className="mf-btn sm ghost"
                to="/market/creators/$provider/$id"
                params={{ provider: 'h0rizon', id: me.uuid }}
              >
                {copy('Public page', 'עמוד ציבורי')}
                <Icon name="arrr" size={13} />
              </Link>
            ) : null}
          </div>
        </div>
        <div className="mf-prof-kpis">
          <div className="mf-prof-kpi">
            <span>{copy('Published', 'פורסם')}</span>
            <b>{publishedCount}</b>
          </div>
          <div className="mf-prof-kpi">
            <span>{copy('Pending review', 'ממתין לבדיקה')}</span>
            <b>{pendingCount}</b>
          </div>
          <div className="mf-prof-kpi">
            <span>{copy('Total installs', 'סך ההתקנות')}</span>
            <b>{compactNumber(totalInstalls)}</b>
          </div>
          <div className="mf-prof-kpi">
            <span>{copy('Total submissions', 'סך ההגשות')}</span>
            <b>{presets.length}</b>
          </div>
        </div>
      </section>

      <section aria-label="Upload and publish">
        <div className="mf-studio-h">
          <h2>{copy('Upload & Publish', 'העלאה ופרסום')}</h2>
          <p>
            Share server setups and curated bundles on the marketplace, or upload custom files to a server
          </p>
        </div>
        <div className="mf-studio-grid">
          <button
            type="button"
            className="mf-studio-card"
            style={{ ['--c' as string]: 'var(--accent)' }}
            onClick={() => setPubOpen(true)}
          >
            <span className="mf-studio-ico">
              <Icon name="layers" size={18} />
            </span>
            <b>{copy('Publish Server Preset', 'פרסום תבנית שרת')}</b>
            <p>
              Snapshot an existing server or instance (software, plugins/mods, and configs) and publish it to
              the marketplace.
            </p>
            <span className="mf-studio-go">
              Capture from server <Icon name="arrr" size={13} />
            </span>
          </button>

          <button
            type="button"
            className="mf-studio-card"
            style={{ ['--c' as string]: 'var(--ok)' }}
            onClick={() => setBundleOpen(true)}
          >
            <span className="mf-studio-ico">
              <Icon name="box" size={18} />
            </span>
            <b>{copy('Create Add-on Bundle', 'יצירת חבילת תוספים')}</b>
            <p>
              Package plugins, mods, worlds, datapacks, or resource packs from the catalog into a one-click
              marketplace bundle.
            </p>
            <span className="mf-studio-go">
              Build bundle <Icon name="arrr" size={13} />
            </span>
          </button>

          <button
            type="button"
            className="mf-studio-card"
            style={{ ['--c' as string]: 'var(--warn)' }}
            onClick={() => setUploadOpen(true)}
          >
            <span className="mf-studio-ico">
              <Icon name="upload" size={18} />
            </span>
            <b>Upload Plugin, Mod or World</b>
            <p>
              Drop a custom .jar plugin/mod or .zip world/datapack to upload straight into your server’s
              folder.
            </p>
            <span className="mf-studio-go">
              Upload file <Icon name="arrr" size={13} />
            </span>
          </button>
        </div>
      </section>

      <section aria-label="My submissions">
        <div className="mf-sub-bar">
          <div className="mf-studio-h" style={{ marginBottom: 0 }}>
            <h2>{copy('My submissions', 'ההגשות שלי')}</h2>
            <p>{presets.length ? `${presets.length} presets & bundles` : 'Nothing published yet'}</p>
          </div>
          {presets.length > 0 ? (
            <div className="mf-seg" role="group" aria-label="Filter submissions by status">
              {(
                [
                  ['all', 'All'],
                  ['published', 'Published'],
                  ['pending', 'Pending'],
                  ['draft', 'Drafts'],
                  ['rejected', 'Needs changes'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={statusFilter === id}
                  onClick={() => setStatusFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {mine.isPending ? (
          <Skeleton w="100%" h={140} />
        ) : mine.isError ? (
          <EmptyState
            icon="layers"
            title={copy('Couldn’t load submissions', 'טעינת ההגשות נכשלה')}
            actions={
              <button type="button" className="mf-btn" onClick={() => void mine.refetch()}>
                {copy('Retry', 'נסה שוב')}
              </button>
            }
          >
            {mine.error.message}
          </EmptyState>
        ) : mine.data === null ? (
          <EmptyState icon="layers" title={copy('Submissions aren’t available', 'ההגשות לא זמינות')} />
        ) : visiblePresets.length === 0 ? (
          <EmptyState
            icon="layers"
            title={presets.length ? 'No submissions in this status' : 'No submissions yet'}
          >
            {presets.length
              ? 'Switch the status filter above to see your other submissions.'
              : 'Use Publish Server Preset or Create Add-on Bundle above to share your first creation.'}
          </EmptyState>
        ) : (
          <div className="mf-sub-list">
            {visiblePresets.map((p) => {
              const st = (p.status ?? 'draft') as PresetStatus;
              return (
                <div key={p.id} className="mf-sub-row">
                  <ItemIcon title={p.name} url={p.cover_url} icon={p.kind === 'bundle' ? 'box' : 'layers'} />
                  <div className="mf-sub-main">
                    <div className="mf-sub-top">
                      <b dir="auto">
                        <Link to="/market/presets/$slug" params={{ slug: p.slug }}>
                          {p.name}
                        </Link>
                      </b>
                      <span className="mf-sub-ver">v{p.version}</span>
                      <span className={`mf-sub-st ${st}`}>{STATUS_LABEL[st] ?? st}</span>
                    </div>
                    <div className="mf-sub-meta">
                      <span>{softwareName(p.software)}</span>
                      <span>·</span>
                      <span>{p.kind === 'bundle' ? 'Bundle' : 'Preset'}</span>
                      <span>·</span>
                      <span>{compactNumber(p.downloads ?? 0)} installs</span>
                    </div>
                  </div>
                  <div className="mf-sub-acts">
                    {st === 'draft' || st === 'rejected' ? (
                      <button
                        type="button"
                        className="mf-btn xs pri"
                        disabled={submittingId === p.id}
                        onClick={() => void doSubmit(p)}
                      >
                        {submittingId === p.id ? 'Submitting…' : 'Submit for review'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="mf-btn xs ghost"
                      aria-label={`Delete ${p.name}`}
                      onClick={() => setDeleting(p)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <EditProfileDialog
        open={editOpen}
        initName={displayName}
        initBio={profile?.bio ?? ''}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          refresh();
        }}
      />

      <PublishWizard
        open={pubOpen}
        onClose={() => {
          setPubOpen(false);
          refresh();
        }}
        source={
          target
            ? {
                server: target.server,
                serverName: target.serverName,
                instance: target.instance,
                software: target.software ? softwareName(target.software) : null,
                version: target.version,
              }
            : null
        }
      />

      <BundleDialog
        open={bundleOpen}
        defaultSoftware={target?.software ?? 'paper'}
        defaultVersion={target?.version ?? '1.21.4'}
        onClose={() => setBundleOpen(false)}
        onPublished={() => {
          setBundleOpen(false);
          refresh();
        }}
      />

      <ServerUploadDialog
        open={uploadOpen}
        servers={t.servers}
        defaultServer={target?.server ?? t.servers[0]?.uuid_short ?? ''}
        onClose={() => setUploadOpen(false)}
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting ? `Delete ${deleting.name}?` : 'Delete submission?'}
        description="This removes it from the marketplace and your profile. Servers that already installed it keep their files."
        confirmLabel="Delete"
        tone="bad"
        onConfirm={doDelete}
      />
    </div>
  );
}

function EditProfileDialog({
  open,
  initName,
  initBio,
  onClose,
  onSaved,
}: {
  open: boolean;
  initName: string;
  initBio: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(initName);
  const [bio, setBio] = useState(initBio);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await putMyProfile(name.trim(), bio.trim());
      toast({ title: 'Profile updated', tone: 'ok' });
      onSaved();
    } catch (e) {
      toast({ title: 'Could not save profile', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      title="Edit creator profile"
      description="Shown on your published presets, bundles, and public creator page."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={name.trim().length < 2 || name.trim().length > 40}
            onClick={() => void save()}
          >
            Save profile
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        <Field label="Display name" hint="2–40 characters">
          {({ id }) => (
            <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          )}
        </Field>
        <Field label="Bio" hint="Up to 1,000 characters">
          {({ id }) => (
            <textarea
              id={id}
              className="h0-ta"
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={1000}
              placeholder="Tell server owners what you build…"
            />
          )}
        </Field>
      </div>
    </RichDialog>
  );
}

function BundleDialog({
  open,
  defaultSoftware,
  defaultVersion,
  onClose,
  onPublished,
}: {
  open: boolean;
  defaultSoftware: string;
  defaultVersion: string;
  onClose: () => void;
  onPublished: () => void;
}) {
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [software, setSoftware] = useState(defaultSoftware || 'paper');
  const [mcVer, setMcVer] = useState(defaultVersion || '1.21.4');
  const [kind, setKind] = useState<CategoryId>('plugin');
  const [visibility, setVisibility] = useState<'public' | 'unlisted'>('public');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ManifestComponent[]>([]);
  const [busy, setBusy] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const mcVers = useMcVersions(software.toUpperCase());

  const results = useQuery({
    queryKey: ['market', 'bundle-pick', kind, q],
    queryFn: ({ signal }) =>
      searchCatalog(kind === 'world' ? 'curseforge' : 'modrinth', { category: kind, q: q.trim() }, signal),
    enabled: open && q.trim().length >= 2,
    retry: false,
  });

  const addItem = async (l: Listing) => {
    const prov = (kind === 'world' ? 'curseforge' : (l.provider ?? 'modrinth')) as ProviderId;
    if (items.some((x) => x.provider === prov && x.project === l.project_id)) return;
    setPickingId(l.project_id);
    try {
      const vs = await getVersions(prov, l.project_id, { category: kind, gameVersion: mcVer || undefined });
      const v = vs?.[0];
      setItems((cur) => [
        ...cur,
        {
          id: `${prov}:${l.project_id}`,
          category: kind,
          provider: prov,
          project: l.project_id,
          version: v?.id ?? 'latest',
          required: true,
          title: l.title,
          icon_url: l.icon_url ?? null,
        },
      ]);
      setQ('');
    } catch (e) {
      toast({ title: 'Could not resolve version', description: (e as Error).message, tone: 'error' });
    } finally {
      setPickingId(null);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      await publishPreset({
        name: name.trim(),
        summary: summary.trim(),
        body: '',
        tags: [kind],
        kind: 'bundle',
        visibility,
        version: version.trim(),
        changelog: 'Initial release',
        manifest: {
          schema: 'h0preset/1',
          name: name.trim(),
          version: version.trim(),
          game: 'minecraft',
          software: { id: software, version: mcVer },
          components: items,
          properties: {},
          files: [],
        },
      });
      toast({
        title: visibility === 'public' ? 'Submitted for moderation review' : 'Unlisted bundle published',
        tone: 'ok',
      });
      setName('');
      setSummary('');
      setItems([]);
      onPublished();
    } catch (e) {
      toast({ title: 'Publish failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const valid =
    name.trim().length >= 3 &&
    /^\d+\.\d+\.\d+$/.test(version.trim()) &&
    items.length > 0 &&
    !!software &&
    !!mcVer;

  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title="Create marketplace bundle"
      description="Bundle plugins, mods, worlds, datapacks, or resource packs for one-click install."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} disabled={!valid} onClick={() => void submit()}>
            {visibility === 'public' ? 'Submit for review' : 'Publish unlisted'}
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
          <Field label="Name" hint="3–48 characters">
            {({ id }) => (
              <Input
                id={id}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Survival Essentials Pack"
              />
            )}
          </Field>
          <Field label="Version">
            {({ id }) => (
              <Input
                id={id}
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0.0"
              />
            )}
          </Field>
        </div>
        <Field label="One-line summary">
          {({ id }) => (
            <Input
              id={id}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={120}
              placeholder="Core plugins, claims, and a starter spawn world"
            />
          )}
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <Field label="Server software">
            {() => (
              <Select
                label="Server software"
                value={software}
                onChange={setSoftware}
                options={[
                  { value: 'paper', label: 'Paper' },
                  { value: 'purpur', label: 'Purpur' },
                  { value: 'folia', label: 'Folia' },
                  { value: 'fabric', label: 'Fabric' },
                  { value: 'neoforge', label: 'NeoForge' },
                  { value: 'forge', label: 'Forge' },
                  { value: 'vanilla', label: 'Vanilla' },
                ]}
              />
            )}
          </Field>
          <Field label="Minecraft">
            {() => (
              <Select
                label="Minecraft version"
                value={mcVer}
                onChange={setMcVer}
                options={
                  mcVers.data?.slice(0, 20).map((v) => ({ value: v.id, label: v.id })) ?? [
                    { value: mcVer, label: mcVer },
                  ]
                }
              />
            )}
          </Field>
          <Field label="Visibility">
            {() => (
              <Select
                label="Visibility"
                value={visibility}
                onChange={(v) => setVisibility(v as 'public' | 'unlisted')}
                options={[
                  { value: 'public', label: 'Public (reviewed)' },
                  { value: 'unlisted', label: 'Unlisted' },
                ]}
              />
            )}
          </Field>
        </div>

        <Field label="Add items to bundle">
          {({ id }) => (
            <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 8 }}>
              <Select
                label="Item kind"
                value={kind}
                onChange={(v) => setKind(v as CategoryId)}
                options={BUNDLE_KINDS}
              />
              <Input
                id={id}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Search ${BUNDLE_KINDS.find((x) => x.value === kind)?.label.toLowerCase()}…`}
              />
            </div>
          )}
        </Field>

        {q.trim().length >= 2 && (results.data?.hits?.length ?? 0) > 0 ? (
          <div className="mf-up-picks">
            {(results.data?.hits ?? []).slice(0, 5).map((h) => (
              <div key={h.project_id} className="mf-up-pick">
                <span>
                  <b>{h.title}</b> <small className="mute">by {h.author}</small>
                </span>
                <Button size="sm" busy={pickingId === h.project_id} onClick={() => void addItem(h)}>
                  Add
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        {items.length > 0 ? (
          <div className="mf-up-picks" role="list" aria-label="Included items">
            {items.map((it) => (
              <div key={`${it.provider}:${it.project}`} className="mf-up-pick">
                <span>
                  <b>{it.title || it.project}</b>{' '}
                  <small className="mute">
                    {it.category} · {it.version}
                  </small>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setItems((cur) =>
                      cur.filter((x) => !(x.provider === it.provider && x.project === it.project)),
                    )
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </RichDialog>
  );
}

function ServerUploadDialog({
  open,
  servers,
  defaultServer,
  onClose,
}: {
  open: boolean;
  servers: { uuid: string; uuid_short: string; name: string }[];
  defaultServer: string;
  onClose: () => void;
}) {
  const [server, setServer] = useState(defaultServer);
  const [kind, setKind] = useState<UploadKind>('plugin');
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const meta = UPLOAD_TARGETS.find((x) => x.id === kind) ?? {
    id: 'plugin' as UploadKind,
    label: 'Plugin (.jar)',
    dir: '/plugins',
    accept: '.jar',
    hint: 'Uploaded directly into /plugins on the selected server',
    icon: 'plug' as IconName,
  };
  const chosenServer = server || servers[0]?.uuid_short || '';

  const startUpload = async () => {
    if (!file || !chosenServer) return;
    setPct(0);
    try {
      await uploadFile(uploadTransport(chosenServer), {
        file,
        directory: meta.dir,
        path: file.name,
        onProgress: (sent, total) => setPct(total ? Math.round((sent / total) * 100) : 100),
      });
      toast({
        title: `Uploaded ${file.name}`,
        description: `Saved to ${meta.dir}`,
        tone: 'ok',
      });
      setFile(null);
      setPct(null);
      onClose();
    } catch (e) {
      toast({ title: 'Upload failed', description: (e as Error).message, tone: 'error' });
      setPct(null);
    }
  };

  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title="Upload plugin, mod, or world"
      description="Upload a custom .jar or .zip directly to your server."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pct !== null}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={pct !== null}
            disabled={!file || !chosenServer}
            onClick={() => void startUpload()}
          >
            {pct !== null ? `Uploading ${pct}%` : 'Upload'}
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        {servers.length === 0 ? (
          <EmptyState icon="box" title="No servers yet">
            Create a server first to upload plugins, mods, or worlds directly.
          </EmptyState>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Target server">
                {() => (
                  <Select
                    label="Target server"
                    value={chosenServer}
                    onChange={setServer}
                    options={servers.map((s) => ({ value: s.uuid_short, label: s.name }))}
                  />
                )}
              </Field>
              <Field label="Content type">
                {() => (
                  <Select
                    label="Content type"
                    value={kind}
                    onChange={(v) => setKind(v as UploadKind)}
                    options={UPLOAD_TARGETS.map((x) => ({ value: x.id, label: x.label }))}
                  />
                )}
              </Field>
            </div>
            <label
              className={`mf-up-drop${drag ? ' drag' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files?.[0];
                if (f) setFile(f);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept={meta.accept}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <Icon name={meta.icon} size={20} />
              <b>{file ? file.name : `Drop ${meta.accept} file here or click to choose`}</b>
              <small>
                {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · destination ${meta.dir}` : meta.hint}
              </small>
            </label>
            {pct !== null ? (
              <div
                className="mf-up-prog"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <i style={{ width: `${pct}%` }} />
              </div>
            ) : null}
          </>
        )}
      </div>
    </RichDialog>
  );
}
