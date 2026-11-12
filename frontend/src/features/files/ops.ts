import type { components } from '@/lib/api/schema';

/**
 * Copy / archive / symlink helpers matching the stock UI @550027d (FileCopyModal, ArchiveCreateModal,
 * `archiveFormatLabelMapping` and `generateArchiveName` in lib).
 */
export type ArchiveFormat = components['schemas']['ArchiveFormat'];

export const ARCHIVE_FORMATS: { value: ArchiveFormat; ext: string }[] = [
  { value: 'tar_gz', ext: '.tar.gz' },
  { value: 'zip', ext: '.zip' },
  { value: 'tar', ext: '.tar' },
  { value: 'tar_xz', ext: '.tar.xz' },
  { value: 'tar_zstd', ext: '.tar.zst' },
  { value: 'tar_bz2', ext: '.tar.bz2' },
  { value: 'tar_lz4', ext: '.tar.lz4' },
  { value: 'tar_lzip', ext: '.tar.lz' },
  { value: 'seven_zip', ext: '.7z' },
];
export const extFor = (f: string) => ARCHIVE_FORMATS.find((a) => a.value === f)?.ext ?? '.tar.gz';

const pad = (n: number) => String(n).padStart(2, '0');
/** Stock default name: `archive-YYYY-MM-DDTHHMMSS<ext>` (local time). */
export function defaultArchiveName(ext: string, now = new Date()) {
  return `archive-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${ext}`;
}

/** Archive name sent to Wings: the typed stem plus the format's extension (a typed extension is kept once). */
export function archiveName(stem: string, format: string, now = new Date()) {
  const ext = extFor(format);
  const s = stem.trim();
  if (!s) return defaultArchiveName(ext, now);
  return s.toLowerCase().endsWith(ext) ? s : s + ext;
}

/** Splits `name` into stem + extension, keeping `.tar.*` together (stock FileCopyModal). */
export function splitExt(name: string): [string, string] {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return [name, ''];
  let stem = name.slice(0, dot);
  let ext = name.slice(dot);
  if (stem.toLowerCase().endsWith('.tar')) {
    ext = stem.slice(-4) + ext;
    stem = stem.slice(0, -4);
  }
  return [stem, ext];
}

/** First free "name copy", "name copy 1" … "name copy 50" in `existing`, as the stock UI does. */
export function copyName(name: string, existing: Iterable<string>, directory = false) {
  const taken = new Set(existing);
  const [stem, ext] = directory ? [name, ''] : splitExt(name);
  for (let i = 0; i <= 50; i++) {
    const n = `${stem}${i ? ` copy ${i}` : ' copy'}${ext}`;
    if (!taken.has(n)) return n;
  }
  return `${stem} copy.${new Date().toISOString()}${ext}`;
}
