// The first instance of a new server (shared by the admin's Create server and the self-serve New server): once the
// server's own install has finished, the chosen software is installed from MCJars as the active instance, and a
// preset's add-ons, settings and world are applied (client routes only). Self-serve servers finish their install
// after the dialog is gone, so the choice waits in this browser (`h0:first:<server>`) and ServerLayout runs it when
// the setup is ready.
import { fetchBuilds, fetchVersions } from '@h0/core/mcjars';
import { applyPreset, installFromMcjars } from './api';

export interface FirstSetup {
  type: string;
  slug: string;
  name: string;
  version: string;
  java: number | null;
  /** a chosen MCJars build, or null for the newest */
  build: number | null;
  buildName: string | null;
}
export interface FirstTarget {
  uuid: string;
  image: string;
  images: string[];
  canImage: boolean;
}
export interface PendingFirst {
  first: FirstSetup;
  preset: { slug: string; name: string } | null;
  start: boolean;
}

export const FIRST_NAME = 'Default';
export const FIRST_SLUG = 'default';

/** Installs the first instance, then the preset. `onPhase` reports 'inst' and 'preset' as they begin. Returns the
 * instance's folder name (a modpack installs into it next). The first instance is always "Default" in `default`
 * (owner, 2026-11-25); the owner renames it on the Instances page after the server exists. */
export async function runFirstInstall(
  server: FirstTarget,
  f: FirstSetup,
  preset: { slug: string; name: string } | null,
  o: {
    start: boolean;
    onPhase?: (p: 'inst' | 'inst-ok' | 'preset' | 'preset-ok') => void;
    onStep?: (s: string) => void;
    /** runs inside the new instance folder before the software is downloaded (an uploaded pack zip) */
    prepare?: (slug: string) => Promise<void>;
  },
) {
  o.onPhase?.('inst');
  let build = f.build;
  let java = f.java;
  if (!build) {
    const vs = await fetchVersions(f.type);
    const v = vs.find((x) => x.id === f.version);
    if (!v) throw new Error(`MCJars has no ${f.name} ${f.version}.`);
    java = v.java;
    build = (await fetchBuilds(f.type, f.version))[0]?.id ?? null;
    if (!build) throw new Error(`MCJars has no build of ${f.name} ${f.version}.`);
  }
  const slug = FIRST_SLUG;
  const prepare = o.prepare;
  const name = FIRST_NAME;
  await installFromMcjars(server.uuid, {
    slug,
    meta: {
      name,
      created: new Date().toISOString(),
      origin: preset ? `preset ${preset.slug}` : 'create server',
    },
    type: f.type,
    software: f.slug,
    version: f.version,
    build,
    java,
    active: false,
    makeActive: true,
    currentImage: server.image,
    images: server.images,
    canImage: server.canImage,
    start: o.start && !preset,
    onStep: o.onStep ?? (() => undefined),
    prepare: prepare ? () => prepare(slug) : undefined,
  });
  o.onPhase?.('inst-ok');
  if (preset) {
    o.onPhase?.('preset');
    await applyPreset(server.uuid, preset.slug, slug, name, o.onStep ?? (() => undefined));
    o.onPhase?.('preset-ok');
  }
  return slug;
}

const key = (server: string) => `h0:first:${server.slice(0, 8)}`;

export function rememberFirst(server: string, p: PendingFirst) {
  try {
    localStorage.setItem(key(server), JSON.stringify(p));
  } catch {
    // private window: the server still works; the owner adds the software from Instances
  }
}

export function pendingFirst(server: string): PendingFirst | null {
  try {
    const v = localStorage.getItem(key(server));
    return v ? (JSON.parse(v) as PendingFirst) : null;
  } catch {
    return null;
  }
}

export function forgetFirst(server: string) {
  try {
    localStorage.removeItem(key(server));
  } catch {
    // nothing to clear
  }
}
