import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { usePublicSettings } from '@/lib/api/queries';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';

/**
 * Account command snippets (docs /docs/panel/features/dashboard/command-snippets): type `!name` in a
 * console to paste `command`. No eggs = every server; otherwise only servers on those eggs.
 */
type Snippet = { uuid: string; name: string; eggs: string[]; command: string; created: string };
const key = ['account', 'command-snippets'] as const;
const NAME = /^[A-Za-z0-9_.-]{1,31}$/;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

function useEggs() {
  return useQuery({
    queryKey: ['account', 'eggs'],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/eggs', { params: { query: { page: 1, per_page: 100 } } })).then(
        (d) => d.nest_eggs.data.map((e) => ({ uuid: e.uuid, name: e.name })),
      ),
    staleTime: 5 * 60_000,
  });
}

function SnippetForm({ snippet, onDone }: { snippet?: Snippet; onDone: () => void }) {
  const qc = useQueryClient();
  const eggs = useEggs();
  const [name, setName] = useState(snippet?.name ?? '');
  const [command, setCommand] = useState(snippet?.command ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set(snippet?.eggs ?? []));
  const [busy, setBusy] = useState(false);
  const nameErr =
    name && !NAME.test(name) ? 'Up to 31 letters, digits, dots, dashes or underscores, no spaces.' : null;
  const save = async () => {
    setBusy(true);
    try {
      const body = { name, command: command.trim(), eggs: [...picked] };
      if (snippet)
        await unwrap(
          api.PATCH('/api/client/account/command-snippets/{command_snippet}', {
            params: { path: { command_snippet: snippet.uuid } },
            body,
          }),
        );
      else await unwrap(api.POST('/api/client/account/command-snippets', { body }));
      toast(snippet ? 'Snippet saved' : `Snippet created. Type !${name} in a console`);
      void qc.invalidateQueries({ queryKey: ['account', 'command-snippets'] });
      onDone();
    } catch (e) {
      toastError(errMsg(e, 'Saving the snippet failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="card"
      aria-label={snippet ? `Edit !${snippet.name}` : 'Create snippet'}
      style={{ marginBottom: 12 }}
    >
      <div className="f">
        <label htmlFor="sn-name">Name (you type !name)</label>
        <input
          id="sn-name"
          className="mono"
          value={name}
          maxLength={31}
          placeholder="restart-warn"
          onChange={(e) => setName(e.target.value.trim())}
        />
        {nameErr ? <span className="bad">{nameErr}</span> : null}
        <label htmlFor="sn-cmd">Command</label>
        <input
          id="sn-cmd"
          className="mono"
          value={command}
          maxLength={1024}
          placeholder="say Restarting in 5 minutes!"
          onChange={(e) => setCommand(e.target.value)}
        />
      </div>
      <p className="mute" style={{ margin: '10px 0 4px' }}>
        Eggs:{' '}
        {picked.size ? `${picked.size} selected` : 'none selected, so the snippet works on every server'}
      </p>
      {eggs.isPending ? (
        <Skeleton h={40} r={10} />
      ) : (
        <div className="hdr" style={{ flexWrap: 'wrap', margin: 0 }}>
          {(eggs.data ?? []).map((e) => (
            <button
              key={e.uuid}
              type="button"
              role="checkbox"
              aria-checked={picked.has(e.uuid)}
              className="swb"
              onClick={() =>
                setPicked((cur) => {
                  const n = new Set(cur);
                  if (n.has(e.uuid)) n.delete(e.uuid);
                  else n.add(e.uuid);
                  return n;
                })
              }
            >
              <span className={picked.has(e.uuid) ? 'cb on' : 'cb'} /> {e.name}
            </button>
          ))}
        </div>
      )}
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={busy || !name || !!nameErr || !command.trim()}
          onClick={() => void save()}
        >
          {snippet ? 'Save' : 'Create'}
        </button>
      </div>
    </section>
  );
}

export function Snippets() {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const eggs = useEggs();
  const [editing, setEditing] = useState<Snippet | 'new' | null>(null);
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/client/account/command-snippets', { params: { query: { page: 1, per_page: 100 } } }),
      ).then((d) => d.command_snippets),
  });
  const max = settings.data?.user?.max_command_snippet_count ?? null;
  const total = list.data?.total ?? 0;
  const eggName = (u: string) => eggs.data?.find((e) => e.uuid === u)?.name ?? 'egg';
  const del = async (s: Snippet) => {
    if (!(await confirmDialog({ title: `Delete !${s.name}?`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      await unwrap(
        api.DELETE('/api/client/account/command-snippets/{command_snippet}', {
          params: { path: { command_snippet: s.uuid } },
        }),
      );
      toast('Snippet deleted');
    } catch (e) {
      toastError(errMsg(e, 'Deleting failed'));
    }
    void qc.invalidateQueries({ queryKey: ['account', 'command-snippets'] });
  };
  const dup = async (s: Snippet) => {
    try {
      await unwrap(
        api.POST('/api/client/account/command-snippets/{command_snippet}/duplicate', {
          params: { path: { command_snippet: s.uuid } },
          body: { name: `${s.name}-copy`.slice(0, 31) },
        }),
      );
      toast('Snippet duplicated');
    } catch (e) {
      toastError(errMsg(e, 'Duplicating failed'));
    }
    void qc.invalidateQueries({ queryKey: ['account', 'command-snippets'] });
  };
  return (
    <section aria-label="Command snippets">
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          Shortcuts for console commands: type <code>!name</code> in a server console and press Enter to paste
          the command.
          {max !== null ? ` ${total} of ${max} used.` : ''}
        </p>
        <button
          type="button"
          className="pbtn wh"
          disabled={editing !== null || (max !== null && total >= max)}
          onClick={() => setEditing('new')}
        >
          <Icon name="plus" size={14} /> Create snippet
        </button>
      </div>
      {editing ? (
        <SnippetForm
          key={editing === 'new' ? 'new' : editing.uuid}
          snippet={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {list.isPending ? (
        <Skeleton h={100} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState>No snippets yet.</EmptyState>
      ) : (
        <div className="lst">
          {(list.data.data as Snippet[]).map((s) => (
            <div key={s.uuid} className="lr">
              <div className="grow" style={{ minWidth: 0 }}>
                <b className="mono">!{s.name}</b>
                <small
                  className="mono"
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {s.command}
                </small>
                <small className="mute">
                  {s.eggs.length ? s.eggs.map(eggName).join(', ') : 'All servers'} · created {ago(s.created)}
                </small>
              </div>
              <Menu
                label={`Actions for !${s.name}`}
                placement="bottom-end"
                trigger={(pp) => (
                  <button type="button" className="ib" aria-label={`Actions for !${s.name}`} {...pp}>
                    <Icon name="dots" />
                  </button>
                )}
                entries={[
                  { type: 'item', label: 'Edit', onSelect: () => setEditing(s) },
                  {
                    type: 'item',
                    label: 'Duplicate',
                    disabled: max !== null && total >= max,
                    onSelect: () => void dup(s),
                  },
                  { type: 'sep' },
                  { type: 'item', label: 'Delete', danger: true, onSelect: () => void del(s) },
                ]}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
