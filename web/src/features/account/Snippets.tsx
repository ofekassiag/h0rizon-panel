// Command snippets (account page): saved console commands, optionally only for some server types (eggs). Core
// routes [Verified: openapi 1.2.9]: GET/POST /api/client/account/command-snippets, PATCH/DELETE …/{command_snippet},
// POST …/{command_snippet}/duplicate; the eggs a person can pick come from GET /api/client/servers/eggs. The console
// reads a server's snippets from GET /api/client/servers/eggs/{egg}/command-snippets (useEggSnippets).
// The design system has no snippets screen: built from the account page kit (Section, `.sst-us` rows, RichDialog).
import { api, unwrap } from '@h0/core/api/client';
import {
  Button,
  CheckField,
  ConfirmDialog,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Row, Section } from '@/features/settings/kit';
import { fail } from './AccountPage';

export interface Snippet {
  uuid: string;
  name: string;
  eggs: string[];
  command: string;
  created: string;
}
interface Egg {
  uuid: string;
  name: string;
}

const key = ['account', 'command-snippets'] as const;

export const useSnippets = () =>
  useQuery({
    queryKey: key,
    queryFn: async () => {
      const r = await unwrap(
        api.GET('/api/client/account/command-snippets', {
          params: { query: { page: 1, per_page: 100 } } as never,
        }),
      );
      return (r as unknown as { command_snippets: { data: Snippet[] } }).command_snippets.data;
    },
  });

/** Snippets for one server's egg (the console's quick commands). */
export const useEggSnippets = (egg: string | undefined) =>
  useQuery({
    queryKey: ['server-egg', egg, 'command-snippets'],
    queryFn: async () => {
      const r = await unwrap(
        api.GET('/api/client/servers/eggs/{egg}/command-snippets', {
          params: { path: { egg: egg ?? '' } } as never,
        }),
      );
      return (r as unknown as { command_snippets: Snippet[] }).command_snippets;
    },
    enabled: !!egg,
    staleTime: 60_000,
  });

const useEggs = (enabled: boolean) =>
  useQuery({
    queryKey: ['servers', 'eggs'],
    queryFn: async () => {
      const r = await unwrap(
        api.GET('/api/client/servers/eggs', { params: { query: { page: 1, per_page: 100 } } as never }),
      );
      return (r as unknown as { nest_eggs: { data: Egg[] } }).nest_eggs.data;
    },
    enabled,
    staleTime: 5 * 60_000,
  });

export function Snippets() {
  const qc = useQueryClient();
  const list = useSnippets();
  const eggs = useEggs(true);
  const [edit, setEdit] = useState<Snippet | 'new' | null>(null);
  const [del, setDel] = useState<Snippet | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const names = new Map((eggs.data ?? []).map((e) => [e.uuid, e.name]));
  const rows = list.data ?? [];
  return (
    <Section
      id="snippets"
      title="Command snippets"
      sub="Commands you use often, one click away in the console."
      action={
        <Button variant="outline" size="sm" icon="plus" onClick={() => setEdit('new')}>
          Add snippet
        </Button>
      }
    >
      {rows.length ? (
        <div className="sst-us">
          {rows.map((s) => (
            <div key={s.uuid}>
              <span className="av">
                <Icon name="bolt" size={16} />
              </span>
              <span>
                <b>{s.name}</b>
                <small className="mono">{s.command}</small>
              </span>
              <span />
              <span className="mute">
                {s.eggs.length
                  ? s.eggs.map((u) => names.get(u) ?? 'Unknown type').join(', ')
                  : 'Every server'}
              </span>
              <Menu
                trigger={<IconButton icon="dots" label={`Actions for ${s.name}`} />}
                items={[
                  { label: 'Edit…', icon: 'edit', onSelect: () => setEdit(s) },
                  {
                    label: 'Duplicate',
                    icon: 'copy',
                    onSelect: () =>
                      void unwrap(
                        api.POST('/api/client/account/command-snippets/{command_snippet}/duplicate', {
                          params: { path: { command_snippet: s.uuid } },
                          body: { name: `${s.name} copy`.slice(0, 31) } as never,
                        }),
                      ).then(refresh, fail('Couldn’t duplicate it')),
                  },
                  { kind: 'separator' },
                  { label: 'Delete', icon: 'trash', danger: true, onSelect: () => setDel(s) },
                ]}
              />
            </div>
          ))}
        </div>
      ) : (
        <Row
          label={list.isPending ? 'Loading…' : 'No snippets yet'}
          hint="Save a command like “say Restarting in 5 minutes” and run it from the console."
        >
          <span />
        </Row>
      )}
      <SnippetDialog
        key={edit === 'new' ? 'new' : (edit?.uuid ?? 'none')}
        open={!!edit}
        snippet={edit === 'new' ? null : edit}
        eggs={eggs.data ?? []}
        onClose={() => setEdit(null)}
        onDone={refresh}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        title={`Delete ${del?.name ?? 'snippet'}?`}
        description="It disappears from the console on every server."
        confirmLabel="Delete snippet"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            if (del)
              await unwrap(
                api.DELETE('/api/client/account/command-snippets/{command_snippet}', {
                  params: { path: { command_snippet: del.uuid } },
                }),
              );
            await refresh();
            setDel(null);
          } catch (e) {
            fail('Couldn’t delete it')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Section>
  );
}

function SnippetDialog({
  open,
  snippet,
  eggs,
  onClose,
  onDone,
}: {
  open: boolean;
  snippet: Snippet | null;
  eggs: Egg[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(snippet?.name ?? '');
  const [command, setCommand] = useState(snippet?.command ?? '');
  const [only, setOnly] = useState<string[]>(snippet?.eggs ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const valid = name.trim().length >= 1 && name.trim().length <= 31 && command.trim().length > 0;
  const save = async () => {
    setBusy(true);
    setErr(null);
    const body = { name: name.trim(), command: command.trim().replace(/^\//, ''), eggs: only };
    try {
      if (snippet)
        await unwrap(
          api.PATCH('/api/client/account/command-snippets/{command_snippet}', {
            params: { path: { command_snippet: snippet.uuid } },
            body: body as never,
          }),
        );
      else await unwrap(api.POST('/api/client/account/command-snippets', { body: body as never }));
      toast({ title: snippet ? 'Snippet saved' : 'Snippet added', tone: 'ok' });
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
      icon="bolt"
      title={snippet ? 'Edit snippet' : 'Add a snippet'}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!valid} busy={busy} onClick={() => void save()}>
            {snippet ? 'Save' : 'Add snippet'}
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
        <Field label="Name" hint="Up to 31 characters">
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              maxLength={31}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          )}
        </Field>
        <Field label="Command" hint="Without the leading slash" error={err}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              lead="bolt"
              className="mono"
              aria-describedby={describedBy}
              invalid={invalid}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
            />
          )}
        </Field>
        {eggs.length > 1 ? (
          <fieldset className="h0-stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="mute" style={{ marginBottom: 6 }}>
              Show on (none picked = every server)
            </legend>
            {eggs.map((e) => (
              <CheckField
                key={e.uuid}
                title={e.name}
                checked={only.includes(e.uuid)}
                onChange={(on) => setOnly((o) => (on ? [...o, e.uuid] : o.filter((x) => x !== e.uuid)))}
              />
            ))}
          </fieldset>
        ) : null}
        <button type="submit" hidden />
      </form>
    </RichDialog>
  );
}
