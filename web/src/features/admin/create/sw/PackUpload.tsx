// "Upload a modpack zip" in the Create server modpack step (owner, 2026-11-27). For packs the panel can't fetch
// itself (Technic blocks this server; any pack's server files from anywhere): the owner downloads the zip in their
// own browser and picks it here. Its names guess the loader and Minecraft version (core packZip), which the owner can
// change. After Create the zip is uploaded into the first instance and unpacked by Wings, then the chosen software is
// downloaded over whatever server jar the zip had (instances/api importZip, as Instances › Import does). There is
// no checksum: the file is trusted because the owner chose it.

import { bytes } from '@h0/core/format';
import { typeIdOf } from '@h0/core/mcjars';
import { detectPack, readZipNames } from '@h0/core/packZip';
import { FileArchive, Loader2, Upload, X } from 'lucide-react';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { Button } from '../../ui-shad/button';
import { cn } from '../../ui-shad/cn';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui-shad/select';
import { type SoftwareProps, uploadBlocked } from '../model';

const LOADERS: [string, string][] = [
  ['neoforge', 'NeoForge'],
  ['forge', 'Forge'],
  ['fabric', 'Fabric'],
  ['quilt', 'Quilt'],
];

export function PackUpload({ sw, set }: Pick<SoftwareProps, 'sw' | 'set'>) {
  const u = sw.upload;
  const input = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  /** the version the zip named, when MCJars has no such version for the chosen loader */
  const [missing, setMissing] = useState<string | null>(null);
  const vq = useMcVersions(u?.software ? typeIdOf(u.software) : null);
  const releases = (vq.data ?? []).filter((v) => !v.snapshot);

  useEffect(() => {
    if (!u?.version || !vq.data) return;
    if (!vq.data.some((v) => v.id === u.version)) {
      setMissing(u.version);
      set({ upload: { ...u, version: '' } });
    }
  }, [u, vq.data, set]);

  // the loader and version sit under the list: bring the card into view once a zip is chosen
  const file = u?.file;
  useEffect(() => {
    if (!file) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    card.current?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [file]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setErr(null);
    setMissing(null);
    if (!/\.zip$/i.test(file.name)) {
      setErr('Pick a .zip file.');
      return;
    }
    setReading(true);
    try {
      const guess = detectPack(await readZipNames(file));
      set({
        pack: null,
        upload: { file, software: guess.software ?? '', version: guess.version ?? '', guess },
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setReading(false);
    }
  };
  const drop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setOver(false);
    void choose(e.dataTransfer.files[0]);
  };
  const picker = (
    <input
      ref={input}
      type="file"
      accept=".zip,application/zip"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        void choose(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  if (!u)
    return (
      <div className="grid gap-1.5">
        {picker}
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          disabled={reading}
          className={cn(
            'flex w-full min-w-0 items-center gap-3 rounded-xl border border-dashed p-3 text-left transition-[background-color,border-color] duration-150',
            over ? 'border-brand/70 bg-brand/10' : 'hover:bg-accent/50',
          )}
        >
          <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
            {reading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-4" aria-hidden="true" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium">
              {reading ? 'Reading the zip…' : 'Upload a modpack zip'}
            </span>
            <span className="text-muted-foreground block text-xs">
              A Technic pack, or any pack’s server files, downloaded in your browser
            </span>
          </span>
        </button>
        {err ? <p className="text-destructive text-xs">{err}</p> : null}
      </div>
    );

  const g = u.guess;
  const note =
    g.kind === 'curseforge-export'
      ? 'This is a CurseForge pack export: it lists its mods instead of holding them. Find the pack in the list above, or upload its server files.'
      : g.kind === 'modrinth-export'
        ? 'This is a Modrinth pack export: it lists its mods instead of holding them. Find the pack in the list above, or upload its server files.'
        : g.kind === 'technic-client'
          ? 'This is a Technic client pack. It can hold client-only mods that stop a server from starting; use the pack’s server download if it has one.'
          : g.mods === 0
            ? 'This zip has no mods folder.'
            : null;
  const blocked = uploadBlocked(u);

  return (
    <div ref={card} className="grid gap-3 rounded-xl border p-3">
      {picker}
      <div className="flex min-w-0 items-center gap-3">
        <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
          <FileArchive className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium" title={u.file.name}>
            {u.file.name}
          </span>
          <span className="text-muted-foreground block text-xs">
            {[bytes(u.file.size), g.mods ? `${g.mods} mod${g.mods === 1 ? '' : 's'}` : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
          Replace
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Remove the zip"
          onClick={() => {
            setMissing(null);
            set({ upload: null });
          }}
        >
          <X className="size-4" />
        </Button>
      </div>
      {note ? (
        <p role="status" className={cn('text-xs', blocked ? 'text-destructive' : 'text-muted-foreground')}>
          {note}
        </p>
      ) : null}
      {blocked ? null : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Select
            value={u.software || undefined}
            onValueChange={(v) => {
              setMissing(null);
              set({ upload: { ...u, software: v } });
            }}
          >
            <SelectTrigger aria-label="Loader" className="w-full">
              <span className="text-muted-foreground">Loader</span>
              <SelectValue placeholder="Pick one" />
            </SelectTrigger>
            <SelectContent>
              {LOADERS.map(([v, l]) => (
                <SelectItem key={v} value={v}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={u.version || undefined}
            disabled={!u.software || !releases.length}
            onValueChange={(v) => {
              setMissing(null);
              set({ upload: { ...u, version: v } });
            }}
          >
            <SelectTrigger aria-label="Minecraft version" className="w-full">
              <span className="text-muted-foreground">Minecraft</span>
              <SelectValue placeholder={u.software && vq.isLoading ? 'Loading…' : 'Pick one'} />
            </SelectTrigger>
            <SelectContent>
              {releases.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {blocked ? null : (
        <p className="text-muted-foreground text-xs">
          {missing
            ? `The zip names Minecraft ${missing}, which MCJars doesn’t have for this loader: pick the version.`
            : g.software && g.version
              ? 'Read from the zip; change them if they’re wrong. The newest build of that loader is installed, then the zip is unpacked over it.'
              : 'Pick the loader and Minecraft version the pack runs on (its page says). The newest build of that loader is installed with the zip.'}
        </p>
      )}
      {err ? <p className="text-destructive text-xs">{err}</p> : null}
    </div>
  );
}
