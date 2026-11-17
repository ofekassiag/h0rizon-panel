// Admin › Users › Create user, as a Dialog (pick-and-do). Username, email, role, admin, and how the person gets in:
// a setup email (Calagopus' account-created email lets them choose a password; needs Email set up) or a password typed
// here. [Verified: openapi 1.2.9 POST /api/admin/users → {user}; calagopus-panel shared/src/models/user/mod.rs:
// username ^[a-zA-Z0-9_]{3,15}$, verify_email defaults to true, send_email sends the account-created email.]
import { api, unwrap } from '@h0/core/api/client';
import { Button, DialogTabs, Field, Input, RichDialog, Select, Switch, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { all, useAdminSettings } from './api';

/** Calagopus' username rule, said in words. */
export const badUsername = (u: string) =>
  !u ? null : /^[a-zA-Z0-9_]{3,15}$/.test(u) ? null : '3 to 15 letters, digits or underscores.';
const badEmail = (e: string) =>
  !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? null : 'That isn’t an email address.';

const BLANK = {
  username: '',
  email: '',
  role: 'none',
  admin: false,
  how: 'email' as 'email' | 'password',
  password: '',
};

export function NewUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const settings = useAdminSettings().data as { mail_mode?: { type?: string } } | undefined;
  const mail = settings?.mail_mode?.type !== 'none';
  const roles = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/roles', 'roles'),
    enabled: open,
  });
  const [d, setD] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const how = mail ? d.how : 'password';
  const uErr = badUsername(d.username);
  const eErr = badEmail(d.email.trim());
  const ok = d.username && d.email.trim() && !uErr && !eErr && (how === 'email' || d.password.length >= 8);
  const close = (o: boolean) => {
    if (!o) setD(BLANK);
    onOpenChange(o);
  };
  const create = async () => {
    setBusy(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/users', {
          body: {
            username: d.username,
            email: d.email.trim(),
            role_uuid: d.role === 'none' ? null : d.role,
            admin: d.admin,
            password: how === 'password' ? d.password : null,
            send_email: how === 'email',
            language: 'en',
          } as never,
        }),
      )) as { user: { uuid: string; username: string } };
      toast({
        title: `${r.user.username} created`,
        description: how === 'email' ? 'They get an email to choose a password.' : undefined,
        tone: 'ok',
      });
      close(false);
      await qc.invalidateQueries({ queryKey: ['admin'] });
      await nav({ to: '/manage/users/$id', params: { id: r.user.uuid } });
    } catch (e) {
      toast({ title: 'Couldn’t create the user', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="sm"
      icon="users"
      title="Create user"
      description="They can sign in once they have a password."
      tabs={
        mail ? (
          <DialogTabs
            label="How they get in"
            value={d.how}
            onChange={(how) => setD({ ...d, how })}
            options={[
              { value: 'email', label: 'Send a setup email' },
              { value: 'password', label: 'Set a password' },
            ]}
          />
        ) : undefined
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!ok} onClick={() => void create()}>
            Create user
          </Button>
        </>
      }
    >
      <Field label="Username" error={uErr ?? undefined}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            autoComplete="off"
            value={d.username}
            onChange={(e) => setD({ ...d, username: e.target.value.trim() })}
            placeholder="steve"
          />
        )}
      </Field>
      <Field label="Email" error={eErr ?? undefined}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="email"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            autoComplete="off"
            value={d.email}
            onChange={(e) => setD({ ...d, email: e.target.value })}
            placeholder="steve@example.com"
          />
        )}
      </Field>
      {how === 'password' ? (
        <Field
          label="Password"
          hint={
            mail
              ? 'At least 8 characters.'
              : 'At least 8 characters. Email isn’t set up, so no setup email can be sent.'
          }
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              aria-describedby={describedBy}
              value={d.password}
              onChange={(e) => setD({ ...d, password: e.target.value })}
            />
          )}
        </Field>
      ) : null}
      <Field label="Role" hint="Extra permissions on top of their own servers.">
        {() => (
          <Select
            label="Role"
            value={d.role}
            onChange={(role) => setD({ ...d, role })}
            options={[
              { value: 'none', label: 'No role' },
              ...(roles.data ?? []).map((r) => ({ value: r.uuid, label: r.name })),
            ]}
          />
        )}
      </Field>
      <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
        <div className="fl2">
          <b>Admin</b>
          <small>Full access to this admin area and every server.</small>
        </div>
        <div className="ctl">
          <Switch label="Admin" checked={d.admin} onChange={(admin) => setD({ ...d, admin })} />
        </div>
      </div>
    </RichDialog>
  );
}
