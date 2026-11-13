import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { configSuggestions } from '@/lib/marketPresets';
import { presetPath } from './presets/PresetCards';

/** Path inside the game root for plugin/mod configs: `/instances/x/plugins/A/config.yml` → `plugins/A/config.yml`. */
export function configRelPath(path: string): string | null {
  const m =
    /(?:^|\/)((?:plugins|config|mods)\/[^/]+(?:\/[^/]+)*\.(?:ya?ml|json|toml|properties|conf))$/i.exec(path);
  return m?.[1] ?? null;
}

/**
 * Config suggestions in the file editor (§13 #13): values other published presets use for the same plugin config.
 * Read-only hints; nothing is applied. Needs extension v0.8; hidden otherwise or when there is nothing.
 */
export function ConfigSuggestions({ path }: { path: string }) {
  const rel = configRelPath(path);
  const q = useQuery({
    queryKey: ['market', 'config-suggestions', rel],
    queryFn: () => configSuggestions(rel as string).catch(() => null),
    enabled: !!rel,
    staleTime: 30 * 60_000,
    retry: false,
  });
  if (!rel || !q.data?.length) return null;
  return (
    <details className="card mk-suggest">
      <summary>
        How {q.data.length} published preset{q.data.length === 1 ? '' : 's'} set up this file
      </summary>
      {q.data.slice(0, 5).map((s) => (
        <div key={s.preset_slug}>
          <small className="mute">
            <Link to={presetPath(s.preset_slug)}>{s.preset_name}</Link> · used by {s.uses} server
            {s.uses === 1 ? '' : 's'}
          </small>
          <pre className="mk-pre">{s.snippet}</pre>
        </div>
      ))}
    </details>
  );
}
