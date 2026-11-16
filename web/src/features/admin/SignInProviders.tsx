// Admin › Users › Sign-in providers (OAuth), from the admin templates (D-031: T1 list): each provider with its
// switches (on, shown on the sign-in page) that PATCH one field at a time. Adding a provider, discovery, claim
// mappings and the client id/secret stay in the classic admin. The admin GET carries each provider's `client_secret`;
// this page never renders it (PITFALLS: treat like the settings secrets).
// Core routes [Verified: openapi 1.2.9]: GET /api/admin/oauth-providers, PATCH /api/admin/oauth-providers/{oauth_provider}.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { EmptyState, Icon, Skeleton, Switch, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { all } from './api';

interface Provider {
  uuid: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  login_viewable: boolean;
  login_only: boolean;
  login_bypass_two_factor: boolean;
  user_manageable: boolean;
  auth_url: string;
}
const KEY = ['admin', 'oauth-providers'] as const;
const host = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};

export function SignInProviders() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => all<Provider>('/api/admin/oauth-providers', 'oauth_providers'),
  });
  const ro = !canAdmin('oauth-providers.update');
  const [busy, setBusy] = useState<string | null>(null);
  const patch = async (p: Provider, body: Partial<Provider>, done: string) => {
    setBusy(p.uuid);
    try {
      await unwrap(
        api.PATCH('/api/admin/oauth-providers/{oauth_provider}', {
          params: { path: { oauth_provider: p.uuid } },
          body: body as never,
        }),
      );
      toast({ title: done, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/users">
          Users
        </Link>
        <Icon name="chevr" size={14} />
        <span>Sign-in providers</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Sign-in providers <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Let people sign in with Discord, Google, GitHub or your own identity provider.</p>
        </div>
        <a className="pbtn ol" href={`${CLASSIC}/admin/oauth-providers`}>
          <Icon name="out" size={14} />
          Add or edit in classic admin
        </a>
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.6fr) minmax(0,1fr) 90px 150px' }}
      >
        <div className="r h">
          <span />
          <span>Provider</span>
          <span className="x">Signs in at</span>
          <span className="x">On</span>
          <span className="x">On sign-in page</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Sign-in providers aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((p) => (
            <div className={p.enabled ? 'r' : 'r off'} key={p.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="key" size={14} />
              </span>
              <span className="nm">
                <b>{p.name}</b>
                <small>
                  {[
                    p.description,
                    p.login_only ? 'Sign-in only' : null,
                    p.login_bypass_two_factor ? 'Skips two-step' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Sign in and link accounts'}
                </small>
              </span>
              <span className="x mono mute" style={{ fontSize: 12 }}>
                {host(p.auth_url)}
              </span>
              <span className="x">
                <Switch
                  label={`${p.name} on`}
                  checked={p.enabled}
                  disabled={ro || busy === p.uuid}
                  onChange={(enabled) =>
                    void patch(p, { enabled }, enabled ? `${p.name} is on` : `${p.name} is off`)
                  }
                />
              </span>
              <span className="x">
                <Switch
                  label={`Show ${p.name} on the sign-in page`}
                  checked={p.login_viewable}
                  disabled={ro || busy === p.uuid || !p.enabled}
                  onChange={(login_viewable) =>
                    void patch(
                      p,
                      { login_viewable },
                      login_viewable
                        ? `${p.name} shows on the sign-in page`
                        : `${p.name} is hidden from the sign-in page`,
                    )
                  }
                />
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="key" title="No sign-in providers">
            Add one in the classic admin; it can discover the settings from the provider’s address.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        Turning a provider off stops sign-ins with it; linked accounts stay linked.
      </span>
    </div>
  );
}
