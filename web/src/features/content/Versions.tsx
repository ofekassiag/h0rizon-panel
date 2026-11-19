// Content row menu › Versions: every published version of an installed project for this server's software, newest
// first; picking one installs that exact version (the engine replaces the old file and takes a restore point).
import type { Row } from '@h0/core/content';
import type { ProviderId } from '@h0/core/market';
import { type CategoryId, getVersions, type ListingVersion } from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import { ago } from '@h0/core/time';
import { Button, EmptyState, RichDialog, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

const LOADERS: Record<string, string[]> = {
  plugin: ['paper', 'purpur', 'spigot', 'bukkit', 'folia'],
  mod: ['fabric', 'forge', 'neoforge', 'quilt'],
};

export function VersionsDialog({
  row,
  loaders,
  busy,
  onPick,
  onClose,
}: {
  row: Row | null;
  /** the loaders this server runs (e.g. ['paper']); falls back to every loader of the category */
  loaders?: string[];
  busy: boolean;
  onPick: (r: Row, v: ListingVersion) => void;
  onClose: () => void;
}) {
  const it = row?.item;
  const ls = loaders?.length ? loaders : (LOADERS[row?.category ?? ''] ?? []);
  const q = useQuery({
    queryKey: ['market', 'versions', it?.provider, it?.project_id, row?.category, ls],
    queryFn: () =>
      getVersions(it?.provider as ProviderId, it?.project_id ?? '', {
        category: (row?.category ?? 'plugin') as CategoryId,
        loaders: ls,
      }),
    enabled: !!it,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const [pick, setPick] = useState<string | null>(null);
  const vs = ((q.data ?? []) as ListingVersion[]).filter((v) => v.files.length).slice(0, 40);
  const chosen = vs.find((v) => v.id === pick) ?? null;
  const close = () => {
    setPick(null);
    onClose();
  };
  return (
    <RichDialog
      open={!!row}
      onOpenChange={(o) => !o && close()}
      title={`Versions of ${row?.name ?? ''}`}
      description="Pick an older (or newer) version. A restore point is taken first."
      icon="list"
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!chosen || chosen.id === it?.version_id}
            onClick={() => row && chosen && onPick(row, chosen)}
          >
            {chosen ? `Install ${chosen.version_number}` : 'Install'}
          </Button>
        </>
      }
    >
      {q.isPending ? (
        <Skeleton w="100%" h={200} />
      ) : !vs.length ? (
        <EmptyState icon="list" title="No versions to pick" small>
          {q.isError ? (q.error as Error).message : 'Nothing else is published for this server’s software.'}
        </EmptyState>
      ) : (
        <div className="h0-vlist" role="radiogroup" aria-label="Versions">
          {vs.map((v) => {
            const current = v.id === it?.version_id;
            return (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={pick === v.id}
                className={pick === v.id ? 'on' : undefined}
                onClick={() => setPick(v.id)}
              >
                <b>{v.version_number}</b>
                {v.version_type && v.version_type !== 'release' ? (
                  <span className="chip">{v.version_type}</span>
                ) : null}
                {current ? <span className="chip">Installed</span> : null}
                <small className="mute">
                  {v.loaders.map(softwareName).join(', ')}
                  {v.game_versions[0] ? ` · ${v.game_versions[0]}` : ''}
                </small>
                <span className="grow" />
                <small className="mute">{v.date_published ? ago(v.date_published) : ''}</small>
              </button>
            );
          })}
        </div>
      )}
    </RichDialog>
  );
}
