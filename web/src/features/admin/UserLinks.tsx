// Admin › Users › a user › Sign-in links: which sign-in provider accounts (Discord, Google …) sign this person in.
// T1 table inside the T2 page; Add is a Dialog. Routes [Verified: openapi 1.2.9]:
// GET /api/admin/users/{user}/oauth-links (paged {oauth_links}), POST {oauth_provider_uuid, identifier},
// DELETE /api/admin/users/{user}/oauth-links/{oauth_link}. Providers: GET /api/admin/oauth-providers.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  RichDialog,
  Select,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { all } from './api';

interface Link {
  uuid: string;
  identifier: string;
  last_used?: string | null;
  created: string;
  oauth_provider: { uuid: string; name: string };
}

export function UserLinks({ user }: { user: { uuid: string; username: string } }) {
  const qc = useQueryClient();
  const may = canAdmin('users.update');
  const key = ['admin', 'user', user.uuid, 'oauth-links'];
  const q = useQuery({
    queryKey: key,
    queryFn: () => all<Link>(`/api/admin/users/${user.uuid}/oauth-links`, 'oauth_links'),
  });
  const [adding, setAdding] = useState(false);
  const [drop, setDrop] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async (l: Link) => {
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/users/{user}/oauth-links/{oauth_link}', {
          params: { path: { user: user.uuid, oauth_link: l.uuid } },
        } as never),
      );
      toast({ title: `${l.oauth_provider.name} link removed`, tone: 'ok' });
      setDrop(null);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t remove it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const list = q.data ?? [];
  return (
    <>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.4fr) minmax(0,1fr) 130px 44px' }}
      >
        <div className="r h">
          <span />
          <span>Provider</span>
          <span>Account id</span>
          <span className="x">Last used</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={60} />
        ) : q.isError ? (
          <div className="erow">
            <b>Sign-in links aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : list.length ? (
          list.map((l) => (
            <div className="r" key={l.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="key" size={14} />
              </span>
              <span className="nm">
                <b>{l.oauth_provider.name}</b>
                <small>Linked {ago(l.created)}</small>
              </span>
              <span className="mono" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {l.identifier}
              </span>
              <span className="x">{l.last_used ? ago(l.last_used) : 'Never'}</span>
              <span className="acts">
                {may ? (
                  <IconButton
                    icon="trash"
                    label={`Remove the ${l.oauth_provider.name} link`}
                    onClick={() => setDrop(l)}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="key" title="No sign-in links">
            {user.username} signs in with a password or passkey only.
          </EmptyState>
        )}
      </div>
      {may ? (
        <div style={{ marginTop: 12 }}>
          <Button variant="outline" size="sm" icon="plus" onClick={() => setAdding(true)}>
            Link an account
          </Button>
        </div>
      ) : null}
      <AddLink
        user={user}
        open={adding}
        onOpenChange={setAdding}
        onDone={() => qc.invalidateQueries({ queryKey: key })}
      />
      <ConfirmDialog
        open={!!drop}
        onOpenChange={(o) => !o && setDrop(null)}
        tone="warn"
        icon="key"
        title={`Remove the ${drop?.oauth_provider.name ?? ''} link?`}
        description={`${user.username} can no longer sign in with that account.`}
        confirmLabel="Remove link"
        busy={busy}
        onConfirm={() => drop && void remove(drop)}
      />
    </>
  );
}

function AddLink({
  user,
  open,
  onOpenChange,
  onDone,
}: {
  user: { uuid: string; username: string };
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => Promise<unknown>;
}) {
  const providers = useQuery({
    queryKey: ['admin', 'oauth-providers'],
    enabled: open,
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/oauth-providers', 'oauth_providers'),
  });
  const [prov, setProv] = useState('');
  const [ident, setIdent] = useState('');
  const [busy, setBusy] = useState(false);
  const close = (o: boolean) => {
    if (!o) {
      setProv('');
      setIdent('');
    }
    onOpenChange(o);
  };
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.POST('/api/admin/users/{user}/oauth-links', {
          params: { path: { user: user.uuid } },
          body: { oauth_provider_uuid: prov, identifier: ident.trim() },
        } as never),
      );
      toast({ title: 'Account linked', tone: 'ok' });
      await onDone();
      close(false);
    } catch (e) {
      toast({ title: 'Couldn’t link it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="sm"
      icon="key"
      iconTone="neutral"
      title={`Link an account to ${user.username}`}
      description="They can then sign in with it."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!prov || !ident.trim()}
            onClick={() => void save()}
          >
            Link
          </Button>
        </>
      }
    >
      <Field label="Provider">
        {({ id }) =>
          providers.data ? (
            <Select
              id={id}
              value={prov}
              onChange={setProv}
              placeholder={providers.data.length ? 'Choose…' : 'No providers yet'}
              disabled={!providers.data.length}
              options={providers.data.map((p) => ({ value: p.uuid, label: p.name }))}
            />
          ) : (
            <Skeleton w="100%" h={36} />
          )
        }
      </Field>
      <Field
        label="Account id"
        hint="Their id at the provider (not the username), as the provider reports it."
      >
        {({ id }) => (
          <Input id={id} mono value={ident} maxLength={255} onChange={(e) => setIdent(e.target.value)} />
        )}
      </Field>
    </RichDialog>
  );
}
