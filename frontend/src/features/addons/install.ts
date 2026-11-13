import { ApiError, api, unwrap } from '@/lib/api/client';
import { checksum } from '@/lib/market';
import type { VersionFile } from '@/lib/modrinth';

/**
 * Install = Wings downloads the file itself (`files/pull`, files.create), we wait until it has the size
 * Modrinth reported (`files/stat`, files.read), then compare `files/fingerprint` sha512 (files.read-content)
 * with the provider's hash (sha512, else sha256, else sha1: the strongest given). A mismatch is deleted
 * permanently (files.delete) and reported.
 */
export type InstallStep = 'download' | 'verify' | 'done';
export type InstallResult = { ok: true } | { ok: false; reason: string };

const p = (id: string) => ({ path: { server: id } });

export async function installFile(
  serverId: string,
  folder: string,
  file: VersionFile,
  onStep: (s: InstallStep) => void = () => {},
  opts: {
    sleep?: (ms: number) => Promise<void>;
    timeoutMs?: number;
    canDelete?: boolean;
    /** shown in messages, e.g. "Hangar" */
    providerName?: string;
  } = {},
): Promise<InstallResult> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const deadline = Date.now() + (opts.timeoutMs ?? 5 * 60_000);
  const path = `${folder.replace(/\/$/, '')}/${file.filename}`;
  const provider = opts.providerName ?? 'Modrinth';
  const sum = checksum(file);
  if (!sum) return { ok: false, reason: `${provider} gave no checksum for this file.` };

  const stat = async () => {
    try {
      const r = await unwrap(
        api.POST('/api/client/servers/{server}/files/stat', {
          params: p(serverId),
          body: { root: folder, files: [file.filename] },
        }),
      );
      return (r.entries[0] as { size?: number } | undefined) ?? null;
    } catch {
      return null;
    }
  };

  const removeFile = () =>
    api
      .POST('/api/client/servers/{server}/files/delete', {
        params: p(serverId),
        body: { root: folder, files: [file.filename], permanent: true },
      })
      .catch(() => undefined);

  if (await stat())
    return { ok: false, reason: `${file.filename} is already in ${folder}. Delete it first to reinstall.` };

  // make sure the folder exists (an "already exists" error is fine)
  await api
    .POST('/api/client/servers/{server}/files/create-directory', {
      params: p(serverId),
      // parent + last segment: the folder may be nested (instances/<slug>/plugins)
      body: {
        root: folder.replace(/\/[^/]*\/?$/, '') || '/',
        name: folder.replace(/\/$/, '').split('/').pop() ?? '',
      },
    })
    .catch(() => undefined);

  onStep('download');
  try {
    await unwrap(
      api.POST('/api/client/servers/{server}/files/pull', {
        params: p(serverId),
        body: { url: file.url, root: folder, name: file.filename, use_header: false, foreground: false },
      }),
    );
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof ApiError ? e.messages.join(' ') || 'Download failed' : 'Download failed',
    };
  }

  for (;;) {
    const s = await stat();
    if (s && s.size === file.size) break;
    if (s && typeof s.size === 'number' && s.size > file.size) break; // let the hash decide
    if (Date.now() > deadline) {
      // never leave an unverified (possibly truncated) file where the server would load it
      if (opts.canDelete !== false) {
        await removeFile();
        return {
          ok: false,
          reason: 'The download did not finish in time, so the partial file was removed. Try again.',
        };
      }
      return { ok: false, reason: `The download did not finish in time. Delete ${path} before restarting.` };
    }
    await sleep(2000);
  }

  onStep('verify');
  let hash = '';
  try {
    const r = await unwrap(
      api.GET('/api/client/servers/{server}/files/fingerprint', {
        params: { ...p(serverId), query: { file: path, algorithm: sum.algorithm as never } },
      }),
    );
    hash = String(r.fingerprint).toLowerCase();
  } catch {
    return {
      ok: false,
      reason: 'Downloaded, but the checksum could not be read. Check the file before using it.',
    };
  }
  if (hash !== sum.value.toLowerCase()) {
    if (opts.canDelete !== false) await removeFile();
    return {
      ok: false,
      reason:
        opts.canDelete !== false
          ? `The downloaded file did not match ${provider}'s checksum and was deleted.`
          : `The downloaded file did not match ${provider}'s checksum. Delete ${path} yourself.`,
    };
  }
  onStep('done');
  return { ok: true };
}
