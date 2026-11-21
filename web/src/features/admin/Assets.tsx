// Admin › System › Assets: files the panel serves publicly (logos, favicons, images in announcements and emails),
// from the admin templates (D-031: T1 list; no DS screen of its own). Browse folders, upload files, copy a file's
// link, delete. Routes [Verified: openapi 1.2.9 and calagopus-panel backend/src/routes/api/admin/assets]:
// GET /api/admin/assets?page&per_page&directory → {assets: page of StorageAsset}; PUT /api/admin/assets?directory as
// multipart (the backend takes each part's file name, like the stock UI's putForm); POST /api/admin/assets/delete
// {names} → {deleted}. Names are paths from the assets root; folders have no size or date [storage.rs list]. Directories containing ".." are refused by the backend; we never build one.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { ago } from '@h0/core/time';
import { Button, ConfirmDialog, EmptyState, Icon, IconButton, Menu, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

interface Asset {
  name: string;
  url: string;
  size: number;
  is_directory: boolean;
  created: string;
}
const KEY = ['admin', 'assets'] as const;
const IMG = /\.(png|jpe?g|gif|webp|svg|ico|avif)$/i;

/** "images/logos" → [["images","images"],["logos","images/logos"]] for the breadcrumb. */
export const crumbs = (dir: string) =>
  dir
    .split('/')
    .filter(Boolean)
    .map((part, i, a) => [part, a.slice(0, i + 1).join('/')] as const);
const base = (n: string) => n.split('/').filter(Boolean).pop() ?? n;

async function upload(files: File[], directory: string) {
  const form = new FormData();
  for (const f of files) form.append('files', f, f.name);
  const url = new URL('/api/admin/assets', platform().apiBase());
  if (directory) url.searchParams.set('directory', directory);
  const auth = platform().auth();
  const r = await globalThis.fetch(
    new Request(url, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(auth.header ? { Authorization: auth.header } : {}) },
      body: form,
    }),
  );
  if (!r.ok) {
    const d = (await r.json().catch(() => ({}))) as { errors?: string[] };
    throw new Error(d.errors?.[0] ?? `HTTP ${r.status}`);
  }
}

const PER_PAGE = 100;

export function Assets() {
  const qc = useQueryClient();
  const [dir, setDirRaw] = useState('');
  const [page, setPage] = useState(1);
  const setDir = (d: string) => {
    setDirRaw(d);
    setPage(1);
  };
  const q = useQuery({
    queryKey: [...KEY, dir, page],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/assets', {
          params: { query: { page, per_page: PER_PAGE, directory: dir } },
        } as never),
      ).then((d) => (d as { assets: { total: number; data: Asset[] } }).assets),
    // keep the rows while the next page loads, but not across folders
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[KEY.length] === dir ? prev : undefined),
  });
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / PER_PAGE));
  // a delete (here or by another admin) can empty the last page: go back to the new last one
  useEffect(() => {
    if (q.data && !q.isPlaceholderData && page > pages) setPage(pages);
  }, [q.data, q.isPlaceholderData, page, pages]);
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Asset | null>(null);
  const rows = [...(q.data?.data ?? [])].sort(
    (a, b) => Number(b.is_directory) - Number(a.is_directory) || a.name.localeCompare(b.name),
  );
  const onFiles = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setBusy(true);
    try {
      await upload(files, dir);
      toast({
        title: files.length === 1 ? `${files[0]?.name} uploaded` : `${files.length} files uploaded`,
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Upload failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
      if (pick.current) pick.current.value = '';
    }
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await unwrap(api.POST('/api/admin/assets/delete', { body: { names: [del.name] } } as never));
      toast({ title: `${base(del.name)} deleted`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const copy = (a: Asset) =>
    navigator.clipboard
      ?.writeText(new URL(a.url, location.origin).href)
      .then(() => toast({ title: 'Link copied', tone: 'ok' }))
      .catch(() => toast({ title: 'Couldn’t copy the link', tone: 'error' }));
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>System</span>
        <Icon name="chevr" size={14} />
        {dir ? (
          <button type="button" className="cr" onClick={() => setDir('')}>
            Assets
          </button>
        ) : (
          <span>Assets</span>
        )}
        {crumbs(dir).map(([part, path], i, a) => (
          <span key={path} style={{ display: 'contents' }}>
            <Icon name="chevr" size={14} />
            {i === a.length - 1 ? (
              <span>{part}</span>
            ) : (
              <button type="button" className="cr" onClick={() => setDir(path)}>
                {part}
              </button>
            )}
          </span>
        ))}
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Assets <small>{q.data?.total ?? ''}</small>
          </h2>
          <p>Files the panel serves to everyone, like your logo or images in announcements and emails.</p>
        </div>
        {canAdmin('assets.upload') ? (
          <>
            <input
              ref={pick}
              type="file"
              multiple
              hidden
              aria-label="Files to upload"
              onChange={(e) => void onFiles(e.target.files)}
            />
            <Button variant="primary" icon="upload" busy={busy} onClick={() => pick.current?.click()}>
              Upload
            </Button>
          </>
        ) : null}
      </div>
      <div className="acard atb" style={{ ['--cols' as string]: '28px minmax(0,1.6fr) 100px 130px 32px' }}>
        <div className="r h">
          <span />
          <span>Name</span>
          <span className="x">Size</span>
          <span className="x">Added</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Assets aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : rows.length ? (
          rows.map((a) => (
            <div className="r" key={a.name}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)', overflow: 'hidden' }}>
                {!a.is_directory && IMG.test(a.name) ? (
                  <img
                    src={a.url}
                    alt=""
                    width={28}
                    height={28}
                    style={{ objectFit: 'cover' }}
                    loading="lazy"
                  />
                ) : (
                  <Icon name={a.is_directory ? 'folder' : 'file'} size={14} />
                )}
              </span>
              <span className="nm">
                {a.is_directory ? (
                  <button
                    type="button"
                    className="cr"
                    style={{ all: 'unset', cursor: 'pointer' }}
                    onClick={() => setDir(a.name)}
                  >
                    <b>{base(a.name)}</b>
                  </button>
                ) : (
                  <b>{base(a.name)}</b>
                )}
                <small>{a.is_directory ? 'Folder' : a.name.split('.').pop()?.toUpperCase()}</small>
              </span>
              <span className="x">{a.is_directory ? '—' : bytes(a.size, 1)}</span>
              <span className="x">{a.is_directory ? '—' : ago(a.created)}</span>
              <span className="acts">
                {a.is_directory ? null : (
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${base(a.name)}`} />}
                    items={[
                      { label: 'Copy link', icon: 'copy', onSelect: () => void copy(a) },
                      {
                        label: 'Open',
                        icon: 'out',
                        onSelect: () => window.open(a.url, '_blank', 'noopener'),
                      },
                      ...(canAdmin('assets.delete')
                        ? [
                            { kind: 'separator' as const },
                            {
                              label: 'Delete…',
                              icon: 'trash' as const,
                              danger: true,
                              onSelect: () => setDel(a),
                            },
                          ]
                        : []),
                    ]}
                  />
                )}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="file" title={dir ? 'This folder is empty' : 'No assets yet'}>
            Upload a file to get a link you can use in branding, announcements and emails.
          </EmptyState>
        )}
        {q.data && (q.data.total > PER_PAGE || page > 1) ? (
          <div className="pgft">
            <span>
              Showing {(page - 1) * PER_PAGE + 1}–{Math.min(q.data.total, page * PER_PAGE)} of {q.data.total}
            </span>
            <span className="grow" />
            <span>
              Page {page} of {pages}
            </span>
            <IconButton
              icon="arrl"
              label="Previous page"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            />
            <IconButton
              icon="arrr"
              label="Next page"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            />
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del ? base(del.name) : ''}?`}
        description="Anything that links to it, like a logo or an email image, will show a broken picture."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
