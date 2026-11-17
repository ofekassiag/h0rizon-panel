/**
 * Instances: several Minecraft installations in one server, one running at a time (HOW_IT_WORKS §7, ADR 0004/0007).
 * Ported from v1 (features/instances/model.ts) and adapted.
 *
 * Contract with the egg "H0rizon Minecraft (multi-instance)" (deploy/eggs/h0rizon-minecraft/install.sh):
 *   /instances/<slug>/.h0/instance.json  written here first, completed by the installer (build, java, installed)
 *   /.h0/install                         slug to install on the next (non-truncating) reinstall
 *   /.h0/active                          slug the launcher (.h0/boot.sh) starts
 */
import { ACTIVE_FILE, INSTANCES_ROOT, SLUG_RE } from './minecraft/gameRoot';

export { ACTIVE_FILE, SLUG_RE };
export const ROOT = INSTANCES_ROOT;
export const VERSION_RE = /^[0-9][0-9A-Za-z.+_-]{0,31}$/;
export const QUEUE_FILE = '/.h0/install';
export const metaPath = (slug: string) => `${ROOT}/${slug}/.h0/instance.json`;

export type SoftwareKind = 'plugins' | 'modded' | 'vanilla' | 'proxy';

/** Software the egg's installer can set up [Verified: deploy/eggs/h0rizon-minecraft/install.sh]. */
export const SOFTWARE = [
  {
    id: 'paper',
    label: 'Paper',
    kind: 'plugins',
    hint: 'Fast, and runs Bukkit and Spigot plugins.',
    takes: 'Plugins',
  },
  {
    id: 'purpur',
    label: 'Purpur',
    kind: 'plugins',
    hint: 'Paper with extra gameplay options.',
    takes: 'Plugins',
  },
  {
    id: 'fabric',
    label: 'Fabric',
    kind: 'modded',
    hint: 'Light mod loader, quick to update.',
    takes: 'Fabric mods',
  },
  {
    id: 'vanilla',
    label: 'Vanilla',
    kind: 'vanilla',
    hint: 'Mojang’s own server, no plugins or mods.',
    takes: 'Datapacks',
  },
] as const satisfies readonly {
  id: string;
  label: string;
  kind: SoftwareKind;
  hint: string;
  takes: string;
}[];
export type SoftwareId = (typeof SOFTWARE)[number]['id'];
export const softwareLabel = (id: string) => SOFTWARE.find((s) => s.id === id)?.label ?? id;

/** Offered as the release list; any release id works (the installer checks it against Mojang's list). */
export const SUGGESTED_VERSIONS = [
  '1.21.10',
  '1.21.8',
  '1.21.4',
  '1.21.1',
  '1.20.6',
  '1.20.4',
  '1.20.1',
  '1.19.4',
  '1.18.2',
  '1.16.5',
  '1.12.2',
  '1.8.9',
];

/** The Java a Minecraft version needs (Mojang's javaVersion: 1.20.5+ → 21, 1.18+ → 17, 1.17 → 16, older → 8). */
export function javaFor(version: string): number {
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(version);
  if (!m) return 21;
  const minor = Number(m[1]);
  const patch = Number(m[2] ?? 0);
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 18) return 17;
  if (minor === 17) return 16;
  return 8;
}

export interface InstanceMeta {
  name: string;
  software: string;
  version: string;
  created?: string;
  build?: string;
  java?: number;
  installed?: string;
  /** H0rizon additions: when it last became active, and where it came from */
  activated?: string;
  origin?: string;
}

export interface Instance {
  slug: string;
  meta: InstanceMeta | null;
}

export type InstanceState = 'active' | 'installing' | 'queued' | 'ready' | 'not-installed' | 'broken';

export function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 31)
    .replace(/-+$/g, '');
  return s.length >= 2 ? s : '';
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export function parseMeta(text: string | null): InstanceMeta | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    if (typeof v !== 'object' || v === null) return null;
    if (typeof v.software !== 'string' || typeof v.version !== 'string') return null;
    return {
      name: typeof v.name === 'string' && v.name.trim() ? v.name : '',
      software: v.software,
      version: v.version,
      created: str(v.created),
      build: str(v.build),
      java: typeof v.java === 'number' && Number.isInteger(v.java) ? v.java : undefined,
      installed: str(v.installed),
      activated: str(v.activated),
      origin: str(v.origin),
    };
  } catch {
    return null;
  }
}

/** Keeps every field of the file (including ones written by the installer we don't know) and applies `patch`. */
export function patchMeta(text: string | null, patch: Partial<InstanceMeta>): string {
  let v: Record<string, unknown> = {};
  try {
    const o = JSON.parse(text ?? '{}');
    if (o && typeof o === 'object') v = o;
  } catch {
    // replaced below
  }
  return `${JSON.stringify({ ...v, ...patch }, null, 2)}\n`;
}

export function instanceState(
  i: Instance,
  ctx: { active: string | null; queued: string | null; serverInstalling: boolean },
): InstanceState {
  if (!i.meta) return 'broken';
  if (ctx.queued === i.slug) return ctx.serverInstalling ? 'installing' : 'queued';
  if (!i.meta.installed) return 'not-installed';
  return ctx.active === i.slug ? 'active' : 'ready';
}

/** The Java major version an image runs (yolks:java_21, …/java:17, eclipse-temurin-21-jre → 0 when unknown). */
export const javaOfImage = (img: string) => Number(/java[_:-]?(\d+)/i.exec(img)?.[1] ?? 0);

/** yolks image for a Java major version (the egg offers 8, 11, 17, 21 and 25; 16 runs on 17). */
export function javaImage(java: number): string {
  const v = java === 16 ? 17 : java;
  return `ghcr.io/ptero-eggs/yolks:java_${v}`;
}

/** `slugify(name)`, made unique against `taken` with a `-2`, `-3`… suffix (still at most 31 characters). */
export function freeSlug(name: string, taken: readonly string[]): string {
  const base = slugify(name);
  if (!base || !taken.includes(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const tail = `-${n}`;
    const s = `${base.slice(0, 31 - tail.length).replace(/-+$/g, '')}${tail}`;
    if (!taken.includes(s)) return s;
  }
  return '';
}

export function validateNew(
  f: { name: string; slug: string; software: string; version: string },
  taken: string[],
): string | null {
  if (!f.name.trim()) return 'Give the instance a name.';
  if (f.name.trim().length > 64) return 'Names are at most 64 characters.';
  if (!SLUG_RE.test(f.slug)) return 'The folder name is 2–31 lowercase letters, digits or dashes.';
  if (taken.includes(f.slug)) return `An instance in instances/${f.slug} already exists.`;
  if (!SOFTWARE.some((s) => s.id === f.software)) return 'Pick a server software.';
  if (!VERSION_RE.test(f.version.trim())) return 'Enter a Minecraft version, for example 1.21.4.';
  return null;
}

/** Markers an instance backup leaves out: restoring one instance must not switch which one runs. */
export const INSTANCE_BACKUP_MARKERS = [ACTIVE_FILE, QUEUE_FILE] as const;

/** gitignore patterns (anchored at the server root) leaving every other instance out of a backup. */
export function instanceBackupIgnores(slug: string, all: string[]): string[] {
  return [
    ...all.filter((s) => s !== slug && SLUG_RE.test(s)).map((s) => `${ROOT}/${s}/`),
    ...INSTANCE_BACKUP_MARKERS,
  ];
}

/** The instances a backup leaves out when it is an instance backup; anything else gives null. */
export function excludedInstances(ignored: readonly string[] | null | undefined): string[] | null {
  if (!ignored?.length) return null;
  const slugs: string[] = [];
  for (const line of ignored) {
    if ((INSTANCE_BACKUP_MARKERS as readonly string[]).includes(line)) continue;
    const m = /^\/instances\/([^/]+)\/$/.exec(line);
    if (!m?.[1] || !SLUG_RE.test(m[1])) return null;
    slugs.push(m[1]);
  }
  return slugs;
}

/** A stable hue (0–359) per instance for its tile, from the slug. */
export function instanceHue(slug: string): number {
  let h = 0;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
