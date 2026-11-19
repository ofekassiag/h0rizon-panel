// Pure helpers for the M7 extras (REBUILD_PLAN §4.6): notification day groups and times, Chunky pre-generation
// (detect the plugin, build its commands, read its progress from the console), the health score history for the
// 7-day sparkline and bands, and "Build N is out".

/* ---------------- notifications ---------------- */

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** NotificationCenter `.ng` groups: Today, Yesterday, Earlier (local time). */
export function dayGroup(iso: string, now = Date.now()): 'Today' | 'Yesterday' | 'Earlier' {
  const t = Date.parse(iso);
  const today = startOfDay(now);
  if (t >= today) return 'Today';
  if (t >= today - DAY) return 'Yesterday';
  return 'Earlier';
}

/** `12:04` today, `Yesterday`, `Wed` this week, else `12 Nov`. */
export function timeLabel(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const today = startOfDay(now);
  if (t >= today)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (t >= today - DAY) return 'Yesterday';
  if (t >= today - 6 * DAY) return d.toLocaleDateString('en-GB', { weekday: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export type NotificationKind =
  | 'crash'
  | 'backup'
  | 'backup_failed'
  | 'update'
  | 'build'
  | 'automation'
  | 'schedule_failed'
  | 'follow';

/** The `.ni .ic` tile: tone (colour only for meaning) and icon. */
export function notificationLook(kind: string): { tone: '' | 'bad' | 'ok' | 'info'; icon: string } {
  switch (kind) {
    case 'crash':
    case 'backup_failed':
    case 'schedule_failed':
      return { tone: 'bad', icon: 'x' };
    case 'backup':
      return { tone: 'ok', icon: 'check' };
    case 'update':
    case 'build':
      return { tone: 'info', icon: 'refresh' };
    case 'automation':
      return { tone: '', icon: 'stop' };
    case 'follow':
      return { tone: '', icon: 'users' };
    // round 4: the health score fell into Poor (extension v1.1)
    case 'health_poor':
      return { tone: 'bad', icon: 'gauge' };
    default:
      return { tone: '', icon: 'bell' };
  }
}

/* ---------------- Chunky pre-generation ---------------- */

/** Chunky (Bukkit/Paper plugin or Fabric/Forge mod) among jar names; its add-ons (ChunkyBorder) don't count. */
export function hasChunky(names: readonly string[]): boolean {
  return names.some((n) => /^chunky[^/]*\.jar$/i.test(n) && !/border/i.test(n));
}

export interface PregenState {
  status: 'running' | 'paused' | 'done' | 'cancelled';
  world: string | null;
  percent: number | null;
  chunks: number | null;
  /** seconds left, from Chunky's ETA */
  eta: number | null;
  /** chunks per second */
  rate: number | null;
}

const hms = (s: string): number | null => {
  const parts = s.split(':').map(Number);
  if (parts.some((x) => !Number.isFinite(x))) return null;
  return parts.reduce((a, x) => a * 60 + x, 0);
};

/**
 * The latest Chunky state in the console. Chunky's messages [Unverified: format from Chunky 1.3/1.4, not checked
 * against a live server]: `[Chunky] Task running for <world>. Processed: 6432 chunks (2.51%), ETA: 0:24:11, Rate:
 * 169.3 cps, Current: -27, 39`, `Task finished for <world>. Processed: …`, `Task paused for <world>.`, `Task
 * cancelled for <world>.`. Lines it doesn't recognise are ignored, so a different wording just shows no progress.
 */
export function chunkyState(lines: readonly string[]): PregenState | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i] ?? '';
    if (!/\[Chunky\]/.test(l)) continue;
    const m = /Task (running|finished|paused|cancelled|stopped|started) for (\S+?)\.?(?:\s|$)/.exec(l);
    if (!m) continue;
    const word = m[1];
    const world = m[2] ?? null;
    const pct = /\((\d+(?:\.\d+)?)%\)/.exec(l);
    const chunks = /Processed: (\d+) chunks/.exec(l);
    const eta = /ETA: ([\d:]+)/.exec(l);
    const rate = /Rate: (\d+(?:\.\d+)?) cps/.exec(l);
    const status: PregenState['status'] =
      word === 'finished'
        ? 'done'
        : word === 'paused'
          ? 'paused'
          : word === 'cancelled' || word === 'stopped'
            ? 'cancelled'
            : 'running';
    return {
      status,
      world,
      percent: pct ? Number(pct[1]) : status === 'done' ? 100 : null,
      chunks: chunks ? Number(chunks[1]) : null,
      eta: eta?.[1] ? hms(eta[1]) : null,
      rate: rate ? Number(rate[1]) : null,
    };
  }
  return null;
}

/**
 * The area Chunky has done, for the lit square on the Worlds map. Chunky's default shape is a square and its
 * default pattern works outwards from the centre, so `chunks` done fill a square of √chunks chunks a side around the
 * centre. An estimate: other patterns (region, loop) fill differently. Null when the count is unknown.
 */
export function pregenArea(
  state: Pick<PregenState, 'chunks' | 'status'> | null,
  centre: { x: number; z: number },
): { x: number; z: number; size: number } | null {
  if (!state || state.chunks == null || state.chunks <= 0 || state.status === 'cancelled') return null;
  return { x: centre.x, z: centre.z, size: Math.sqrt(state.chunks) * 16 };
}

/** Chunks in a square of `radius` blocks around the centre (Chunky's default shape). */
export function chunksFor(radius: number): number {
  const side = Math.ceil(Math.max(0, radius) / 16) * 2;
  return side * side;
}

/** The console commands that start a pre-generation of `world` (folder or dimension id) out to `radius`. */
export function chunkyStart(world: string, centre: { x: number; z: number }, radius: number): string[] {
  if (!/^[A-Za-z0-9_:./-]{1,64}$/.test(world)) throw new Error('Unknown world.');
  const r = Math.round(radius);
  if (!(r >= 16 && r <= 1_000_000)) throw new Error('The radius must be between 16 and 1 000 000 blocks.');
  return [
    `chunky world ${world}`,
    `chunky center ${Math.round(centre.x)} ${Math.round(centre.z)}`,
    `chunky radius ${r}`,
    'chunky start',
  ];
}

export const CHUNKY = {
  pause: ['chunky pause'],
  resume: ['chunky continue'],
  cancel: ['chunky cancel', 'chunky confirm'],
};

/* ---------------- health history ---------------- */

/** Up to `n` points of the score history (mean per slice), oldest first, for the sparkline. */
export function sparkPoints(history: readonly { score: number }[], n = 28): number[] {
  if (history.length <= n) return history.map((h) => h.score);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * history.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * history.length) / n));
    const slice = history.slice(a, b);
    out.push(slice.reduce((s, x) => s + x.score, 0) / slice.length);
  }
  return out;
}

/** Health bands of the design system (0–39 Poor, 40–69 Fair, 70–89 Good, 90–100 Excellent). */
export function bandOf(score: number): { label: string; tone: 'bd' | 'wn' | 'ok'; dot: string } {
  if (score < 40) return { label: 'Poor', tone: 'bd', dot: 'error' };
  if (score < 70) return { label: 'Fair', tone: 'wn', dot: 'starting' };
  if (score < 90) return { label: 'Good', tone: 'ok', dot: 'running' };
  return { label: 'Excellent', tone: 'ok', dot: 'running' };
}

/* ---------------- software builds ---------------- */

/** The build number in what an instance or the log calls the build (`#232`, `232`, `build 232`). */
export function buildNumber(build: string | null | undefined): number | null {
  const b = (build ?? '')
    .trim()
    .replace(/^#/, '')
    .replace(/^build\s*/i, '');
  return /^\d{1,9}$/.test(b) ? Number(b) : null;
}

/** The newest stable build when it is newer than the installed one ("Build 233 is out"), else null. */
export function newerBuild<B extends { number: number | null; experimental: boolean }>(
  builds: readonly B[],
  installed: string | null | undefined,
): B | null {
  const have = buildNumber(installed);
  if (have === null) return null;
  let best: B | null = null;
  for (const b of builds)
    if (!b.experimental && b.number !== null && (!best || b.number > (best.number ?? 0))) best = b;
  return best && (best.number ?? 0) > have ? best : null;
}
