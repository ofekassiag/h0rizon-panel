// Upload a modpack zip in Create server (owner, 2026-11-27). For packs the panel can't fetch itself (Technic blocks
// this server; any pack's server files from anywhere): the owner downloads the zip in their own browser and picks it
// in a popover by the start switch (owner: "put it as a Popover", modelled on the Update popover and the owner's
// tooltip reference), or drops it anywhere on the dialog (CreateWizard). Its names guess the loader and Minecraft
// version (core packZip); the chosen zip's card under the modpack list lets the owner change both. After Create the
// zip is uploaded into the first instance and unpacked by Wings, then the chosen software is downloaded over whatever
// server jar the zip had (instances/api importZip, as Instances › Import does). No checksum: the owner chose the file.

import { bytes } from '@h0/core/format';
import { typeIdOf } from '@h0/core/mcjars';
import { Check, ExternalLink, FileArchive, LoaderCircle, Upload, X } from 'lucide-react';
import { Popover as P } from 'radix-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { Button } from '../../ui-shad/button';
import { cn } from '../../ui-shad/cn';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui-shad/select';
import { type PackUpload, type SoftwareProps, uploadBlocked } from '../model';
import { readPack } from '../packFile';

const LOADERS: [string, string][] = [
  ['neoforge', 'NeoForge'],
  ['forge', 'Forge'],
  ['fabric', 'Fabric'],
  ['quilt', 'Quilt'],
];
const loaderName = (s: string) => LOADERS.find(([v]) => v === s)?.[1] ?? s;
export const TECHNIC = 'https://www.technicpack.net/modpacks';

type Props = Pick<SoftwareProps, 'sw' | 'set'>;

/** What the wizard reads from the zip, in a line: "Forge 1.20.1 · 2 mods". */
const readLine = (u: PackUpload) =>
  [
    u.software ? `${loaderName(u.software)}${u.version ? ` ${u.version}` : ''}` : null,
    u.guess.mods ? `${u.guess.mods} mod${u.guess.mods === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** A hidden file input the popover and the card open; the chosen zip goes straight into the wizard. */
function useZipPicker(set: Props['set'], onDone?: () => void) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setErr(null);
    setReading(true);
    try {
      set({ start: 'modpack', pack: null, upload: await readPack(file) });
      onDone?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setReading(false);
    }
  };
  const picker = (
    <input
      ref={input}
      type="file"
      accept=".zip,application/zip"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      data-testid="zip-input"
      onChange={(e) => {
        void choose(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );
  return { picker, open: () => input.current?.click(), reading, err, setErr };
}

function Row({ dot, k, tone, children }: { dot: string; k: string; tone?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
      <dt className="flex-1 text-muted-foreground">{k}</dt>
      <dd className={cn('text-right font-medium', tone)}>{children}</dd>
    </div>
  );
}

/**
 * "Upload zip" by the start switch: a popover that says what a zip can be, then Browse Technic / Choose zip, and a
 * done state in place (Undo, Take me there), as the owner's reference shows.
 */
export function UploadPopover({ sw, set }: Props) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<'ask' | 'done'>('ask');
  const z = useZipPicker(set, () => setPhase('done'));
  const u = sw.upload;
  return (
    <P.Root
      open={open}
      onOpenChange={(o) => {
        if (z.reading) return;
        // back to the question on every open (not on close, so the done state doesn't flash while it leaves)
        if (o) {
          setPhase('ask');
          z.setErr(null);
        }
        setOpen(o);
      }}
    >
      {z.picker}
      <P.Trigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0 transition-[background-color,scale] duration-150 ease-(--ease-out) active:scale-[0.96] data-[state=open]:bg-accent max-sm:size-9 max-sm:px-0 motion-reduce:active:scale-100"
        >
          <Upload />
          {/* phones: the icon alone keeps it in the start switch's row */}
          <span className="max-sm:sr-only">Upload zip</span>
        </Button>
      </P.Trigger>
      <P.Portal>
        <P.Content
          aria-label="Upload a modpack zip"
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="h0-shad h0-popover z-50 w-[20rem] origin-(--radix-popover-content-transform-origin) rounded-2xl border bg-popover p-4 text-popover-foreground shadow-xl outline-none"
        >
          {phase === 'done' && u ? (
            <div className="anim-step flex flex-col items-center px-2 pt-1 pb-0.5 text-center" role="status">
              <span className="anim-pop grid size-8 place-items-center rounded-full bg-success text-black">
                <Check className="size-4" strokeWidth={3} />
              </span>
              <p className="mt-3 max-w-full truncate font-medium text-[15px]" title={u.file.name}>
                {u.file.name}
              </p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                {uploadBlocked(u)
                  ? 'This is an export, not the pack’s files'
                  : readLine(u) || 'Pick its loader and version below'}
              </p>
              <div className="mt-4 flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    set({ upload: null });
                    setOpen(false);
                  }}
                >
                  Undo
                </Button>
                <P.Close asChild>
                  <Button variant="secondary" size="sm">
                    Take me there
                  </Button>
                </P.Close>
              </div>
            </div>
          ) : (
            <div className="anim-step">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium text-[14px]">Upload a modpack zip</p>
                <p className="truncate text-[13px] text-muted-foreground">from your browser</p>
              </div>
              <dl className="mt-3 space-y-1.5 border-t pt-3 text-[13px]">
                <Row dot="bg-success" k="Works with">
                  Technic, server packs
                </Row>
                <Row dot="bg-muted-foreground/40" k="The panel reads">
                  file names only
                </Row>
                <Row dot="bg-destructive" k="Not for" tone="text-destructive">
                  pack exports
                </Row>
              </dl>
              <p className="mt-2.5 text-[12px] text-muted-foreground leading-snug">
                Technic blocks this server, and many Technic packs are on Modrinth or CurseForge too: search
                the list first. You can also drop a zip anywhere on this dialog.
              </p>
              {z.err ? (
                <p role="alert" className="mt-2 text-[12px] text-destructive">
                  {z.err}
                </p>
              ) : null}
              <div className="mt-3.5 flex justify-end gap-2">
                <Button variant="secondary" size="sm" asChild>
                  <a href={TECHNIC} target="_blank" rel="noopener noreferrer" className="no-underline">
                    Browse Technic
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </Button>
                <Button size="sm" disabled={z.reading} onClick={z.open}>
                  {z.reading ? <LoaderCircle className="animate-spin" /> : null}
                  {z.reading ? 'Reading…' : 'Choose zip'}
                </Button>
              </div>
            </div>
          )}
          <P.Arrow width={14} height={7} className="fill-popover" />
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

/** The chosen zip under the modpack list: its name, what it holds, and the loader and Minecraft version to install. */
export function PackUploadCard({ sw, set }: Props) {
  const u = sw.upload;
  const card = useRef<HTMLDivElement>(null);
  const z = useZipPicker(set);
  /** the version the zip named, when MCJars has no such version for the chosen loader */
  const [missing, setMissing] = useState<string | null>(null);
  const vq = useMcVersions(u?.software ? typeIdOf(u.software) : null);
  const releases = (vq.data ?? []).filter((v) => !v.snapshot);

  // the loader and version sit under the list: bring the card into view once a zip is chosen
  const file = u?.file;
  useEffect(() => {
    if (!file) return;
    setMissing(null);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    card.current?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [file]);

  useEffect(() => {
    if (!u?.version || !vq.data) return;
    if (!vq.data.some((v) => v.id === u.version)) {
      setMissing(u.version);
      set({ upload: { ...u, version: '' } });
    }
  }, [u, vq.data, set]);

  if (!u) return null;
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
    <div ref={card} className="anim-step grid gap-3 rounded-xl border p-3">
      {z.picker}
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
        <Button variant="ghost" size="sm" disabled={z.reading} onClick={z.open}>
          {z.reading ? <LoaderCircle className="animate-spin" /> : null}
          Replace
        </Button>
        <Button variant="ghost" size="icon" aria-label="Remove the zip" onClick={() => set({ upload: null })}>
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
      {z.err ? <p className="text-destructive text-xs">{z.err}</p> : null}
    </div>
  );
}
