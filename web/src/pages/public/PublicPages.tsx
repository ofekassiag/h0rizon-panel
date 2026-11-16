// Public pages linked from the sign-in footer (design system LoginPage: Terms · Privacy · Status · Old panel). The
// design system has no preview for them, so they use its tokens and the sign-in brand header (docs/DESIGN_GAPS.md).
// Terms and Privacy describe what this panel really does; the owner reviews the wording (docs/STATUS.md).
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { Chip, HorizonMark, Skeleton } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { usePublicSettings } from '@/api/queries';
import { CLASSIC } from '@/app/handoff';

const UPDATED = '16 November 2026';

function PublicFrame({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  const settings = usePublicSettings();
  const name = settings.data?.app?.name || 'H0rizon';
  return (
    <div className="h0-doc">
      <header className="h0-doc-h">
        <Link to="/login" className="brand">
          <span className="hz">
            <HorizonMark size={26} />
          </span>
          {name}
        </Link>
        <nav aria-label="Panel information">
          <Link to="/status" activeProps={{ 'aria-current': 'page' }}>
            Status
          </Link>
          <Link to="/terms" activeProps={{ 'aria-current': 'page' }}>
            Terms
          </Link>
          <Link to="/privacy" activeProps={{ 'aria-current': 'page' }}>
            Privacy
          </Link>
        </nav>
      </header>
      <main id="main" className="h0-doc-c h0-in-up" tabIndex={-1}>
        <h1>{title}</h1>
        {lead ? <p className="h0-doc-lead">{lead}</p> : null}
        {children}
      </main>
      <footer className="h0-doc-f">
        <Link to="/login">Sign in</Link>
        <a href={CLASSIC}>Old panel</a>
      </footer>
    </div>
  );
}

/* ---------------- Status ---------------- */

type Health = 'ok' | 'warn' | 'bad';
const TONE: Record<Health, 'running' | 'starting' | 'error'> = {
  ok: 'running',
  warn: 'starting',
  bad: 'error',
};

function Row({ name, sub, health, word }: { name: string; sub?: string; health: Health; word: string }) {
  return (
    <div>
      <div className="grow">
        <b>{name}</b>
        {sub ? <small>{sub}</small> : null}
      </div>
      <Chip tone={TONE[health]}>{word}</Chip>
    </div>
  );
}

export function StatusPage() {
  // the panel itself: how fast it answers its public settings
  const panel = useQuery({
    queryKey: ['status', 'panel'],
    queryFn: async () => {
      const t = performance.now();
      await unwrap(api.GET('/api/settings'));
      return Math.round(performance.now() - t);
    },
    refetchInterval: 30_000,
    retry: false,
  });
  const account = useQuery({
    queryKey: ['status', 'account'],
    queryFn: () => unwrap(api.GET('/api/client/account')).then((d) => d.user),
    retry: false,
  });
  const servers = useQuery({
    queryKey: ['status', 'servers'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers', { params: { query: { page: 1, per_page: 100, other: false } } }),
      ).then((d) => d.servers.data as ApiServer[]),
    enabled: account.isSuccess,
    retry: false,
  });
  const list = (servers.data ?? []).filter((s) => !s.is_suspended).slice(0, 24);
  const res = useQueries({
    queries: list.map((s) => ({
      queryKey: ['status', 'res', s.uuid_short],
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/resources', { params: { path: { server: s.uuid_short } } }),
        ),
      retry: false,
      refetchInterval: 60_000,
    })),
  });
  // a node answers when at least one of your servers on it returned its resources (that goes through Wings)
  const nodes = new Map<
    string,
    { name: string; maint: boolean; ok: number; failed: number; total: number }
  >();
  list.forEach((s, i) => {
    const n = nodes.get(s.node_uuid) ?? {
      name: s.node_name,
      maint: s.node_maintenance_enabled,
      ok: 0,
      failed: 0,
      total: 0,
    };
    n.total++;
    if (res[i]?.isSuccess) n.ok++;
    if (res[i]?.isError) n.failed++;
    nodes.set(s.node_uuid, n);
  });
  const panelHealth: Health = panel.isError ? 'bad' : panel.data != null && panel.data > 1500 ? 'warn' : 'ok';
  const nodeList = [...nodes.values()];
  const allOk = panelHealth === 'ok' && nodeList.every((n) => !n.maint && n.failed < n.total);
  const checked = panel.dataUpdatedAt || panel.errorUpdatedAt;
  return (
    <PublicFrame
      title="Status"
      lead={
        panel.isPending ? (
          'Checking…'
        ) : (
          <>
            <span
              className={`dot ${allOk ? 'running' : panel.isError ? 'error' : 'starting'}`}
              aria-hidden="true"
            />{' '}
            {allOk
              ? 'All systems normal'
              : panel.isError
                ? 'The panel isn’t answering'
                : 'Some things need attention'}
            {checked ? (
              <span className="hint">
                {' '}
                · checked{' '}
                {new Date(checked).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                })}
              </span>
            ) : null}
          </>
        )
      }
    >
      <h2>Panel</h2>
      <div className="kvl">
        {panel.isPending ? (
          <div>
            <Skeleton w="100%" h={20} />
          </div>
        ) : (
          <Row
            name="Panel and sign-in"
            sub={panel.isError ? 'No answer from the panel' : `Answered in ${panel.data} ms`}
            health={panelHealth}
            word={panel.isError ? 'Down' : panelHealth === 'warn' ? 'Slow' : 'Online'}
          />
        )}
      </div>
      <h2>Nodes</h2>
      {account.isSuccess ? (
        nodeList.length ? (
          <div className="kvl">
            {nodeList.map((n) => (
              <Row
                key={n.name}
                name={n.name}
                sub={`${n.total} of your servers`}
                health={n.maint ? 'warn' : n.ok ? 'ok' : n.failed === n.total ? 'bad' : 'warn'}
                word={
                  n.maint
                    ? 'Maintenance'
                    : n.ok
                      ? 'Online'
                      : n.failed === n.total
                        ? 'Not responding'
                        : 'Checking…'
                }
              />
            ))}
          </div>
        ) : (
          <p className="hint">{servers.isPending ? 'Checking…' : 'You have no servers yet.'}</p>
        )
      ) : (
        <p className="hint">
          <Link to="/login" search={{ next: '/status' }}>
            Sign in
          </Link>{' '}
          to see the nodes your servers run on.
        </p>
      )}
    </PublicFrame>
  );
}

/* ---------------- Terms ---------------- */

export function TermsPage() {
  return (
    <PublicFrame title="Terms of use" lead={`Last updated ${UPDATED}. Plain words, short on purpose.`}>
      <h2>What this is</h2>
      <p>
        This panel lets you run and manage Minecraft servers on machines run by the panel’s operator, a
        private person, not a company. It is free to use for the people the operator invites. There is no
        contract and no promised uptime.
      </p>
      <h2>Your account</h2>
      <ul>
        <li>
          Keep your password, passkeys and two-step codes to yourself. You are responsible for what happens on
          your account.
        </li>
        <li>
          The operator can limit, suspend or remove an account or a server, for example after misuse or when
          resources run out.
        </li>
      </ul>
      <h2>What you may not do</h2>
      <ul>
        <li>Anything illegal, or content you have no right to share.</li>
        <li>
          Malware, crypto mining, attacks on other servers or networks, spam, or anything that hurts the
          machine or other users.
        </li>
        <li>Trying to get around limits, permissions or security checks.</li>
      </ul>
      <h2>Minecraft</h2>
      <p>
        Running a Minecraft server means accepting Mojang’s{' '}
        <a href="https://www.minecraft.net/eula" target="_blank" rel="noreferrer">
          Minecraft EULA
        </a>
        . Plugins, mods and modpacks keep their own licences. This panel is not affiliated with Mojang or
        Microsoft.
      </p>
      <h2>Your files and backups</h2>
      <p>
        Your worlds and files stay yours. Backups are kept on the same machine as your server, so a hardware
        failure can lose both: keep your own copy of anything important.
      </p>
      <h2>No warranty</h2>
      <p>
        The panel is provided as it is. The operator does their best to keep it running and your data safe,
        but can’t be held responsible for downtime or lost data.
      </p>
      <h2>Changes</h2>
      <p>
        These terms can change; the date at the top shows the latest version. Using the panel after a change
        means you accept it.
      </p>
      <p>
        See also the <Link to="/privacy">privacy notice</Link>.
      </p>
    </PublicFrame>
  );
}

/* ---------------- Privacy ---------------- */

export function PrivacyPage() {
  return (
    <PublicFrame title="Privacy" lead={`Last updated ${UPDATED}. What this panel keeps about you, and why.`}>
      <h2>What we keep</h2>
      <ul>
        <li>
          <b>Your account:</b> username, email, name if you give one, your password (stored only as a hash),
          two-step settings and passkeys.
        </li>
        <li>
          <b>Activity log:</b> what you did (for example started a server or edited a file), when, and from
          which IP address. It helps you and the operator see what happened.
        </li>
        <li>
          <b>Sign-in sessions:</b> the device and IP address of each session, so you can see and end them.
        </li>
        <li>
          <b>Your servers:</b> their files, worlds, console output, backups and usage history (CPU, memory,
          disk), and how many players were online, kept for 30 days.
        </li>
      </ul>
      <h2>Cookies and storage in your browser</h2>
      <ul>
        <li>
          <b>Session cookie</b> (<code>calagopus_session</code>): keeps you signed in. Needed for the panel to
          work.
        </li>
        <li>
          <b>
            <code>h0_live</code>
          </b>
          : a cookie that only lives until you close the browser; used when you sign in without “Remember me”.
        </li>
        <li>
          <b>Local storage</b> (<code>h0.</code> and <code>h0:</code> keys): your theme, layout choices, and
          player counts this browser saw. It never leaves your browser.
        </li>
      </ul>
      <p>No ads, no analytics, no tracking.</p>
      <h2>Other services</h2>
      <ul>
        <li>
          <b>Cloudflare Turnstile</b> checks that a person, not a bot, is signing in or signing up. Cloudflare
          sees your IP address and browser details for that check (
          <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">
            Cloudflare’s privacy policy
          </a>
          ).
        </li>
        <li>
          <b>mclo.gs</b> receives a server log only when you press Share and confirm. The link is public.
        </li>
        <li>
          <b>Mojang</b> is asked for a player’s ID when you add a player by name, and the marketplace asks
          Modrinth, Hangar or CurseForge for plugins and mods. These requests come from the panel’s server,
          not your browser.
        </li>
      </ul>
      <h2>Who can see it</h2>
      <p>
        You, the people you share a server with (only what you allow them), and the panel’s operator. Nothing
        is sold or shared with anyone else.
      </p>
      <h2>Your choices</h2>
      <p>
        You can change your details and end sessions in your account settings. To have your account and its
        data deleted, ask the operator (the person who gave you access).
      </p>
      <p>
        See also the <Link to="/terms">terms of use</Link>.
      </p>
    </PublicFrame>
  );
}
