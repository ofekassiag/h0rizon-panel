// Admin › Nests & eggs: managing nests and eggs (Dialogs, D-031). Routes [Verified: openapi 1.2.9]:
//  - Nests: POST /api/admin/nests {name, author}, PATCH /nests/{nest} {name, author},
//    DELETE /nests/{nest} {delete_eggs}; POST /nests/{nest}/eggs/update/repository (every egg from its repository).
//  - Eggs: POST /nests/{nest}/eggs (a new egg; the full egg body, here with plain defaults to finish in Settings),
//    POST …/eggs/{egg}/duplicate {name, nest_uuid}, …/move {destination_nest_uuid}, GET …/export (ExportedNestEgg,
//    downloaded as JSON), POST …/update/import/url {url}, POST …/update/repository, DELETE …/eggs/{egg}.
//  - Bulk: POST /nests/{nest}/eggs/move {egg_uuids, destination_nest_uuid}, …/eggs/delete {egg_uuids}.
import { api, unwrap } from '@h0/core/api/client';
import { Button, ConfirmDialog, Field, Input, RichDialog, Select, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

export interface NestRef {
  uuid: string;
  name: string;
  author?: string;
}
const nk = (nest: string) => ({ params: { path: { nest } } });
const ek = (nest: string, egg: string) => ({ params: { path: { nest, egg } } });

function useRun() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['admin'] });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** New nest (nest null) or edit one. */
export function NestDialog({
  nest,
  open,
  onOpenChange,
}: {
  nest: NestRef | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [name, setName] = useState(nest?.name ?? '');
  const [author, setAuthor] = useState(nest?.author ?? '');
  const { busy, run } = useRun();
  const save = () =>
    run(
      () =>
        nest
          ? unwrap(
              api.PATCH('/api/admin/nests/{nest}', {
                ...nk(nest.uuid),
                body: { name: name.trim(), author: author.trim() },
              } as never),
            )
          : unwrap(
              api.POST('/api/admin/nests', { body: { name: name.trim(), author: author.trim() } } as never),
            ),
      nest ? `${name.trim()} saved` : `${name.trim()} added`,
    ).then((ok) => ok && onOpenChange(false));
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      icon="box"
      iconTone="neutral"
      title={nest ? `Edit ${nest.name}` : 'New nest'}
      description="A group of eggs, such as Minecraft or Rust."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!name.trim() || !author.trim()}
            onClick={() => void save()}
          >
            {nest ? 'Save' : 'Add nest'}
          </Button>
        </>
      }
    >
      <Field label="Name">
        {({ id }) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Author" hint="An email or name, shown with its eggs.">
        {({ id }) => <Input id={id} value={author} onChange={(e) => setAuthor(e.target.value)} />}
      </Field>
    </RichDialog>
  );
}

export function DeleteNestDialog({
  nest,
  eggs,
  onOpenChange,
}: {
  nest: NestRef | null;
  eggs: number;
  onOpenChange: (o: boolean) => void;
}) {
  const { busy, run } = useRun();
  return (
    <ConfirmDialog
      open={!!nest}
      onOpenChange={onOpenChange}
      tone="bad"
      title={`Delete ${nest?.name ?? ''}?`}
      description={
        eggs
          ? `Its ${eggs === 1 ? 'egg is' : `${eggs} eggs are`} deleted with it. Eggs still used by servers can’t be deleted, so move those servers first.`
          : 'The nest is empty.'
      }
      typeToConfirm={eggs ? nest?.name : undefined}
      confirmLabel="Delete nest"
      busy={busy}
      onConfirm={() =>
        nest &&
        void run(
          () =>
            unwrap(
              api.DELETE('/api/admin/nests/{nest}', {
                ...nk(nest.uuid),
                body: { delete_eggs: eggs > 0 },
              } as never),
            ),
          `${nest.name} deleted`,
        ).then((ok) => ok && onOpenChange(false))
      }
    />
  );
}

/** The body for a new egg: plain defaults, finished in the egg's Settings tab. */
export function newEggBody(f: {
  name: string;
  author: string;
  imageName: string;
  image: string;
  startup: string;
}) {
  return {
    name: f.name.trim(),
    author: f.author.trim(),
    config_files: [],
    config_startup: { done: [], strip_ansi: false },
    config_stop: { type: 'command', value: 'stop' },
    config_script: {
      container: 'ghcr.io/pterodactyl/installers:debian',
      entrypoint: 'bash',
      content: '#!/bin/bash\n',
    },
    startup_commands: { Default: f.startup.trim() },
    force_outgoing_ip: false,
    separate_port: false,
    features: [],
    docker_images: { [f.imageName.trim() || 'Default']: f.image.trim() },
    file_denylist: [],
  };
}

export function NewEggDialog({
  nests,
  open,
  onOpenChange,
}: {
  nests: NestRef[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const nav = useNavigate();
  const [f, setF] = useState({
    nest: '',
    name: '',
    author: '',
    imageName: 'Java 21',
    image: '',
    startup: '',
  });
  const nest = f.nest || nests[0]?.uuid || '';
  const { busy, run } = useRun();
  const ok = f.name.trim() && f.author.trim() && f.image.trim() && f.startup.trim();
  const save = async () => {
    let made: { uuid: string } | null = null;
    const done = await run(async () => {
      const r = (await unwrap(
        api.POST('/api/admin/nests/{nest}/eggs', { ...nk(nest), body: newEggBody(f) } as never),
      )) as { egg: { uuid: string } };
      made = r.egg;
    }, `${f.name.trim()} added`);
    if (done && made) {
      onOpenChange(false);
      await nav({ to: '/manage/eggs/$nest/$id', params: { nest, id: (made as { uuid: string }).uuid } });
    }
  };
  const text = (k: keyof typeof f, label: string, hint?: string, mono = false) => (
    <Field label={label} hint={hint}>
      {({ id }) => (
        <Input id={id} mono={mono} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
      )}
    </Field>
  );
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon="box"
      iconTone="neutral"
      title="New egg"
      description="Start with the basics; variables, the install script and config files are on its page."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!ok || !nest} onClick={() => void save()}>
            Add egg
          </Button>
        </>
      }
    >
      <Field label="Nest">
        {({ id }) => (
          <Select
            id={id}
            value={nest}
            onChange={(v) => setF({ ...f, nest: v })}
            options={nests.map((n) => ({ value: n.uuid, label: n.name }))}
          />
        )}
      </Field>
      <div className="row2">
        {text('name', 'Name')}
        {text('author', 'Author')}
      </div>
      <div className="row2">
        {text('imageName', 'Image name')}
        {text('image', 'Image', 'ghcr.io/pterodactyl/yolks:java_21', true)}
      </div>
      {text(
        'startup',
        'Startup command',
        'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}',
        true,
      )}
    </RichDialog>
  );
}

/** Pick a nest (Duplicate into, Move to), optionally with a name. */
function NestPickDialog({
  title,
  description,
  nests,
  exclude,
  withName,
  initialName = '',
  confirm,
  open,
  onOpenChange,
  onConfirm,
  busy,
}: {
  title: string;
  description: string;
  nests: NestRef[];
  exclude?: string;
  withName?: boolean;
  initialName?: string;
  confirm: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: (nest: string, name: string) => void;
  busy: boolean;
}) {
  const choices = nests.filter((n) => n.uuid !== exclude);
  const [nest, setNest] = useState('');
  const [name, setName] = useState(initialName);
  const n = nest || choices[0]?.uuid || '';
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      icon="box"
      iconTone="neutral"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!n || (withName && !name.trim())}
            onClick={() => onConfirm(n, name.trim())}
          >
            {confirm}
          </Button>
        </>
      }
    >
      {withName ? (
        <Field label="Name">
          {({ id }) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      ) : null}
      <Field label="Nest">
        {({ id }) =>
          choices.length ? (
            <Select
              id={id}
              value={n}
              onChange={setNest}
              options={choices.map((x) => ({ value: x.uuid, label: x.name }))}
            />
          ) : (
            <span className="hint">There’s no other nest yet.</span>
          )
        }
      </Field>
    </RichDialog>
  );
}

export async function exportEgg(nest: string, egg: { uuid: string; name: string }) {
  const data = await unwrap(
    api.GET('/api/admin/nests/{nest}/eggs/{egg}/export', ek(nest, egg.uuid) as never),
  );
  const url = URL.createObjectURL(
    new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `egg-${egg.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Duplicate / Move / Export / Update from a link / Update from its repository / Delete for one egg. */
export function useEggActions(nests: NestRef[]) {
  const nav = useNavigate();
  const { busy, run } = useRun();
  type E = { nest: string; uuid: string; name: string; fromRepo?: boolean };
  const [dup, setDup] = useState<E | null>(null);
  const [move, setMove] = useState<E | null>(null);
  const [link, setLink] = useState<E | null>(null);
  const [url, setUrl] = useState('');
  const [repo, setRepo] = useState<E | null>(null);
  const [drop, setDrop] = useState<E | null>(null);
  const items = (e: E) => [
    { label: 'Duplicate…', icon: 'copy' as const, onSelect: () => setDup(e) },
    { label: 'Move to nest…', icon: 'arrr' as const, onSelect: () => setMove(e) },
    {
      label: 'Export',
      icon: 'download' as const,
      onSelect: () =>
        void exportEgg(e.nest, e).catch((x) =>
          toast({ title: 'Couldn’t export it', description: (x as Error).message, tone: 'error' }),
        ),
    },
    { label: 'Update from a link…', icon: 'globe' as const, onSelect: () => setLink(e) },
    ...(e.fromRepo
      ? [{ label: 'Update from its repository…', icon: 'refresh' as const, onSelect: () => setRepo(e) }]
      : []),
    { kind: 'separator' as const },
    { label: 'Delete…', icon: 'trash' as const, danger: true, onSelect: () => setDrop(e) },
  ];
  const dialogs = (
    <>
      <NestPickDialog
        key={`dup-${dup?.uuid}`}
        title={`Duplicate ${dup?.name ?? ''}`}
        description="A copy with its variables, scripts and config files."
        nests={nests}
        withName
        initialName={dup ? `${dup.name} (copy)` : ''}
        confirm="Duplicate"
        open={!!dup}
        onOpenChange={(o) => !o && setDup(null)}
        busy={busy}
        onConfirm={(nest, name) => {
          if (!dup) return;
          let made = '';
          void run(async () => {
            const r = (await unwrap(
              api.POST('/api/admin/nests/{nest}/eggs/{egg}/duplicate', {
                ...ek(dup.nest, dup.uuid),
                body: { name, nest_uuid: nest },
              } as never),
            )) as { egg: { uuid: string } };
            made = r.egg.uuid;
          }, `${name} added`).then((ok) => {
            if (!ok) return;
            setDup(null);
            void nav({ to: '/manage/eggs/$nest/$id', params: { nest, id: made } });
          });
        }}
      />
      <NestPickDialog
        key={`move-${move?.uuid}`}
        title={`Move ${move?.name ?? ''}`}
        description="Servers using it keep running; it just lists under another nest."
        nests={nests}
        exclude={move?.nest}
        confirm="Move"
        open={!!move}
        onOpenChange={(o) => !o && setMove(null)}
        busy={busy}
        onConfirm={(nest) => {
          if (!move) return;
          void run(
            () =>
              unwrap(
                api.POST('/api/admin/nests/{nest}/eggs/{egg}/move', {
                  ...ek(move.nest, move.uuid),
                  body: { destination_nest_uuid: nest },
                } as never),
              ),
            `${move.name} moved`,
          ).then((ok) => {
            if (!ok) return;
            setMove(null);
            void nav({ to: '/manage/eggs/$nest/$id', params: { nest, id: move.uuid } });
          });
        }}
      />
      <RichDialog
        open={!!link}
        onOpenChange={(o) => {
          if (!o) {
            setLink(null);
            setUrl('');
          }
        }}
        size="sm"
        icon="globe"
        iconTone="neutral"
        title={`Update ${link?.name ?? ''} from a link`}
        description="Replaces its settings, scripts and variables with the egg file at that address."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setLink(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!/^https?:\/\/\S+$/.test(url.trim())}
              onClick={() =>
                link &&
                void run(
                  () =>
                    unwrap(
                      api.POST('/api/admin/nests/{nest}/eggs/{egg}/update/import/url', {
                        ...ek(link.nest, link.uuid),
                        body: { url: url.trim() },
                      } as never),
                    ),
                  `${link.name} updated`,
                ).then((ok) => {
                  if (ok) {
                    setLink(null);
                    setUrl('');
                  }
                })
              }
            >
              Update
            </Button>
          </>
        }
      >
        <Field label="Egg file address">
          {({ id }) => (
            <Input
              id={id}
              mono
              value={url}
              placeholder="https://…/egg-paper.json"
              onChange={(e) => setUrl(e.target.value)}
            />
          )}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={!!repo}
        onOpenChange={(o) => !o && setRepo(null)}
        tone="warn"
        icon="refresh"
        title={`Update ${repo?.name ?? ''} from its repository?`}
        description="Its settings, scripts and variables are replaced with the repository’s current version."
        confirmLabel="Update"
        busy={busy}
        onConfirm={() =>
          repo &&
          void run(
            () =>
              unwrap(
                api.POST(
                  '/api/admin/nests/{nest}/eggs/{egg}/update/repository',
                  ek(repo.nest, repo.uuid) as never,
                ),
              ),
            `${repo.name} updated`,
          ).then((ok) => ok && setRepo(null))
        }
      />
      <ConfirmDialog
        open={!!drop}
        onOpenChange={(o) => !o && setDrop(null)}
        tone="bad"
        title={`Delete ${drop?.name ?? ''}?`}
        description="Only an egg no server uses can be deleted."
        typeToConfirm={drop?.name}
        confirmLabel="Delete egg"
        busy={busy}
        onConfirm={() =>
          drop &&
          void run(async () => {
            await unwrap(api.DELETE('/api/admin/nests/{nest}/eggs/{egg}', ek(drop.nest, drop.uuid) as never));
            await nav({ to: '/manage/eggs' });
          }, `${drop.name} deleted`).then((ok) => ok && setDrop(null))
        }
      />
    </>
  );
  return { items, dialogs };
}

/** Bulk move / delete of eggs picked in the list, grouped by their nest (the routes are per nest). */
export async function bulkEggs(
  picked: { nest: string; uuid: string }[],
  what: { move: string } | 'delete',
): Promise<number> {
  const by = new Map<string, string[]>();
  for (const p of picked) by.set(p.nest, [...(by.get(p.nest) ?? []), p.uuid]);
  let n = 0;
  for (const [nest, egg_uuids] of by) {
    if (what === 'delete') {
      const r = (await unwrap(
        api.POST('/api/admin/nests/{nest}/eggs/delete', { ...nk(nest), body: { egg_uuids } } as never),
      )) as { deleted: number };
      n += r.deleted;
    } else if (nest !== what.move) {
      const r = (await unwrap(
        api.POST('/api/admin/nests/{nest}/eggs/move', {
          ...nk(nest),
          body: { egg_uuids, destination_nest_uuid: what.move },
        } as never),
      )) as { moved: number };
      n += r.moved;
    }
  }
  return n;
}

export { NestPickDialog };
