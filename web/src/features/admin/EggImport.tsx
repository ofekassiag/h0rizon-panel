// Admin › Nests & eggs › Import egg: AdminDialogs D7 (DialogTabs Upload / Paste JSON, `.trdrop` drop zone, a `.sum`
// summary: egg, into nest, what it creates, and a conflict Alert). The file is posted as parsed, like the stock UI does
// (Calagopus reads its own and Pterodactyl's egg format) [Verified: calagopus-panel frontend AdminEggs.tsx handleImport;
// openapi 1.2.9 POST /api/admin/nests/{nest}/eggs/import (ExportedNestEgg) → {egg}]. A name already in the nest is
// refused ("egg with name already exists", backend nests/_nest_/eggs/import/mod.rs), so on a conflict the dialog offers
// to update that egg from the file instead [POST …/eggs/{egg}/update/import, same body]. JSON only (no YAML parser).
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { Alert, Button, DialogTabs, Icon, RichDialog, Select, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';

interface NestEggs {
  nest: { uuid: string; name: string };
  eggs: { uuid: string; name: string }[];
}
export interface EggSummary {
  name: string;
  author: string;
  images: number;
  variables: number;
}

/** Reads an egg file (Calagopus or Pterodactyl JSON); throws a readable message when it isn't one. */
export function readEgg(text: string): { data: Record<string, unknown>; sum: EggSummary } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That isn’t valid JSON.');
  }
  const o = data as Record<string, unknown>;
  if (!o || typeof o !== 'object' || typeof o.name !== 'string' || !o.name)
    throw new Error('That doesn’t look like an egg: it has no name.');
  const imgs = o.docker_images;
  return {
    data: o,
    sum: {
      name: o.name,
      author: typeof o.author === 'string' ? o.author : 'unknown',
      images: imgs && typeof imgs === 'object' ? Object.keys(imgs).length : 0,
      variables: Array.isArray(o.variables) ? o.variables.length : 0,
    },
  };
}

export function ImportEggDialog({
  open,
  onOpenChange,
  nests,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  nests: NestEggs[];
}) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const pick = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'upload' | 'paste'>('upload');
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [text, setText] = useState('');
  const [nest, setNest] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const nestId = nest || nests[0]?.nest.uuid || '';
  let parsed: ReturnType<typeof readEgg> | null = null;
  let err: string | null = null;
  if (text.trim())
    try {
      parsed = readEgg(text);
    } catch (e) {
      err = (e as Error).message;
    }
  const group = nests.find((g) => g.nest.uuid === nestId);
  const clash = parsed
    ? group?.eggs.find((e) => e.name.toLowerCase() === parsed?.sum.name.toLowerCase())
    : undefined;
  const close = (o: boolean) => {
    if (!o) {
      setText('');
      setFile(null);
      setTab('upload');
    }
    onOpenChange(o);
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    setFile({ name: f.name, size: f.size });
    setText(await f.text());
  };
  const run = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      if (clash) {
        await unwrap(
          api.POST('/api/admin/nests/{nest}/eggs/{egg}/update/import', {
            params: { path: { nest: nestId, egg: clash.uuid } },
            body: parsed.data as never,
          } as never),
        );
        toast({ title: `${clash.name} updated from the file`, tone: 'ok' });
        close(false);
        await qc.invalidateQueries({ queryKey: ['admin'] });
        await nav({ to: '/manage/eggs/$nest/$id', params: { nest: nestId, id: clash.uuid } as never });
      } else {
        const r = (await unwrap(
          api.POST('/api/admin/nests/{nest}/eggs/import', {
            params: { path: { nest: nestId } },
            body: parsed.data as never,
          } as never),
        )) as { egg: { uuid: string; name: string } };
        toast({ title: `${r.egg.name} imported`, tone: 'ok' });
        close(false);
        await qc.invalidateQueries({ queryKey: ['admin'] });
        await nav({ to: '/manage/eggs/$nest/$id', params: { nest: nestId, id: r.egg.uuid } as never });
      }
    } catch (e) {
      toast({ title: 'The import failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="sm"
      icon="upload"
      iconTone="neutral"
      title="Import egg"
      description="From a Pterodactyl or Calagopus egg file."
      tabs={
        <DialogTabs
          label="Import from"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upload', label: 'Upload' },
            { value: 'paste', label: 'Paste JSON' },
          ]}
        />
      }
      footerStart={clash ? <span className="hint">1 conflict</span> : undefined}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!parsed || !nestId}
            onClick={() => void run()}
          >
            {clash ? `Update ${clash.name}` : 'Import 1 egg'}
          </Button>
        </>
      }
    >
      {tab === 'upload' ? (
        <>
          <input
            ref={pick}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Egg file"
            onChange={(e) => void load(e.target.files?.[0])}
          />
          <button
            type="button"
            className="trdrop"
            style={drag ? { borderColor: 'var(--accent)' } : undefined}
            onClick={() => pick.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              void load(e.dataTransfer.files[0]);
            }}
          >
            <Icon name="upload" size={18} />
            <b>{file ? file.name : 'Choose an egg file'}</b>
            {file ? `${bytes(file.size, 0)} · ${parsed ? 'read' : 'not an egg'}` : 'or drop it here · .json'}
          </button>
        </>
      ) : (
        <textarea
          className="inp mono"
          aria-label="Egg JSON"
          rows={8}
          style={{ height: 'auto', padding: 10, fontSize: 12.5, resize: 'vertical' }}
          value={text}
          onChange={(e) => {
            setFile(null);
            setText(e.target.value);
          }}
          placeholder='{"name": "Paper", "author": "…", …}'
        />
      )}
      {err ? (
        <Alert tone="error" icon="x" title="Can’t read it">
          {err}
        </Alert>
      ) : null}
      {parsed ? (
        <dl className="sum" style={{ margin: 0 }}>
          <div>
            <dt>Egg</dt>
            <dd>
              {parsed.sum.name} · by {parsed.sum.author}
            </dd>
          </div>
          <div>
            <dt>Into nest</dt>
            <dd>
              <Select
                inline
                label="Into nest"
                value={nestId}
                onChange={setNest}
                options={nests.map((g) => ({ value: g.nest.uuid, label: g.nest.name }))}
              />
            </dd>
          </div>
          <div>
            <dt>{clash ? 'Changes' : 'Creates'}</dt>
            <dd>
              {clash ? `${clash.name}: ` : '1 egg · '}
              {parsed.sum.images} {parsed.sum.images === 1 ? 'image' : 'images'} · {parsed.sum.variables}{' '}
              {parsed.sum.variables === 1 ? 'variable' : 'variables'}
            </dd>
          </div>
        </dl>
      ) : null}
      {clash ? (
        <Alert tone="warn" icon="help" title={`An egg named ${clash.name} already exists`}>
          Names are unique in a nest, so this updates the existing one from the file. Pick another nest to
          import it as a new egg.
        </Alert>
      ) : null}
    </RichDialog>
  );
}
