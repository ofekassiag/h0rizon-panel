/**
 * Instances: several Minecraft installations in one server, one running at a time (ADR 0004, revised 2026-11-12:
 * files instead of extension tables, see docs/decisions/0007-instances-on-core-files.md).
 *
 * Contract with the egg "H0rizon Minecraft (multi-instance)" (deploy/eggs/h0rizon-minecraft/install.sh):
 *   /instances/<slug>/.h0/instance.json  written here first, completed by the installer (build, java, installed)
 *   /.h0/install                         slug to install on the next (non-truncating) reinstall
 *   /.h0/active                          slug the launcher (.h0/boot.sh) starts
 * Files instead of egg variables: startup changes reach Wings in a 5 s batch (`Server::batch_sync`) and a power
 * start doesn't re-sync (only a reinstall does, wings reinstall.rs), so a variable-driven switch could boot the
 * previous instance.
 */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
export const VERSION_RE = /^[0-9][0-9A-Za-z.+_-]{0,31}$/;
export const ROOT = '/instances';
export const ACTIVE_FILE = '/.h0/active';
export const QUEUE_FILE = '/.h0/install';
export const metaPath = (slug: string) => `${ROOT}/${slug}/.h0/instance.json`;

export const SOFTWARE = [
  { id: 'paper', label: 'Paper', hint: 'Plugins (Bukkit, Spigot, Paper). The usual choice.' },
  { id: 'purpur', label: 'Purpur', hint: 'Paper with extra gameplay options.' },
  { id: 'vanilla', label: 'Vanilla', hint: "Mojang's own server, no plugins or mods." },
  { id: 'fabric', label: 'Fabric', hint: 'Fabric mods.' },
] as const;
export type SoftwareId = (typeof SOFTWARE)[number]['id'];
export const softwareLabel = (id: string) => SOFTWARE.find((s) => s.id === id)?.label ?? id;

/** Offered in the version field; any release id works (the installer checks it against Mojang's list). */
export const SUGGESTED_VERSIONS = [
  '26.3',
  '26.2',
  '26.1.2',
  '1.21.11',
  '1.21.4',
  '1.20.6',
  '1.20.1',
  '1.19.4',
  '1.18.2',
  '1.16.5',
  '1.12.2',
];

export interface InstanceMeta {
  name: string;
  software: string;
  version: string;
  created?: string;
  build?: string;
  java?: number;
  installed?: string;
}

export interface Instance {
  slug: string;
  meta: InstanceMeta | null;
}

export type InstanceState = 'active' | 'installing' | 'queued' | 'ready' | 'not-installed' | 'broken';

/** A server runs instances when its startup command is the H0rizon launcher. */
export function isMultiInstance(server: { startup?: string | null }): boolean {
  return !!server.startup && /(^|\s)(sh\s+)?\.h0\/boot\.sh\b/.test(server.startup);
}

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
      created: typeof v.created === 'string' ? v.created : undefined,
      build: typeof v.build === 'string' ? v.build : undefined,
      java: typeof v.java === 'number' && Number.isInteger(v.java) ? v.java : undefined,
      installed: typeof v.installed === 'string' ? v.installed : undefined,
    };
  } catch {
    return null;
  }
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

export const trimLine = (s: string | null) => (s ? s.trim() : '') || null;

/** Markers an instance backup leaves out (see `instanceBackupIgnores`). */
export const INSTANCE_BACKUP_MARKERS = [ACTIVE_FILE, QUEUE_FILE] as const;

/**
 * The instances a backup leaves out, when it is an instance backup (`backupInstance`): its `ignored_files` are all
 * `/instances/<slug>/` entries. Anything else (a full backup, or one with other ignore rules) gives `null`.
 */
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
