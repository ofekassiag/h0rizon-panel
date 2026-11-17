// Marketplace › a creator (design system CreatorProfile, `.cpf`): banner, avatar, name with Verified, joined line,
// bio, stats strip, line tabs per kind they publish, and the same `.gc` cards as MarketplaceHome; About on the side.
// Two sources: an H0rizon publisher (someone on this panel, `h0rizon/<user uuid>`, with their presets; "My profile"
// in the account menu opens your own and swaps Follow for Edit profile, edited in place, not in a dialog) and a
// Modrinth or Hangar author (`modrinth/<id>`, their projects). Follow and Followers come from the extension v1.0
// (`market/{provider}/authors/{author}/follow`); without it both are hidden. Left out (DESIGN_GAPS): links, team,
// location, pinned project, recent releases, "On your servers" and Report (no data for them yet).
// [Verified: extension routes/community.rs publisher, put_me; GET …/market/{provider}/authors/{author}.]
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
import { hueOf } from '@h0/core/marketCompat';
import { Button, EmptyState, Field, Icon, type IconName, Input, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useFollow, useSetFollow } from '@/api/extras';
import { useAccount } from '@/api/queries';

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
  const { provider, id } = useParams({ strict: false }) as { provider: string; id: string };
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
  return (
    <div className="cpf">
      <div className="cpf-ban cov" style={{ ['--h' as string]: hue }} />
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
              {shown.map((c) => (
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
                  </span>
                  <div className="gc-b">
                    <b>{c.title}</b>
                    <span className="by">by {p.name}</span>
                    <p>{c.description}</p>
                    <div className="gc-f">
                      <span className="dl">
                        <Icon name="download" size={12} />
                        {compactNumber(c.downloads)}
                      </span>
                      <span className="grow" />
                      {c.open ? <span className="pbtn ol">View</span> : null}
                    </div>
                  </div>
                </article>
              ))}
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
    </div>
  );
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
