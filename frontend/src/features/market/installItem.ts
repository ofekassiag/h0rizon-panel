import { type InstallResult, type InstallStep, installFile } from '@/features/addons/install';
import { fileApi } from '@/features/files/api';
import { readOptional } from '@/features/instances/api';
import { at } from '@/features/instances/gameRoot';
import { installableFrom, type ProviderId } from '@/lib/market';
import type { CategoryId, ListingVersion } from '@/lib/marketCatalog';
import { parseProperties, serializeProperties, toRecord } from '@/lib/minecraft/properties';
import type { TargetProfile } from './compat';

/**
 * Category install strategies that run in the browser on core file APIs with the user's own permissions
 * (MARKETPLACE_PLAN.md §7). They are the interim path until the extension engine (v0.7) runs jobs; the engine
 * uses the same strategy names. Worlds, modpacks and presets need the engine (staging, restore points).
 */
export type Strategy = 'jar_into_dir' | 'file_into_world' | 'properties_set' | 'engine';

export const STRATEGY: Record<CategoryId, Strategy> = {
  plugin: 'jar_into_dir',
  mod: 'jar_into_dir',
  datapack: 'file_into_world',
  resourcepack: 'properties_set',
  world: 'engine',
  modpack: 'engine',
  preset: 'engine',
};

export const FOLDER: Partial<Record<CategoryId, string>> = { plugin: 'plugins', mod: 'mods' };

/** `level-name` from the target's server.properties (default `world`); refuses anything path-like. */
export async function levelName(serverId: string, root: string): Promise<string> {
  const text = await readOptional(serverId, at(root, 'server.properties'));
  const v = text ? (toRecord(parseProperties(text))['level-name'] ?? '').trim() : '';
  return v && /^[A-Za-z0-9 _.-]{1,64}$/.test(v) && v !== '.' && v !== '..' ? v : 'world';
}

/** Where a category's file goes on a target (for the confirm dialog). */
export async function destination(category: CategoryId, t: TargetProfile): Promise<string> {
  if (category === 'datapack') return at(t.root, `${await levelName(t.serverId, t.root)}/datapacks`);
  if (category === 'resourcepack') return at(t.root, 'server.properties');
  return at(t.root, FOLDER[category] ?? 'plugins');
}

export async function installVersion(opts: {
  category: CategoryId;
  provider: ProviderId;
  providerName: string;
  version: ListingVersion;
  target: TargetProfile;
  canDelete: boolean;
  onStep?: (s: InstallStep) => void;
}): Promise<InstallResult & { path?: string }> {
  const { category, provider, providerName, version, target } = opts;
  const strategy = STRATEGY[category];
  if (strategy === 'engine')
    return {
      ok: false,
      reason: 'This kind of content needs the marketplace install engine (extension v0.7).',
    };
  const pick = installableFrom(provider, version, providerName);
  if ('error' in pick) return { ok: false, reason: pick.error };
  if (strategy === 'properties_set') {
    // clients download the pack themselves; the server only advertises it (url + sha1, both from the provider)
    const sha1 = pick.file.hashes.sha1;
    if (!sha1 || !/^[0-9a-f]{40}$/i.test(sha1))
      return { ok: false, reason: `${providerName} gave no SHA-1 for this pack, which Minecraft needs.` };
    const file = at(target.root, 'server.properties');
    const text = (await readOptional(target.serverId, file)) ?? '';
    const next = serializeProperties(parseProperties(text), {
      'resource-pack': pick.file.url,
      'resource-pack-sha1': sha1.toLowerCase(),
    });
    await fileApi.write(target.serverId, file, next);
    opts.onStep?.('done');
    return { ok: true, path: file };
  }
  const folder = await destination(category, target);
  const r = await installFile(target.serverId, folder, pick.file, opts.onStep, {
    canDelete: opts.canDelete,
    providerName,
  });
  return { ...r, path: `${folder}/${pick.file.filename}` };
}
