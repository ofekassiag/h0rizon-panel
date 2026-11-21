// Calagopus file routes for the Files page [Verified: openapi 1.2.9; permissions from backend
// routes/api/client/servers/_server_/files/*.rs]: list/stat/directory-sizes files.read; contents/download
// files.read-content; create-directory/write/upload files.create; rename files.update; delete and trash
// restore files.delete; compress/decompress files.archive.
import { api, unwrap } from '@h0/core/api/client';
import type { Entry } from '@h0/core/files';
import { type UploadTransport, xhrTransport } from '@h0/core/upload';
import { useQuery, useQueryClient } from '@tanstack/react-query';

export const fk = {
  all: (id: string) => ['server', id, 'files'] as const,
  list: (id: string, dir: string) => ['server', id, 'files', 'list', dir] as const,
  sizes: (id: string) => ['server', id, 'files', 'sizes'] as const,
  trash: (id: string) => ['server', id, 'files', 'trash'] as const,
};

// Calagopus refuses per_page over 100 ("per_page: greater than 100"), so big folders take several pages.
const PER_PAGE = 100;
const MAX_PAGES = 100;

/** Every entry in one folder, page by page (capped at 10,000 entries). */
export async function listAll(id: string, dir: string, signal?: AbortSignal) {
  const out: Entry[] = [];
  let writable = true;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const d = await unwrap(
      api.GET('/api/client/servers/{server}/files/list', {
        params: {
          path: { server: id },
          query: { directory: dir, page, per_page: PER_PAGE, sort: 'name_asc' },
        },
        signal,
      }),
    );
    writable = d.is_filesystem_writable;
    out.push(...(d.entries.data as Entry[]));
    if (out.length >= d.entries.total || d.entries.data.length < PER_PAGE) break;
  }
  return { entries: out, writable };
}

/** One folder, every page. */
export function useListing(id: string, dir: string, enabled = true) {
  return useQuery({ ...fileListQuery(id, dir), enabled });
}

/** Query options for one folder's listing (shared by Files, Players and other pages). */
export function fileListQuery(id: string, dir: string) {
  return {
    queryKey: fk.list(id, dir),
    queryFn: ({ signal }: { signal?: AbortSignal }) => listAll(id, dir, signal),
    staleTime: 10_000,
    retry: false,
  };
}

export function useDirSizes(id: string, enabled: boolean) {
  return useQuery({
    queryKey: fk.sizes(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/directory-sizes', {
          params: { path: { server: id }, query: { directory: '/', depth: 1 } },
        }),
      ).then((d) => d.directory_sizes),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useTrash(id: string, enabled: boolean) {
  return useQuery({
    queryKey: fk.trash(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/trash', {
          params: { path: { server: id }, query: { page: 1, per_page: 100 } },
        }),
      ).then((d) => d.entries),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useRefreshFiles(id: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: fk.all(id) });
}

const P = (id: string) => ({ path: { server: id } });

export const files = {
  mkdir: (id: string, root: string, name: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/create-directory', {
        params: P(id),
        body: { root, name },
      }),
    ),
  rename: (id: string, root: string, list: { from: string; to: string }[]) =>
    unwrap(
      api.PUT('/api/client/servers/{server}/files/rename', { params: P(id), body: { root, files: list } }),
    ),
  /** Moves to the trash unless the panel has it off (then the response has no entries). */
  remove: (id: string, root: string, names: string[]) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/delete', {
        params: P(id),
        body: { root, files: names, permanent: false },
      }),
    ),
  compress: (id: string, root: string, names: string[]) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/compress', {
        params: P(id),
        body: { root, files: names, format: 'zip', name: null } as never,
      }),
    ),
  decompress: (id: string, root: string, file: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/decompress', {
        params: P(id),
        body: { root, file, foreground: false } as never,
      }),
    ),
  downloadUrl: (id: string, root: string, names: string[], directory: boolean) =>
    unwrap(
      api.GET('/api/client/servers/{server}/files/download', {
        params: {
          path: { server: id },
          // tar, not zip: Wings deflates each zip entry on the fly, which capped a whole-server download at
          // ~71 MB/s on this host (CPU-bound, 2026-11-21); uncompressed tar is a straight copy.
          query: { root, files: names, directory, archive_format: 'tar' },
        },
      }),
    ).then((d) => d.url),
  restore: (id: string, uuids: string[]) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/trash/restore', {
        params: P(id),
        body: { entries: uuids.map((uuid) => ({ uuid, path: null })), overwrite: false } as never,
      }),
    ),
  purge: (id: string, uuids: string[] | 'all') =>
    unwrap(
      api.DELETE('/api/client/servers/{server}/files/trash', {
        params: P(id),
        body: { selector: uuids === 'all' ? { type: 'all' } : { type: 'uuids', uuids } },
      }),
    ),
};

/** The upload transport for a server: signed Wings URLs from GET /files/upload. */
export function uploadTransport(id: string): UploadTransport {
  return xhrTransport(async (directory) => {
    // the folder rides on the signed URL, as the stock panel does [Verified: stock getFileUploadUrl.ts]
    const r = await unwrap(api.GET('/api/client/servers/{server}/files/upload', { params: P(id) }));
    return `${r.url}&directory=${encodeURIComponent(directory)}`;
  });
}

/** Backups on this server (for the Backups tab count). */
export function useBackupCount(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['server', id, 'backups', 'count'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups', {
          params: { path: { server: id }, query: { page: 1, per_page: 1 } as never },
        }),
      ).then((d) => d.backups.total),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}
