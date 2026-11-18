// Terrain for the Worlds map (REBUILD_PLAN §4.6 "World map": browser only, no extension). Region files are read
// through core `files/contents` [Verified: openapi 1.2.9], decoded in a Web Worker (terrain.worker.ts →
// @h0/core/minecraft/region) and cached in IndexedDB by path and modified time, so a region is only read again when
// the server saved it. Large worlds are slow, so only the regions nearest the spawn are drawn at first (BATCH) and
// "Draw more" adds the next batch, up to MAX_REGIONS; files over the view limit are downloaded, above MAX_BYTES skipped.
import { api } from '@h0/core/api/client';
import { coverage, regionTile, TILE } from '@h0/core/minecraft/region';
import { useQueries } from '@tanstack/react-query';
import { files } from '@/features/files/queries';

export const BATCH = 9;
export const MAX_REGIONS = 64;
/** files/contents serves files up to this size; bigger ones are downloaded (regionBytes). */
export const VIEW_MAX = 10 * 1024 * 1024;
/** Region files above this are skipped (a full region is rarely over 40 MiB). */
export const MAX_BYTES = 96 * 1024 * 1024;

export interface RegionFile {
  x: number;
  z: number;
  path: string;
  size: number;
  modified: string;
}

/** Regions to draw: nearest the centre first, `count` of them, skipping files too large to read. */
export function pickRegions(
  all: readonly RegionFile[],
  centre: { x: number; z: number } | null,
  count: number,
): RegionFile[] {
  const cx = (centre?.x ?? 0) / 512;
  const cz = (centre?.z ?? 0) / 512;
  return all
    .filter((r) => r.size > 8192 && r.size <= MAX_BYTES)
    .map((r) => ({ r, d: (r.x + 0.5 - cx) ** 2 + (r.z + 0.5 - cz) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.min(count, MAX_REGIONS))
    .map((x) => x.r);
}

/* ---------------- worker ---------------- */

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (px: Uint8ClampedArray) => void; fail: (e: Error) => void }>();

function decode(buf: ArrayBuffer): Promise<Uint8ClampedArray> {
  if (typeof Worker === 'undefined') return regionTile(new Uint8Array(buf));
  try {
    if (!worker) {
      worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; px?: Uint8ClampedArray; error?: string }>) => {
        const w = waiting.get(e.data.id);
        waiting.delete(e.data.id);
        if (!w) return;
        if (e.data.px) w.ok(e.data.px);
        else w.fail(new Error(e.data.error ?? 'decode failed'));
      };
    }
  } catch {
    return regionTile(new Uint8Array(buf));
  }
  const id = ++seq;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    worker?.postMessage({ id, buf }, [buf]);
  });
}

/* ---------------- IndexedDB cache ---------------- */

const DB = 'h0-terrain';
const STORE = 'tiles';

function idb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function cacheGet(key: string): Promise<Uint8ClampedArray | null> {
  const db = await idb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const q = db.transaction(STORE).objectStore(STORE).get(key);
      q.onsuccess = () => resolve(q.result instanceof Uint8ClampedArray ? q.result : null);
      q.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function cacheSet(key: string, px: Uint8ClampedArray) {
  const db = await idb();
  if (!db) return;
  try {
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(px, key);
  } catch {
    /* storage full or blocked: the tile is simply read again next time */
  }
}

/* ---------------- tiles ---------------- */

/** A tile as a PNG data URL (null when the browser can't draw, e.g. in tests, or nothing in it was readable). */
export function tileUrl(px: Uint8ClampedArray): string | null {
  if (coverage(px) === 0 || typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = TILE;
    c.height = TILE;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px), TILE, TILE), 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * A region file's bytes. files/contents is capped by the panel's `max_file_manager_view_size` (10 MiB here
 * [Verified: live /api/settings]; panel 1.2.9 contents.rs passes it to Wings as max_size), so larger files, or any
 * file contents refuses, come through a signed files/download URL straight from Wings, which has no cap.
 */
export async function regionBytes(server: string, r: RegionFile): Promise<ArrayBuffer | null> {
  if (r.size <= VIEW_MAX) {
    const res = await api.GET('/api/client/servers/{server}/files/contents', {
      params: { path: { server }, query: { file: r.path } },
      parseAs: 'arrayBuffer',
    });
    if (res.response.ok && res.data) return res.data as ArrayBuffer;
  }
  try {
    const slash = r.path.lastIndexOf('/');
    const url = await files.downloadUrl(
      server,
      r.path.slice(0, slash) || '/',
      [r.path.slice(slash + 1)],
      false,
    );
    const res = await fetch(url);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

async function loadTile(server: string, r: RegionFile): Promise<string | null> {
  const key = `${server}|${r.path}|${r.modified}|${r.size}`;
  const hit = await cacheGet(key);
  if (hit) return tileUrl(hit);
  const buf = await regionBytes(server, r);
  if (!buf) return null;
  const px = await decode(buf);
  void cacheSet(key, px);
  return tileUrl(px);
}

/** Terrain tiles by "x,z" for the given regions (missing = still loading, failed, or not drawable). */
export function useTerrain(server: string, regions: readonly RegionFile[], enabled: boolean) {
  const qs = useQueries({
    queries: regions.map((r) => ({
      queryKey: ['server', server, 'terrain', r.path, r.modified, r.size],
      queryFn: () => loadTile(server, r),
      enabled,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 10 * 60_000,
      retry: false,
    })),
  });
  const tiles = new Map<string, string>();
  let pending = 0;
  qs.forEach((q, i) => {
    const r = regions[i];
    if (!r) return;
    if (q.isPending && enabled) pending++;
    if (q.data) tiles.set(`${r.x},${r.z}`, q.data);
  });
  return { tiles, pending };
}
