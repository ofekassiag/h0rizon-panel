// Marketplace › a creator (design system CreatorProfile, `.cpf`): banner, avatar, name with Verified, joined line,
// bio, stats strip, line tabs per kind they publish, and the same `.gc` cards as MarketplaceHome; About on the side.
// Two sources: an H0rizon publisher (someone on this panel, `h0rizon/<user uuid>`, with their presets; "My profile"
// in the account menu opens your own and swaps Follow for Edit profile, edited in place, not in a dialog) and a
// Modrinth or Hangar author (`modrinth/<id>`, their projects). Follow and Followers come from the extension v1.0
// (`market/{provider}/authors/{author}/follow`); without it both are hidden. "On your servers" counts their projects
// in your library (`market/library`, every server you can open); cards say whether they fit the Install into target
// and Install or Set up in place. More (dots) > Report sends a publisher report to Admin > Moderation. Left out
// (DESIGN_GAPS): links, team, location, pinned project and recent releases.
// [Verified: extension routes/community.rs publisher, put_me; GET …/market/{provider}/authors/{author}.]

import type { ProviderId } from '@h0/core/market';
import type { CategoryId } from '@h0/core/marketCatalog';
import {
  type CreatorProfile,
  compactNumber,
  getCreator,
  getPublisher,
  httpsOnly,
  isProvider,
  type Listing,
  type PresetCard,
  putMyProfile,
} from '@h0/core/marketCatalog';
import { hueOf, type QuickCompat } from '@h0/core/marketCompat';
import { getLibrary } from '@h0/core/marketEngine';
import {
  Button,
  EmptyState,
  Field,
  Icon,
  IconButton,
  type IconName,
  Input,
  Menu,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useFollow, useSetFollow } from '@/api/extras';
import { useAccount } from '@/api/queries';
import { ReportDialog, type ReportTarget } from './Community';
import { compat, useChecks } from './checked';
import { Mosaic } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { useMarketTarget } from './target';

const KIND: Record<string, { label: string; icon: IconName }> = {
  plugin: { label: 'Plugins', icon: 'plug' },
  mod: { label: 'Mods', icon: 'box' },
  modpack: { label: 'Modpacks', icon: 'archive' },
  datapack: { label: 'Datapacks', icon: 'file' },
  resourcepack: { label: 'Resource packs', icon: 'star' },
  preset: { label: 'Presets', icon: 'layers' },
};
const ONE: Record<string, string> = {
  plugin: 'Plugin',
  mod: 'Mod',
  modpack: 'Modpack',
  datapack: 'Datapack',
  resourcepack: 'Resource pack',
  preset: 'Preset',
};

interface Card {
  key: string;
  kind: string;
  title: string;
  description: string;
  downloads: number;
  icon?: string | null;
  /** the item page, for marketplace projects (presets have no page yet) */
  open?: { provider: string; id: string };
  listing?: Listing;
  preset?: PresetCard;
}
interface Profile {
  name: string;
  bio: string;
  verified: boolean;
  joined?: string | null;
  avatar?: string | null;
  cards: Card[];
}

const fromPublisher = (p: {
  publisher: { name: string; bio: string; verified: boolean; joined: string };
  presets: PresetCard[];
}): Profile => ({
  name: p.publisher.name,
  bio: p.publisher.bio,
  verified: p.publisher.verified,
  joined: p.publisher.joined,
  cards: p.presets.map((c) => ({
    key: c.id,
    kind: 'preset',
    title: c.name,
    description: c.summary,
    downloads: c.downloads,
    icon: c.cover_url,
    preset: c,
  })),
});
const fromCreator = (provider: string, c: CreatorProfile): Profile => ({
  name: c.author.name,
  bio: c.author.bio ?? '',
  verified: false,
  joined: c.author.joined,
  avatar: c.author.avatar_url,
  cards: c.projects.map((l: Listing) => ({
    key: l.project_id,
    kind: l.category ?? 'plugin',
    title: l.title,
    description: l.description,
    downloads: l.downloads,
    icon: l.icon_url,
    open: { provider: l.provider ?? provider, id: l.slug || l.project_id },
    listing: { ...l, provider: (l.provider ?? provider) as ProviderId },
  })),
});

const initials = (n: string) =>
  n
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || n.slice(0, 2).toUpperCase();
const month = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;

export function CreatorPage() {
  useChecks();
  const { provider, id } = useParams({ strict: false }) as { provider: string; id: string };
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  // everything installed on servers you can open (null without the engine: no stat, no Installed chips)
  const lib = useQuery({ queryKey: ['market', 'library'], queryFn: () => getLibrary(), retry: false });
  const me = useAccount().data;
  const mine = provider === 'h0rizon' && me?.uuid === id;
  const qc = useQueryClient();
  const key = ['market', 'creator', provider, id];
  const q = useQuery({
    queryKey: key,
    queryFn: async ({ signal }): Promise<Profile | null> => {
      if (provider === 'h0rizon') {
        const p = await getPublisher(id, signal);
        return p ? fromPublisher(p) : null;
      }
      if (!isProvider(provider)) return null;
      const c = await getCreator(provider, id, signal);
      return c ? fromCreator(provider, c) : null;
    },
    retry: false,
  });
  // extension v1.0: follow state and followers (null = not installed: no Follow, no Followers stat)
  const follow = useFollow(provider, id, !!q.data);
  const [tab, setTab] = useState('all');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await putMyProfile(name.trim(), bio.trim());
      toast({ title: 'Profile saved', tone: 'ok' });
      setEditing(false);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t save your profile', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast({ title: 'Link copied', tone: 'ok' });
    } catch {
      toast({ title: 'Couldn’t copy the link', tone: 'error' });
    }
  };

  if (q.isPending)
    return (
      <div className="cpf" aria-busy="true">
        <Skeleton w="100%" h={180} />
        <Skeleton w={260} h={32} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  const p = q.data;
  if (q.isError || !p)
    return (
      <div className="cpf">
        <EmptyState icon="users" title="This profile isn’t here">
          {q.isError ? (q.error as Error).message : 'It may have been removed, or the link is wrong.'}{' '}
          <Link className="lnk" to="/market">
            Back to the marketplace
          </Link>
        </EmptyState>
      </div>
    );
  const hue = hueOf(p.name);
  const kinds = [...new Set(p.cards.map((c) => c.kind))];
  const shown = tab === 'all' ? p.cards : p.cards.filter((c) => c.kind === tab);
  const downloads = p.cards.reduce((a, c) => a + (c.downloads || 0), 0);
  const avatar = httpsOnly(p.avatar);
  const installed = new Set((lib.data ?? []).map((r) => `${r.provider}:${r.project_id}`));
  const isInstalled = (c: Card) =>
    !!c.listing && installed.has(`${c.listing.provider}:${c.listing.project_id}`);
  const onServers = lib.data ? p.cards.filter(isInstalled).length : null;
  const fit = (c: Card): QuickCompat | null =>
    c.preset
      ? presetFit(c.preset, target)
      : c.listing
        ? compat(c.listing, c.kind as CategoryId, target)
        : null;
  const act = (c: Card, v: QuickCompat) => {
    if (c.preset) {
      const srv = target && t.targets.some((x) => x.instance) ? target.server : null;
      if (!srv) {
        toast({
          title: 'Presets need a server with instances',
          description: 'Pick a server with instances under Install into.',
          tone: 'error',
        });
        return;
      }
      void navigate({
        to: '/servers/$id/instances',
        params: { id: srv },
        search: { preset: c.preset.slug } as never,
      });
    } else if (c.listing && v.action === 'install')
      setInstall({
        provider: c.listing.provider as ProviderId,
        project_id: c.listing.project_id,
        title: c.title,
        category: c.kind as CategoryId,
        author: p.name,
        downloads: c.downloads,
        icon: httpsOnly(c.icon),
      });
  };
  const reportRef = provider === 'h0rizon' ? id : `${provider}/${id}`;
  return (
    <div className="cpf">
      {/* the pixel banner of the fused Marketplace (D-046) */}
      <div
        className="cpf-ban cov mkf"
        style={{ ['--h' as string]: hue, position: 'relative', overflow: 'hidden' }}
        aria-hidden="true"
      >
        <Mosaic seed={p.name} cols={48} rows={8} />
      </div>
      <div className="cpf-hd">
        <span className="cpf-av cov" style={{ ['--h' as string]: hue }}>
          {avatar ? <img src={avatar} alt="" width={112} height={112} /> : initials(p.name)}
        </span>
        <div className="cpf-id">
          <h2>
            {p.name}
            {p.verified ? (
              <span className="vf">
                <Icon name="check" size={12} />
                Verified
              </span>
            ) : null}
          </h2>
          <div className="hdl">
            {provider === 'h0rizon' ? 'On this panel' : provider === 'hangar' ? 'Hangar' : 'Modrinth'}
            {month(p.joined) ? ` · joined ${month(p.joined)}` : ''}
          </div>
        </div>
        <div className="cpf-acts">
          {mine && !editing ? (
            <Button
              variant="primary"
              icon="edit"
              onClick={() => {
                setName(p.name);
                setBio(p.bio);
                setEditing(true);
              }}
            >
              Edit profile
            </Button>
          ) : null}
          {mine ? null : <FollowButton provider={provider} author={id} />}
          <Button variant="outline" icon="out" onClick={() => void share()}>
            Share
          </Button>
          {mine ? null : (
            <Menu
              trigger={<IconButton icon="dots" variant="outline" label="More" />}
              items={[
                {
                  label: `Report ${p.name}`,
                  icon: 'shield',
                  onSelect: () =>
                    setReporting({ kind: 'publisher', ref: reportRef, name: `the creator ${p.name}` }),
                },
              ]}
            />
          )}
        </div>
      </div>
      <div className="cpf-bio">
        {editing ? (
          <div style={{ display: 'grid', gap: 12 }}>
            <Field label="Name people see" hint="2 to 40 characters.">
              {({ id: fid }) => (
                <Input id={fid} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
              )}
            </Field>
            <Field label="About you" hint="A few lines about what you make. Optional.">
              {({ id: fid }) => (
                <textarea
                  id={fid}
                  className="inp"
                  rows={3}
                  maxLength={1000}
                  style={{ height: 'auto', padding: 10, resize: 'vertical' }}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              )}
            </Field>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                variant="primary"
                busy={busy}
                disabled={name.trim().length < 2}
                onClick={() => void save()}
              >
                Save
              </Button>
              <Button variant="outline" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <p>{p.bio || (mine ? 'Tell people what you make: press Edit profile.' : 'No bio yet.')}</p>
          </div>
        )}
        <div className="cpf-st">
          <div>
            <b>{p.cards.length}</b>
            <small>Projects</small>
          </div>
          <div>
            <b>{compactNumber(downloads)}</b>
            <small>Downloads</small>
          </div>
          {follow.data ? (
            <div>
              <b>{compactNumber(follow.data.followers)}</b>
              <small>{follow.data.followers === 1 ? 'Follower' : 'Followers'}</small>
            </div>
          ) : null}
          {onServers != null ? (
            <div>
              <b>{onServers}</b>
              <small>On your servers</small>
            </div>
          ) : null}
        </div>
      </div>
      <div className="cpf-tabs" role="tablist" aria-label="Projects">
        {[
          ['all', 'All', p.cards.length] as const,
          ...kinds.map((k) => [k, KIND[k]?.label ?? k, p.cards.filter((c) => c.kind === k).length] as const),
        ].map(([v, label, n]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}>
            {label} <small>{n}</small>
          </button>
        ))}
      </div>
      <div className="cpf-g">
        <div className="cpf-main">
          {shown.length ? (
            <div className="cpf-grid">
              {shown.map((c) => {
                const v = fit(c);
                const own = isInstalled(c);
                return (
                  <article className="gc" key={c.key}>
                    {c.open ? (
                      <Link
                        className="h0-cardbtn"
                        aria-label={`Open ${c.title}`}
                        to="/market/$provider/$id"
                        params={{ provider: c.open.provider, id: c.open.id }}
                        search={{ category: c.kind } as never}
                      />
                    ) : null}
                    <span className="cov" style={{ ['--h' as string]: hueOf(c.title) }}>
                      {httpsOnly(c.icon) ? (
                        <img
                          src={httpsOnly(c.icon) ?? ''}
                          alt=""
                          loading="lazy"
                          width={56}
                          height={56}
                          style={{ borderRadius: 12 }}
                        />
                      ) : (
                        <Icon name={KIND[c.kind]?.icon ?? 'plug'} size={26} />
                      )}
                      <span className="typ">{ONE[c.kind] ?? c.kind}</span>
                      {own ? (
                        <span className="own">
                          <span className="dot running" />
                          Installed
                        </span>
                      ) : null}
                    </span>
                    <div className="gc-b">
                      <b>{c.title}</b>
                      <span className="by">by {p.name}</span>
                      <p>{c.description}</p>
                      {v && target ? (
                        <span className={`cmp ${v.tone}`}>
                          <Icon name={v.tone === 'ok' ? 'check' : v.tone === 'no' ? 'x' : 'help'} size={13} />
                          {v.text}
                        </span>
                      ) : null}
                      <div className="gc-f">
                        <span className="dl">
                          <Icon name="download" size={12} />
                          {compactNumber(c.downloads)}
                        </span>
                        <span className="grow" />
                        {v && target && !own && v.action === 'install' ? (
                          <Button
                            variant="accent"
                            onClick={() => act(c, v)}
                            aria-label={`Install ${c.title}`}
                          >
                            Install
                          </Button>
                        ) : v && target && v.action === 'setup' && c.preset ? (
                          <Button
                            variant="outline"
                            onClick={() => act(c, v)}
                            aria-label={`Set up ${c.title}`}
                          >
                            Set up
                          </Button>
                        ) : c.open ? (
                          <span className="pbtn ol">View</span>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState icon="spark" title={mine ? 'Nothing published yet' : 'Nothing here yet'}>
              {mine ? 'Presets you publish from a server show up here for everyone.' : null}
            </EmptyState>
          )}
        </div>
        <aside className="cpf-side">
          <div className="side-h">
            <h3>About</h3>
          </div>
          <dl className="kvl" style={{ margin: 0 }}>
            {month(p.joined) ? (
              <div>
                <dt>Member since</dt>
                <dd>{month(p.joined)}</dd>
              </div>
            ) : null}
            <div>
              <dt>Publishes on</dt>
              <dd>{provider === 'h0rizon' ? 'This panel' : provider === 'hangar' ? 'Hangar' : 'Modrinth'}</dd>
            </div>
            <div>
              <dt>Projects</dt>
              <dd>{p.cards.length}</dd>
            </div>
          </dl>
        </aside>
      </div>
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
    </div>
  );
}

/** A preset fits when the target runs its software and version; otherwise it sets up a new instance. */
function presetFit(
  p: PresetCard,
  target: { software?: string | null; version?: string | null } | null,
): QuickCompat {
  const sw = p.software ?? '';
  const name = `${sw[0]?.toUpperCase() ?? ''}${sw.slice(1)} ${p.version ?? ''}`.trim();
  if (sw && target?.software === sw && target?.version === p.version)
    return { tone: 'ok', text: `Works on ${name}`, action: 'install' };
  return { tone: 'wn', text: `Sets up ${name} as a new instance`, action: 'setup' };
}

/** The account's own creator page (account menu › Profile). */
export const myProfilePath = (uuid: string) => `/market/creators/h0rizon/${uuid}`;

/** Follow / Following (white primary while not following, as the design; outline once following). */
function FollowButton({ provider, author }: { provider: string; author: string }) {
  const q = useFollow(provider, author, true);
  const set = useSetFollow(provider, author);
  if (!q.data) return null;
  const on = q.data.following;
  return (
    <Button
      variant={on ? 'outline' : 'primary'}
      icon={on ? 'check' : 'plus'}
      busy={set.isPending}
      aria-pressed={on}
      onClick={() =>
        set.mutate(!on, {
          onSuccess: (r) =>
            toast({
              title: r.following ? 'Following' : 'Unfollowed',
              description:
                r.following && provider === 'h0rizon'
                  ? 'New presets from them show up in your notifications.'
                  : undefined,
              tone: 'ok',
            }),
          onError: (e) =>
            toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' }),
        })
      }
    >
      {on ? 'Following' : 'Follow'}
    </Button>
  );
}
