import type { CategoryId } from './marketCatalog';
import type { Plan } from './marketEngine';

/**
 * Presets (extension v0.8) and community features (v0.9): the client for docs/marketplace-api-presets-community.md.
 * Getters return `null` on 404 so pages can say "needs the marketplace update".
 */
const C = '/api/client/h0rizon/market';
const S = (id: string) => `/api/client/servers/${encodeURIComponent(id)}/h0rizon/market`;
const A = '/api/admin/h0rizon/market';

export interface ManifestComponent {
  id: string;
  category: CategoryId;
  provider: string;
  project: string;
  version: string;
  required: boolean;
  title?: string | null;
  icon_url?: string | null;
}
export interface Manifest {
  schema: 'h0preset/1';
  name: string;
  version: string;
  game: string;
  software: { id: string; version: string; required?: boolean; versions?: string[] };
  java?: { min?: number };
  resources?: { memory_mb?: { min?: number; recommended?: number }; disk_mb?: { min?: number } };
  startup?: { jvm_flags_profile?: string };
  properties?: Record<string, string>;
  components: ManifestComponent[];
  files?: {
    path: string;
    mode: 'replace' | 'merge-yaml' | 'merge-json';
    content?: string;
    sha256?: string;
  }[];
  world?: { provider: string; project: string; version: string; mode: 'new-only' | 'replace' } | null;
}

export interface PresetCard {
  id: string;
  slug: string;
  name: string;
  summary: string;
  tags: string[];
  kind: 'preset' | 'bundle';
  software: string;
  version: string;
  publisher: { uuid: string; name: string; verified: boolean };
  downloads: number;
  rating: { avg: number | null; count: number };
  health: {
    score: number;
    parts: {
      success_rate: number | null;
      crash_rate: number | null;
      days_since_update: number;
      rating: number | null;
    };
  } | null;
  verified_build: boolean;
  /** Made or marked by the panel's admins (round 4); missing on older extensions. */
  official?: boolean;
  cover_url: string | null;
  updated_at: string;
  status?: PresetStatus;
  visibility?: Visibility;
}
export type PresetStatus = 'draft' | 'pending' | 'published' | 'rejected' | 'removed';
export type Visibility = 'private' | 'unlisted' | 'public';

export interface PresetDetail extends PresetCard {
  body: string;
  gallery: { url: string; title?: string | null }[];
  current_version: string;
  versions: { id: string; version: string; changelog: string; created_at: string; status: string }[];
  manifest: Manifest;
  based_on: { slug: string; name: string } | null;
  estimate: { memory_mb_p50: number; players_peak_p90: number; samples: number } | null;
  mine: boolean;
  status: PresetStatus;
  visibility: Visibility;
  reject_reason: string | null;
}

export interface PresetDiff {
  software: { from: string | null; to: string; compatible: boolean; reason?: string };
  components: {
    id: string;
    title: string;
    category: string;
    action: 'add' | 'update' | 'keep' | 'conflict' | 'remove';
    from?: string;
    to?: string;
    required: boolean;
    reason?: string;
  }[];
  files: { path: string; action: 'add' | 'replace' | 'merge'; user_edited: boolean }[];
  properties: { key: string; from: string | null; to: string }[];
  world: { action: 'keep' | 'add' | 'replace'; name?: string };
  kept: string[];
}

export interface Review {
  id: string;
  user_name: string;
  rating: number;
  body: string;
  verified_install: boolean;
  created_at: string;
  mine: boolean;
  /** Phase 3: the rules hold it for a moderator (only its author sees it). */
  held?: boolean;
  held_reason?: string | null;
}
export interface ReviewPage {
  summary: { avg: number | null; count: number; dist: number[] };
  reviews: Review[];
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  public: boolean;
  items_count: number;
  followers: number;
  owner_name: string;
  mine: boolean;
  following?: boolean;
  items?: {
    provider: string;
    project_id: string;
    category: CategoryId;
    title?: string | null;
    icon_url?: string | null;
    note?: string | null;
  }[];
}

export class PresetError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}) {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty */
  }
  return { status: r.status, body };
}
const errText = (b: unknown, f: string) => ((b as { errors?: string[] } | null)?.errors ?? []).join(' ') || f;
async function req<T>(path: string, pick: (b: unknown) => T | undefined, what: string, init?: RequestInit) {
  const { status, body } = await call(path, init);
  if (status === 404) return null;
  const v = status >= 200 && status < 300 ? pick(body) : undefined;
  if (v === undefined) throw new PresetError(errText(body, `${what} failed (${status})`), status);
  return v;
}
/** For writes: a 404 is an error too (the thing or the route is gone). */
async function write<T>(path: string, pick: (b: unknown) => T | undefined, what: string, init: RequestInit) {
  const v = await req(path, pick, what, init);
  if (v === null) throw new PresetError(`${what} failed: not available on this panel`, 404);
  return v;
}
const k =
  <T>(key: string) =>
  (b: unknown) =>
    (b as Record<string, T> | null)?.[key] ?? undefined;
const ok = (b: unknown) => (b ?? {}) as Record<string, unknown>;
const json = (method: string, body?: unknown, idem = false): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  headers: idem ? { 'Idempotency-Key': globalThis.crypto?.randomUUID?.() ?? String(Date.now()) } : undefined,
});
const enc = encodeURIComponent;

/* ---------- presets ---------- */

export function listPresets(
  p: {
    q?: string;
    tag?: string;
    kind?: string;
    software?: string;
    version?: string;
    sort?: string;
    offset?: number;
    limit?: number;
  } = {},
) {
  const u = new URLSearchParams();
  for (const [key, v] of Object.entries(p)) if (v !== undefined && v !== '') u.set(key, String(v));
  return req(
    `${C}/presets${u.size ? `?${u}` : ''}`,
    (b) =>
      Array.isArray((b as { presets?: unknown })?.presets)
        ? (b as { presets: PresetCard[]; total: number })
        : undefined,
    'Loading presets',
  );
}
export const myPresets = () => req(`${C}/presets/mine`, k<PresetCard[]>('presets'), 'Loading your presets');
export const getPreset = (slug: string) =>
  req(`${C}/presets/${enc(slug)}`, k<PresetDetail>('preset'), 'Loading the preset');
export const getPresetVersion = (slug: string, v: string) =>
  req(
    `${C}/presets/${enc(slug)}/versions/${enc(v)}`,
    k<{ id: string; version: string; changelog: string; manifest: Manifest }>('version'),
    'Loading the version',
  );
export const createPreset = (b: {
  name: string;
  summary: string;
  body: string;
  tags: string[];
  kind: 'preset' | 'bundle';
  visibility: Visibility;
  version: string;
  changelog: string;
  manifest: Manifest;
  based_on?: string;
}) => write(`${C}/presets`, k<PresetDetail>('preset'), 'Saving the preset', json('POST', b, true));
export const updatePreset = (
  id: string,
  b: Partial<Pick<PresetDetail, 'name' | 'summary' | 'body' | 'tags' | 'visibility' | 'cover_url'>>,
) => write(`${C}/presets/${enc(id)}`, k<PresetDetail>('preset'), 'Saving the preset', json('PUT', b));
export const addPresetVersion = (id: string, b: { version: string; changelog: string; manifest: Manifest }) =>
  write(
    `${C}/presets/${enc(id)}/versions`,
    k<PresetDetail>('preset'),
    'Publishing the version',
    json('POST', b, true),
  );
export const submitPreset = (id: string) =>
  write(`${C}/presets/${enc(id)}/submit`, k<PresetDetail>('preset'), 'Submitting', json('POST', {}));
export const deletePreset = (id: string) => write(`${C}/presets/${enc(id)}`, ok, 'Deleting', json('DELETE'));
export const remixPreset = (slug: string) =>
  write(`${C}/presets/${enc(slug)}/remix`, k<PresetDetail>('preset'), 'Remixing', json('POST', {}, true));
export const configSuggestions = (path: string) =>
  req(
    `${C}/presets/config-suggestions?path=${enc(path)}`,
    k<{ preset_slug: string; preset_name: string; snippet: string; uses: number }[]>('suggestions'),
    'Loading suggestions',
  );

export const capturePreset = (
  server: string,
  b: { target: string | null; name: string; include_files: string[]; include_properties: boolean },
) =>
  write(
    `${S(server)}/presets/capture`,
    (x) =>
      x && (x as { manifest?: unknown }).manifest
        ? (x as {
            manifest: Manifest;
            secrets: { path: string; line: number; hint: string }[];
            unmatched: { path: string; size: number }[];
          })
        : undefined,
    'Reading the instance',
    json('POST', b),
  );
export const appliedPreset = (server: string, target: string | null) =>
  req(
    `${S(server)}/presets/applied${target ? `?target=${enc(target)}` : ''}`,
    (b) =>
      b && 'applied' in (b as object)
        ? (
            b as {
              applied: null | {
                preset_slug: string;
                preset_name: string;
                version: string;
                latest_version: string;
                update: boolean;
                drift: { path: string; state: 'unchanged' | 'edited' | 'missing' }[];
                applied_at?: string;
              };
            }
          ).applied
        : undefined,
    'Loading the preset',
  );
export const planPreset = (
  server: string,
  b: {
    preset: string;
    version?: string;
    mode: 'create' | 'replace' | 'update';
    target?: string | null;
    new_instance?: { name: string; slug: string; version?: string };
    optional: string[];
    replace_world?: boolean;
    test_boot?: boolean;
  },
) =>
  write(
    `${S(server)}/presets/plan`,
    (x) => (x && (x as { plan?: unknown }).plan ? (x as { plan: Plan; diff: PresetDiff }) : undefined),
    'Planning the preset',
    json('POST', b),
  );

/* ---------- community ---------- */

export const getReviews = (provider: string, id: string, offset = 0) =>
  req(
    `${C}/${enc(provider)}/projects/${enc(id)}/reviews?offset=${offset}`,
    (b) => (b && (b as ReviewPage).summary ? (b as ReviewPage) : undefined),
    'Loading reviews',
  );
export const putReview = (provider: string, id: string, b: { rating: number; body: string }) =>
  write(
    `${C}/${enc(provider)}/projects/${enc(id)}/reviews/mine`,
    k<Review>('review'),
    'Saving your review',
    json('PUT', b),
  );
export const deleteReview = (provider: string, id: string) =>
  write(`${C}/${enc(provider)}/projects/${enc(id)}/reviews/mine`, ok, 'Deleting your review', json('DELETE'));
export type ReportReason = 'malware' | 'broken' | 'spam' | 'inappropriate' | 'copyright' | 'other';
export const report = (b: {
  target_kind: 'listing' | 'review' | 'preset' | 'publisher';
  target_ref: string;
  reason: ReportReason;
  body: string;
}) => write(`${C}/reports`, ok, 'Sending the report', json('POST', b));
export const getPublisher = (uuid: string) =>
  req(
    `${C}/publishers/${enc(uuid)}`,
    (b) =>
      b && (b as { publisher?: unknown }).publisher
        ? (b as {
            publisher: { uuid: string; name: string; bio: string; verified: boolean; joined: string };
            presets: PresetCard[];
          })
        : undefined,
    'Loading the publisher',
  );
export const putPublisherMe = (b: { display_name: string; bio: string }) =>
  write(`${C}/publishers/me`, ok, 'Saving your profile', json('PUT', b));

export const listCollections = (scope: 'mine' | 'public') =>
  req(`${C}/collections?${scope}=true`, k<Collection[]>('collections'), 'Loading collections');
export const getCollection = (id: string) =>
  req(`${C}/collections/${enc(id)}`, k<Collection>('collection'), 'Loading the collection');
export const saveCollection = (
  id: string | null,
  b: {
    name: string;
    description: string;
    public: boolean;
    items: { provider: string; project_id: string; category: CategoryId; note?: string | null }[];
  },
) =>
  write(
    id ? `${C}/collections/${enc(id)}` : `${C}/collections`,
    k<Collection>('collection'),
    'Saving the collection',
    json(id ? 'PUT' : 'POST', b, !id),
  );
export const deleteCollection = (id: string) =>
  write(`${C}/collections/${enc(id)}`, ok, 'Deleting the collection', json('DELETE'));
export const followCollection = (id: string, on: boolean) =>
  write(`${C}/collections/${enc(id)}/follow`, ok, 'Saving', json(on ? 'POST' : 'DELETE'));

/* ---------- moderation (admin) ---------- */

export interface QueueData {
  presets: {
    preset: PresetCard;
    version: string;
    changelog: string;
    manifest: Manifest;
    submitted_at: string;
  }[];
  reports: {
    id: string;
    target_kind: string;
    target_ref: string;
    reason: string;
    body: string;
    reporter_name: string;
    created_at: string;
    /** Phase 3: what a reported review says (null when it's gone). */
    review?: {
      provider: string;
      project_id: string | null;
      rating: number | null;
      body: string | null;
      user_name: string | null;
      hidden: boolean;
    } | null;
  }[];
}
export const getQueue = () =>
  req(
    `${A}/queue`,
    (b) => (b && Array.isArray((b as QueueData).presets) ? (b as QueueData) : undefined),
    'Loading the queue',
  );
export const moderatePreset = (
  id: string,
  action: 'approve' | 'reject' | 'remove' | 'verify-build',
  reason?: string,
) => write(`${A}/presets/${enc(id)}/${action}`, ok, 'Saving', json('POST', { reason }));
export const hideReview = (id: string, reason: string) =>
  write(`${A}/reviews/${enc(id)}/hide`, ok, 'Hiding the review', json('POST', { reason }));
export const moderatePublisher = (
  uuid: string,
  action: 'verify' | 'suspend' | 'unsuspend',
  reason?: string,
) => write(`${A}/publishers/${enc(uuid)}/${action}`, ok, 'Saving', json('POST', { reason }));
export const resolveReport = (id: string, resolution: string) =>
  write(`${A}/reports/${enc(id)}/resolve`, ok, 'Resolving', json('POST', { resolution }));

/* ---------- moderation, phase 3 (D-046; extension src/routes/moderation.rs) ---------- */

export interface ModRules {
  hold_links: boolean;
  word_filter: boolean;
  /** Admins only; players get the rules without it. */
  words?: string[];
  installed_only: boolean;
  import_spigot: boolean;
}
export const DEFAULT_MOD_RULES: ModRules = {
  hold_links: true,
  word_filter: false,
  words: [],
  installed_only: false,
  import_spigot: true,
};
export interface HeldReview {
  id: string;
  provider: string;
  project_id: string;
  user_name: string;
  rating: number;
  body: string;
  reason: string;
  verified_install: boolean;
  held_at: string;
}
export interface ReviewBan {
  user_uuid: string;
  user_name: string;
  reason: string;
  created_at: string;
}
export interface BlockedItem {
  provider: string;
  project_id: string;
  title: string;
  reason: string;
  by: string;
  created_at: string;
}
export interface Moderation {
  held: HeldReview[];
  bans: ReviewBan[];
  blocked: BlockedItem[];
  rules: ModRules;
}
export interface AuditEntry {
  id: number;
  at: string;
  who: string;
  /** What was done: `hide_review`, `approve`, `block`, `publish` (Discover)… */
  action: string;
  detail: Record<string, unknown>;
}

/** null: the panel's extension is older than phase 3. */
export const getModeration = () =>
  req(
    `${A}/moderation`,
    (b) => (b && Array.isArray((b as Moderation).held) ? (b as Moderation) : undefined),
    'Loading moderation',
  );
export const putModRules = (r: ModRules) =>
  write(`${A}/moderation/rules`, k<ModRules>('rules'), 'Saving the rules', json('PUT', r));
export const getAudit = (before?: number) =>
  req(`${A}/audit${before ? `?before=${before}` : ''}`, k<AuditEntry[]>('entries'), 'Loading the audit log');
export const publishReview = (id: string) =>
  write(`${A}/reviews/${enc(id)}/publish`, ok, 'Publishing the review', json('POST'));
export const banReviewer = (reviewId: string, reason: string) =>
  write(`${A}/reviews/${enc(reviewId)}/ban`, ok, 'Saving', json('POST', { reason }));
export const unbanReviewer = (uuid: string) =>
  write(`${A}/review-bans/${enc(uuid)}`, ok, 'Saving', json('DELETE'));
export const blockListing = (b: { provider: string; project_id: string; title: string; reason: string }) =>
  write(`${A}/blocked`, ok, 'Blocking', json('POST', b));
export const unblockListing = (provider: string, project: string) =>
  write(`${A}/blocked/${enc(provider)}/${enc(project)}`, ok, 'Unblocking', json('DELETE'));
/** The rules players may know; the defaults when the extension is older. */
export const getReviewRules = () =>
  req(`${C}/review-rules`, k<ModRules>('rules'), 'Loading the review rules')
    .then((r) => r ?? DEFAULT_MOD_RULES)
    .catch(() => DEFAULT_MOD_RULES);

/* ---------- pure helpers ---------- */

/** Side-by-side comparison of two manifests (§13 #10). */
export function compareManifests(a: Manifest, b: Manifest) {
  const key = (c: ManifestComponent) => `${c.provider}:${c.project}`;
  const am = new Map(a.components.map((c) => [key(c), c]));
  const bm = new Map(b.components.map((c) => [key(c), c]));
  const keys = [...new Set([...am.keys(), ...bm.keys()])];
  const props = [...new Set([...Object.keys(a.properties ?? {}), ...Object.keys(b.properties ?? {})])].sort();
  return {
    software: [`${a.software.id} ${a.software.version}`, `${b.software.id} ${b.software.version}`] as const,
    memory: [
      a.resources?.memory_mb?.recommended ?? a.resources?.memory_mb?.min ?? null,
      b.resources?.memory_mb?.recommended ?? b.resources?.memory_mb?.min ?? null,
    ] as const,
    components: keys
      .map((k2) => ({
        key: k2,
        title: am.get(k2)?.title ?? bm.get(k2)?.title ?? k2,
        a: am.get(k2) ?? null,
        b: bm.get(k2) ?? null,
      }))
      .sort(
        (x, y) =>
          Number(!!y.a && !!y.b) - Number(!!x.a && !!x.b) || String(x.title).localeCompare(String(y.title)),
      ),
    properties: props.map((p) => ({ key: p, a: a.properties?.[p] ?? null, b: b.properties?.[p] ?? null })),
  };
}

/** Client-side mirror of the extension's secret scan, for an early warning in the publish form. */
export const SECRET_RE =
  /(pass(word)?|secret|token|api[-_]?key|private[-_]?key|webhook)\s*[:=]\s*['"]?[^\s'"#]{6,}/i;
export function findSecrets(files: { path: string; content?: string }[]) {
  const out: { path: string; line: number }[] = [];
  for (const f of files)
    (f.content ?? '').split('\n').forEach((l, i) => {
      if (SECRET_RE.test(l)) out.push({ path: f.path, line: i + 1 });
    });
  return out;
}
