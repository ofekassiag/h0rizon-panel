// The running instance's plugin commands for quick type (round 4, owner answer 1). Lists `plugins/*.jar` under the
// game root, fetches each jar's bytes through core's files/contents (same origin; capped by the panel's
// max_file_manager_view_size, so very large jars are skipped) and reads its plugin.yml (`@h0/core/minecraft/
// pluginYml`). What a jar says is remembered in this browser by path, size and modified time (`h0:pcmd:`), so only
// new or updated jars are read again. It runs the first time quick type opens, not on page load.
import { api } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import {
  type PluginInfo,
  parsePluginYml,
  pluginCommandHints,
  readZipEntry,
} from '@h0/core/minecraft/pluginYml';
import { can } from '@h0/core/permissions';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { listAll } from '@/features/files/queries';
import { useGameRoot } from '../queries';

const MAX_JARS = 60;
const MAX_BYTES = 16 * 1024 * 1024;

const key = (id: string, path: string, size: number, modified: string) =>
  `h0:pcmd:${id}:${path}:${size}:${modified}`;
function remembered(k: string): PluginInfo | null | undefined {
  try {
    const v = localStorage.getItem(k);
    return v === null ? undefined : (JSON.parse(v) as PluginInfo | null);
  } catch {
    return undefined;
  }
}
function remember(k: string, v: PluginInfo | null) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // storage full or off: read it again next time
  }
}

export async function loadPluginCommands(id: string, dir: string): Promise<PluginInfo[]> {
  const list = await listAll(id, dir).catch(() => null);
  const jars = (list?.entries ?? [])
    .filter((e) => e.file && /\.jar$/i.test(e.name) && e.size > 0 && e.size <= MAX_BYTES)
    .slice(0, MAX_JARS);
  const out: PluginInfo[] = [];
  for (const j of jars) {
    const path = `${dir.replace(/\/$/, '')}/${j.name}`;
    const k = key(id, path, j.size, j.modified);
    const known = remembered(k);
    if (known !== undefined) {
      if (known) out.push(known);
      continue;
    }
    let info: PluginInfo | null = null;
    try {
      const r = await api.GET('/api/client/servers/{server}/files/contents', {
        params: { path: { server: id }, query: { file: path } },
        parseAs: 'arrayBuffer',
      });
      if (r.response.ok && r.data) {
        const yml = await readZipEntry(r.data as unknown as ArrayBuffer, 'plugin.yml');
        if (yml) info = parsePluginYml(new TextDecoder().decode(yml));
      }
    } catch {
      info = null;
    }
    remember(k, info && { name: info.name, commands: info.commands });
    if (info) out.push(info);
  }
  return out;
}

/** Plugin commands as quick-type hints; empty until `open` (the list first opens) and for non-plugin servers. */
export function usePluginCommands(s: ApiServer, open: boolean) {
  const { root } = useGameRoot(s);
  const dir = root ? `${root.replace(/\/$/, '')}/plugins` : null;
  const q = useQuery({
    queryKey: ['server', s.uuid_short, 'plugin-commands', dir],
    queryFn: () => loadPluginCommands(s.uuid_short, dir ?? '/plugins'),
    enabled: open && !!dir && !s.is_suspended && can(s, 'files.read-content'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return useMemo(() => (q.data ? pluginCommandHints(q.data) : {}), [q.data]);
}
