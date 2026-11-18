// Server groups on Home (classic parity): the person's own folders of servers. Core routes [Verified: openapi 1.2.9]:
// GET/POST /api/client/servers/groups {name, server_order}, PATCH/DELETE /api/client/servers/groups/{server_group}
// {name (2–31), server_order}. A server may sit in several groups; servers in none show under "Other servers".
// The design system has no groups: each group is a `.hm-sec` heading (as "Your servers") over the same cards.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { Button, CheckField, ConfirmDialog, Field, IconButton, Input, Menu, RichDialog, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

export interface Group {
  uuid: string;
  name: string;
  order: number;
  server_order: string[];
}

const key = ['servers', 'groups'] as const;

export function useGroups() {
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const r = await unwrap(api.GET('/api/client/servers/groups'));
      return ((r as unknown as { server_groups: Group[] }).server_groups ?? []).sort(
        (a, b) => a.order - b.order,
      );
    },
    retry: false,
    staleTime: 60_000,
  });
}

/** Splits the shown servers into the person's groups (in their order) plus the rest. */
export function sections(
  groups: Group[],
  shown: ApiServer[],
): { group: Group | null; servers: ApiServer[] }[] {
  if (!groups.length) return [{ group: null, servers: shown }];
  const byId = new Map(shown.map((s) => [s.uuid, s]));
  const placed = new Set<string>();
  const out = groups.map((g) => {
    const servers = g.server_order.flatMap((u) => {
      const s = byId.get(u);
      if (s) placed.add(u);
      return s ? [s] : [];
    });
    return { group: g, servers };
  });
  const rest = shown.filter((s) => !placed.has(s.uuid));
  return rest.length ? [...out, { group: null, servers: rest }] : out;
}

const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });

export function useGroupActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const [edit, setEdit] = useState<Group | 'new' | null>(null);
  const [del, setDel] = useState<Group | null>(null);
  return { edit, setEdit, del, setDel, refresh };
}

/** The menu on a group's heading. */
export function GroupMenu({ g, onEdit, onDelete }: { g: Group; onEdit: () => void; onDelete: () => void }) {
  return (
    <Menu
      trigger={<IconButton icon="dots" label={`Actions for ${g.name}`} />}
      items={[
        { label: 'Edit group…', icon: 'edit', onSelect: onEdit },
        { kind: 'separator' },
        { label: 'Delete group', icon: 'trash', danger: true, onSelect: onDelete },
      ]}
    />
  );
}

export function GroupDialogs({ list, a }: { list: ApiServer[]; a: ReturnType<typeof useGroupActions> }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <GroupDialog
        key={a.edit === 'new' ? 'new' : (a.edit?.uuid ?? 'none')}
        open={!!a.edit}
        group={a.edit === 'new' ? null : a.edit}
        list={list}
        onClose={() => a.setEdit(null)}
        onDone={a.refresh}
      />
      <ConfirmDialog
        open={!!a.del}
        onOpenChange={(o) => !o && a.setDel(null)}
        tone="bad"
        title={`Delete ${a.del?.name ?? 'group'}?`}
        description="Only the group goes. Its servers stay and show under Other servers."
        confirmLabel="Delete group"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            if (a.del)
              await unwrap(
                api.DELETE('/api/client/servers/groups/{server_group}', {
                  params: { path: { server_group: a.del.uuid } },
                }),
              );
            await a.refresh();
            a.setDel(null);
          } catch (e) {
            fail('Couldn’t delete the group')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

function GroupDialog({
  open,
  group,
  list,
  onClose,
  onDone,
}: {
  open: boolean;
  group: Group | null;
  list: ApiServer[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const [picked, setPicked] = useState<string[]>(group?.server_order ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = name.trim().length;
  const valid = n >= 2 && n <= 31;
  const save = async () => {
    setBusy(true);
    setErr(null);
    // keep the group's existing order, new picks go at the end
    const order = [
      ...(group?.server_order ?? []).filter((u) => picked.includes(u)),
      ...picked.filter((u) => !(group?.server_order ?? []).includes(u)),
    ];
    try {
      if (group)
        await unwrap(
          api.PATCH('/api/client/servers/groups/{server_group}', {
            params: { path: { server_group: group.uuid } },
            body: { name: name.trim(), server_order: order },
          }),
        );
      else
        await unwrap(
          api.POST('/api/client/servers/groups', { body: { name: name.trim(), server_order: order } }),
        );
      toast({ title: group ? 'Group saved' : `${name.trim()} created`, tone: 'ok' });
      onDone();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      icon="folder"
      title={group ? 'Edit group' : 'New group'}
      description="Sort your servers into groups on Home. Only you see them."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!valid} busy={busy} onClick={() => void save()}>
            {group ? 'Save' : 'Create group'}
          </Button>
        </>
      }
    >
      <form
        className="h0-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void save();
        }}
      >
        <Field label="Name" hint="2–31 characters" error={err}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              maxLength={31}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          )}
        </Field>
        <fieldset className="h0-stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="mute" style={{ marginBottom: 6 }}>
            Servers in this group
          </legend>
          {list.map((s) => (
            <CheckField
              key={s.uuid}
              title={s.name}
              checked={picked.includes(s.uuid)}
              onChange={(on) => setPicked((p) => (on ? [...p, s.uuid] : p.filter((x) => x !== s.uuid)))}
            />
          ))}
        </fieldset>
        <button type="submit" hidden />
      </form>
    </RichDialog>
  );
}
