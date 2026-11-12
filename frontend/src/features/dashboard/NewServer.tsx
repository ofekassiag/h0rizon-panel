import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { promptDialog } from '@/components/ui/Dialog';
import { ApiError } from '@/lib/api/client';
import { createServer, selfServeKey, useSelfServeQuota } from '@/lib/api/h0rizon';
import type { ApiFullUser } from '@/lib/api/types';
import { mib } from '@/lib/format';
import { toast, toastError } from '@/stores/toast';

const newKey = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * "New server" on the dashboard. With extension v0.2 and self-serve switched on, it creates a server for the
 * signed-in user within their quota (`POST /api/client/h0rizon/servers`); the server then opens on its setup screen (ADR 0006).
 * Otherwise admins get a link to the classic admin and everyone else a disabled button that says why.
 */
export function NewServerButton({ account }: { account: ApiFullUser | undefined }) {
  const quota = useSelfServeQuota(!!account);
  const qc = useQueryClient();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const q = quota.data;
  const isAdmin = !!account?.admin || (account?.role?.admin_permissions ?? []).includes('servers.create');

  if (q?.enabled) {
    const left = q.max_servers - q.used;
    const full = left <= 0;
    const create = async () => {
      const name = await promptDialog({
        title: 'New server',
        message: `Each server gets ${mib(q.plan.memory_mb)} memory, ${mib(q.plan.disk_mb)} disk and ${q.plan.cpu_percent === 0 ? 'no CPU limit' : `${q.plan.cpu_percent / 100} CPU core${q.plan.cpu_percent === 100 ? '' : 's'}`}. After it's set up you add Minecraft under Instances.`,
        confirmLabel: 'Create server',
        input: {
          label: 'Server name',
          placeholder: 'My server',
          validate: (v) => {
            const n = v.trim().length;
            return n < 3 || n > 64 ? 'Use 3–64 characters.' : null;
          },
        },
      });
      if (!name) return;
      setBusy(true);
      const key = newKey();
      try {
        // one retry with the same key: a dropped reply must not create a second server
        let res: Awaited<ReturnType<typeof createServer>>;
        try {
          res = await createServer(name.trim(), key);
        } catch (e) {
          if (e instanceof ApiError && e.status !== 0 && e.status < 500) throw e;
          res = await createServer(name.trim(), key);
        }
        toast(`${name.trim()} is being set up. Add Minecraft under Instances when it's ready.`);
        void qc.invalidateQueries({ queryKey: ['servers'] });
        void qc.invalidateQueries({ queryKey: selfServeKey });
        nav(`/servers/${res.server}`);
      } catch (e) {
        toastError(
          e instanceof ApiError
            ? e.messages.join(' ') || 'Creating the server failed'
            : 'Creating the server failed',
        );
      } finally {
        setBusy(false);
      }
    };
    return (
      <button
        type="button"
        className="pbtn wh"
        disabled={full || busy}
        onClick={() => void create()}
        title={
          full
            ? q.max_servers === 0
              ? "Your account can't create servers yet. Ask an administrator."
              : `You've used all ${q.max_servers} of your servers.`
            : `${left} of ${q.max_servers} left`
        }
      >
        New server
      </button>
    );
  }
  if (isAdmin)
    return (
      <a
        className="pbtn wh"
        href="https://old.ofekassiag.com/admin/servers/new"
        target="_blank"
        rel="noopener noreferrer"
        title="Self-serve creation is off; admins create servers in the classic admin area"
      >
        New server
      </a>
    );
  return (
    <button
      type="button"
      className="pbtn wh"
      disabled
      title="Creating your own servers isn't turned on here. Ask an administrator."
    >
      New server
    </button>
  );
}

/**
 * Shown on the dashboard instead of the empty stats and server list when the account has no servers yet (and can't
 * see other users' servers). Says in words what the button's tooltip says, since touch screens have no tooltips.
 */
export function FirstRun({ account }: { account: ApiFullUser | undefined }) {
  const quota = useSelfServeQuota(!!account);
  const q = quota.data;
  const isAdmin = !!account?.admin || (account?.role?.admin_permissions ?? []).includes('servers.create');
  const text = quota.isPending
    ? null
    : q?.enabled && q.max_servers - q.used > 0
      ? `You can create ${q.max_servers - q.used === 1 ? 'one server' : `up to ${q.max_servers - q.used} servers`}. Pick a name, then add Minecraft (Paper, Purpur, Vanilla or Fabric) under Instances.`
      : q?.enabled && q.max_servers > 0
        ? `You've used all ${q.max_servers} of your servers. Deleting one frees its slot.`
        : isAdmin
          ? 'Create servers in the classic admin area, or switch on self-serve under Account menu → Self-serve servers.'
          : "Your account doesn't have a server yet. Ask an administrator to create one for you or to share one with you; it shows up here as soon as they do.";
  return (
    <section className="card" aria-labelledby="first-run" style={{ padding: 24, display: 'grid', gap: 12 }}>
      <h3 id="first-run" style={{ margin: 0 }}>
        Get started
      </h3>
      <p className="mute" style={{ margin: 0 }}>
        {text ?? 'Checking what your account can do…'}
      </p>
      <div>
        <NewServerButton account={account} />
      </div>
    </section>
  );
}
