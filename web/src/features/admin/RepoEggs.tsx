// Admin › Egg repositories › Eggs and install: the eggs a repository holds, as a D3 picker (`.pick-r` rows with a
// Checkbox, a selection count in the footer), installed into a nest. [Verified: openapi 1.2.9
// GET /api/admin/egg-repositories/{egg_repository}/eggs (EggRepositoryEgg: path, exported_egg),
// POST …/eggs/install {egg_uuids, nest_uuid} → {installed}; nest_uuid falls back to the repository's default nest.]
import { api, unwrap } from '@h0/core/api/client';
import { Button, Checkbox, EmptyState, RichDialog, SearchPill, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { all } from './api';

interface RepoEgg {
  uuid: string;
  path: string;
  exported_egg: { name: string; author?: string; description?: string | null };
}

export function RepoEggsDialog({
  repo,
  onOpenChange,
}: {
  repo: { uuid: string; name: string; default_nest?: { uuid: string; name: string } | null } | null;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const open = !!repo;
  const eggs = useQuery({
    queryKey: ['admin', 'egg-repositories', repo?.uuid, 'eggs'],
    enabled: open,
    queryFn: () => all<RepoEgg>(`/api/admin/egg-repositories/${repo?.uuid}/eggs`, 'egg_repository_eggs'),
  });
  const nests = useQuery({
    queryKey: ['admin', 'nests', 'plain'],
    enabled: open,
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/nests', 'nests'),
  });
  const [find, setFind] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [nest, setNest] = useState('');
  const [busy, setBusy] = useState(false);
  const nestId = nest || repo?.default_nest?.uuid || nests.data?.[0]?.uuid || '';
  const f = find.trim().toLowerCase();
  const list = (eggs.data ?? []).filter(
    (e) => !f || `${e.exported_egg.name} ${e.exported_egg.author ?? ''} ${e.path}`.toLowerCase().includes(f),
  );
  const close = (o: boolean) => {
    if (!o) {
      setSel(new Set());
      setFind('');
      setNest('');
    }
    onOpenChange(o);
  };
  const install = async () => {
    if (!repo) return;
    setBusy(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/egg-repositories/{egg_repository}/eggs/install', {
          params: { path: { egg_repository: repo.uuid } },
          body: { egg_uuids: [...sel], nest_uuid: nestId || null },
        } as never),
      )) as { installed: number };
      toast({
        title: `${r.installed} of ${sel.size} ${sel.size === 1 ? 'egg' : 'eggs'} installed`,
        tone: 'ok',
      });
      close(false);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      toast({ title: 'The install failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="md"
      icon="download"
      iconTone="neutral"
      title={`Eggs in ${repo?.name ?? ''}`}
      description="Tick the ones to install into a nest."
      footerStart={<span className="hint">{sel.size} selected</span>}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!sel.size || !nestId}
            onClick={() => void install()}
          >
            {sel.size ? `Install ${sel.size}` : 'Install'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <SearchPill
          label="Find an egg"
          placeholder="Name or author"
          className="grow"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        <Select
          label="Into nest"
          width={180}
          value={nestId}
          onChange={setNest}
          options={(nests.data ?? []).map((n) => ({ value: n.uuid, label: `Into ${n.name}` }))}
        />
      </div>
      {eggs.isPending ? (
        <Skeleton w="100%" h={160} />
      ) : list.length ? (
        <div className="lst" style={{ maxHeight: 360, overflow: 'auto' }}>
          {list.map((e) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
            <label className="pick-r" key={e.uuid}>
              <Checkbox
                label={`Install ${e.exported_egg.name}`}
                checked={sel.has(e.uuid)}
                onChange={(on) => {
                  const n = new Set(sel);
                  if (on) n.add(e.uuid);
                  else n.delete(e.uuid);
                  setSel(n);
                }}
              />
              <div className="grow">
                <b>{e.exported_egg.name}</b>
                <small>{e.exported_egg.author ? `by ${e.exported_egg.author}` : e.path}</small>
              </div>
              <span className="t mono mute" style={{ fontSize: 11.5 }}>
                {e.path}
              </span>
            </label>
          ))}
        </div>
      ) : (
        <EmptyState icon="download" title={f ? 'No eggs match' : 'No eggs found'}>
          {f ? 'Try another name.' : 'Sync the repository first.'}
        </EmptyState>
      )}
    </RichDialog>
  );
}
