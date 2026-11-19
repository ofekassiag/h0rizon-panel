// InstanceWizard › Modded › Or start from a modpack: search the marketplace's modpacks (extension catalog search,
// category `modpack`), pick one and its version; the loader and Minecraft version fill in from that version. On
// Create the wizard installs the loader from MCJars, then the extension plans the pack into the new instance and runs
// it as a job (InstanceWizard.create → applyModpack).
import { bytes } from '@h0/core/format';
import { getVersions, type Listing, searchCatalog } from '@h0/core/marketCatalog';
import { Icon, Select } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { swName } from './mcjarsQueries';
import { packLoader, type SoftwareChoice } from './SoftwareStep';

export function ModpackPick({ c }: { c: SoftwareChoice }) {
  const [q, setQ] = useState('');
  const [hit, setHit] = useState<Listing | null>(null);
  const search = useQuery({
    queryKey: ['market', 'wizard-modpacks', q.trim()],
    queryFn: ({ signal }) => searchCatalog('modrinth', { category: 'modpack', q, sort: 'downloads' }, signal),
    staleTime: 60_000,
    retry: false,
  });
  const vers = useQuery({
    queryKey: ['market', 'wizard-modpack-versions', hit?.project_id],
    queryFn: ({ signal }) =>
      hit ? getVersions('modrinth', hit.project_id, { category: 'modpack' }, signal) : Promise.resolve([]),
    enabled: !!hit,
    staleTime: 60_000,
    retry: false,
  });
  const usable = (vers.data ?? []).filter((v) => !!packLoader(v.loaders));
  const hits = (search.data?.hits ?? []).slice(0, 8);
  const pick = c.pack;
  return (
    <div className="fl" style={{ gap: 8 }}>
      <span className="h0-lbl">Modpack</span>
      <div className="spill">
        <Icon name="search" size={14} />
        <input
          placeholder="Find a modpack"
          aria-label="Find a modpack"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {search.isPending ? (
        <span className="hint">Loading modpacks…</span>
      ) : search.isError || !search.data ? (
        <span className="hint">
          Modpacks need the marketplace on this panel. Pick Modded on the left and add mods later instead.
        </span>
      ) : !hits.length ? (
        <span className="hint">No modpacks match “{q}”.</span>
      ) : (
        <div className="sws-sw" role="radiogroup" aria-label="Modpacks">
          {hits.map((h) => (
            <button
              key={h.project_id}
              type="button"
              className={hit?.project_id === h.project_id ? 'pk on' : 'pk'}
              role="radio"
              aria-checked={hit?.project_id === h.project_id}
              onClick={() => setHit(h)}
            >
              <span className={hit?.project_id === h.project_id ? 'rad on' : 'rad'} />
              <b>{h.title}</b>
              <small>{h.description}</small>
              <span className="tg2">by {h.author}</span>
            </button>
          ))}
        </div>
      )}
      {hit ? (
        <div className="sws-vp">
          <div className="hd2">
            <b>{hit.title} versions</b>
          </div>
          <div className="swp-b">
            <span className="lb">Version</span>
            <Select
              label="Modpack version"
              value={pick?.project_id === hit.project_id ? pick.version.id : ''}
              placeholder={vers.isPending ? 'Loading…' : usable.length ? 'Pick a version' : 'None for a server'}
              disabled={!usable.length}
              onChange={(id) => {
                const v = usable.find((x) => x.id === id);
                if (v)
                  c.pickPack({
                    provider: 'modrinth',
                    project_id: hit.project_id,
                    title: hit.title,
                    icon_url: hit.icon_url,
                    version: v,
                  });
              }}
              options={usable.slice(0, 30).map((v) => ({
                value: v.id,
                label: `${v.version_number} · ${v.game_versions[0] ?? ''} ${packLoader(v.loaders) ?? ''}`,
              }))}
            />
            <span className="hint">
              {pick
                ? `Runs on ${swName(c.mc.data, c.sw)} ${c.ver}${c.buildObj ? '' : ' (looking for a build…)'}${
                    pick.version.files[0]?.size ? ` · ${bytes(pick.version.files[0].size)} pack` : ''
                  }. The loader and version fill in from the pack.`
                : 'Pick a version: the loader and Minecraft version come from it.'}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
