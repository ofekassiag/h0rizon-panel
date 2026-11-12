/**
 * Players online over time, recorded in this browser from the extension's status checks (owner request
 * 2026-11-12: "add players to the graph"). Calagopus' resource history has no player counts and the extension
 * doesn't store any, so this only covers the time a panel tab was open on the server; gaps show as gaps.
 * Kept for 7 days in localStorage, at most one sample per minute per server.
 */
export type PlayerSample = { t: number; n: number; max: number };

const KEY = (id: string) => `h0.players.${id}`;
const KEEP_MS = 7 * 86_400_000;
const EVERY_MS = 60_000;

export function readPlayerSamples(serverId: string): PlayerSample[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY(serverId)) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter(
          (x): x is PlayerSample =>
            !!x && typeof x.t === 'number' && typeof x.n === 'number' && typeof x.max === 'number',
        )
      : [];
  } catch {
    return [];
  }
}

export function recordPlayers(serverId: string, n: number, max: number, now = Date.now()): void {
  if (!serverId || !Number.isFinite(n)) return;
  const list = readPlayerSamples(serverId).filter((x) => x.t > now - KEEP_MS);
  const last = list[list.length - 1];
  // within the same minute keep the higher count (a peak is what the chart shows)
  if (last && now - last.t < EVERY_MS) {
    if (n <= last.n && max === last.max) return;
    last.n = Math.max(last.n, n);
    last.max = max;
  } else list.push({ t: now, n, max });
  try {
    localStorage.setItem(KEY(serverId), JSON.stringify(list));
  } catch {
    /* private mode or full: the chart just has no players line */
  }
}

/**
 * Peak players per chart bucket. `starts` are the bucket start times (oldest first, evenly spaced); a bucket
 * with no sample is null so the line breaks there.
 */
export function bucketPlayers(
  samples: readonly PlayerSample[],
  starts: readonly number[],
): (number | null)[] {
  if (!starts.length) return [];
  const step = starts.length > 1 ? (starts[1] as number) - (starts[0] as number) : EVERY_MS;
  const out: (number | null)[] = starts.map(() => null);
  for (const s of samples) {
    const i = Math.floor((s.t - (starts[0] as number)) / step);
    if (i < 0 || i >= starts.length) continue;
    out[i] = Math.max(out[i] ?? 0, s.n);
  }
  return out;
}
