import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { toast, toastError } from '@/stores/toast';
import type { ArchiveFormat } from './ops';

/** DirectorySortingMode — dangling $ref in the 1.2.9 spec; values from panel frontend/src/lib/schemas/server/files.ts. */
export type SortMode =
  | 'name_asc'
  | 'name_desc'
  | 'size_asc'
  | 'size_desc'
  | 'physical_size_asc'
  | 'physical_size_desc'
  | 'modified_asc'
  | 'modified_desc'
  | 'created_asc'
  | 'created_desc';

export interface FileEntry {
  name: string;
  mode: string;
  size: number;
  editable: boolean;
  directory: boolean;
  file: boolean;
  symlink: boolean;
  virtual: boolean;
  mime: string;
  created: string;
  modified: string;
}

export const filesKey = (id: string) => ['server', id, 'files'] as const;

/**
 * Cache keys for file contents. The value type is part of the key namespace — never store two different
 * shapes under one key (a parsed object under the raw-text key crashed the editor, 2026-11-09).
 *  - rawContentKey  → the file's text (string), errors on 404
 *  - derivedKey     → anything parsed/derived from a file, namespaced by `kind`
 */
export const rawContentKey = (id: string, path: string) => [...filesKey(id), 'raw', path] as const;
export const derivedKey = (id: string, kind: string, path: string) =>
  [...filesKey(id), 'derived', kind, path] as const;
const PER_PAGE = 100;

export function useDirectory(id: string, directory: string, sort: SortMode) {
  return useInfiniteQuery({
    queryKey: [...filesKey(id), directory, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/list', {
          params: {
            path: { server: id },
            // biome-ignore lint/suspicious/noExplicitAny: spec has `sort` as a dangling ref (unknown)
            query: { directory, page: pageParam, per_page: PER_PAGE, sort: sort as any },
          },
        }),
      ).then((d) => {
        // a reply without the paged list (proxy page, API change) must surface as a query error with
        // Retry, not crash the route in getNextPageParam
        if (!Array.isArray(d?.entries?.data))
          throw new Error('Unexpected reply from the panel while listing files');
        return d;
      }),
    getNextPageParam: (last) =>
      last.entries.page * last.entries.per_page < last.entries.total ? last.entries.page + 1 : undefined,
  });
}

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.messages.join(' ') || fallback : fallback;
}

/** Wraps a file mutation with toasts + directory invalidation. */
export function useFileOp<TArgs>(
  id: string,
  fn: (a: TArgs) => Promise<unknown>,
  done?: (a: TArgs, r: unknown) => string | null,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, a) => {
      const m = done?.(a, r);
      if (m) toast(m);
      return qc.invalidateQueries({ queryKey: filesKey(id) });
    },
    onError: (e) => toastError(errMsg(e, 'File operation failed')),
  });
}

const p = (id: string) => ({ path: { server: id } });

export const fileApi = {
  read: (id: string, file: string) =>
    unwrap(
      api.GET('/api/client/servers/{server}/files/contents', {
        params: { ...p(id), query: { file } },
        parseAs: 'text',
      }),
    ) as Promise<string>,
  write: (id: string, file: string, content: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/write', {
        params: { ...p(id), query: { file } },
        body: content,
        bodySerializer: (b) => b,
        headers: { 'Content-Type': 'text/plain' },
      }),
    ),
  mkdir: (id: string, root: string, name: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/create-directory', {
        params: p(id),
        body: { root, name },
      }),
    ),
  rename: (id: string, root: string, files: { from: string; to: string }[]) =>
    unwrap(api.PUT('/api/client/servers/{server}/files/rename', { params: p(id), body: { root, files } })),
  remove: (id: string, root: string, files: string[], permanent: boolean) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/delete', {
        params: p(id),
        body: { root, files, permanent },
      }),
    ),
  compress: (
    id: string,
    root: string,
    files: string[],
    format: ArchiveFormat = 'zip',
    name: string | null = null,
  ) =>
    api.POST('/api/client/servers/{server}/files/compress', {
      params: p(id),
      body: { root, files, format, name, foreground: false },
    }),
  /** `destination` is a new name next to the source, or an absolute path (stock FileCopyModal). files.create. */
  copy: (id: string, path: string, destination: string, overwrite = false) =>
    api.POST('/api/client/servers/{server}/files/copy', {
      params: p(id),
      body: { path, destination, overwrite, foreground: false },
    }),
  /** Copy several entries in one call (`files/copy-many`, files.create); existing targets are skipped. */
  copyMany: (id: string, pairs: { from: string; to: string }[]) =>
    api.POST('/api/client/servers/{server}/files/copy-many', {
      params: p(id),
      body: { root: '/', files: pairs, overwrite: false, foreground: false },
    }),
  /** Copy to another server you can reach (source needs files.read-content, destination files.create). */
  copyRemote: (
    id: string,
    root: string,
    names: string[],
    destinationServer: string,
    destination: string,
    overwrite: boolean,
  ) =>
    api.POST('/api/client/servers/{server}/files/copy-remote', {
      params: p(id),
      body: {
        root,
        files: names.map((n) => ({ from: n, to: n })),
        destination,
        destination_server: destinationServer,
        overwrite,
        foreground: false,
      },
    }),
  /** `target` is relative to the link's folder unless it starts with `/`; must stay inside the server. */
  symlink: (id: string, root: string, link: string, target: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/files/create-symlink', {
        params: p(id),
        body: { root, link, target },
      }),
    ),
  /** Extract `file` (absolute) into `root` (stock FileExtractModal). */
  decompressTo: (id: string, root: string, file: string) =>
    api.POST('/api/client/servers/{server}/files/decompress', {
      params: p(id),
      body: { root, file, foreground: false },
    }),
  decompress: (id: string, root: string, file: string) =>
    api.POST('/api/client/servers/{server}/files/decompress', {
      params: p(id),
      body: { root, file, foreground: false },
    }),
  downloadUrl: (id: string, root: string, files: string[], directory: boolean) =>
    unwrap(
      api.GET('/api/client/servers/{server}/files/download', {
        params: { ...p(id), query: { root, files, directory, archive_format: 'zip' } },
      }),
    ).then((d) => d.url),
  uploadUrl: (id: string) =>
    unwrap(api.GET('/api/client/servers/{server}/files/upload', { params: p(id) })).then((d) => d.url),
};

/** 200 = done now, 202 = Wings runs it in the background (finished via WS `operation completed`). */
export async function backgroundable(
  req: Promise<{ response: Response; error?: unknown }>,
): Promise<'done' | 'background'> {
  const r = await req;
  if (r.response.status === 202) return 'background';
  if (!r.response.ok || r.error !== undefined)
    throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
  return 'done';
}
