// Admin › System › Extensions (REBUILD_PLAN §2.4: "show, don't automate"): what is installed, its version and the
// panel version it was built for, and whether it is on, pending off or failed. Rebuilding, restarting, adding and
// removing extensions restart the panel and stay owner-only actions in the classic admin (CLAUDE.md rule 2).
// Core route [Verified: openapi 1.2.9]: GET /api/admin/extensions {extensions, disabled, pending_disabled, failed,
// management_disabled}; permission extensions.read.
import { api, unwrap } from '@h0/core/api/client';
import { Alert, EmptyState, Icon, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { CLASSIC } from '@/app/handoff';

interface Ext {
  package_name: string;
  description: string;
  authors: string[];
  version: string;
  metadata_toml: { name: string; panel_version: string };
}
interface Res {
  extensions: Ext[];
  disabled: string[];
  pending_disabled: string[];
  failed: Record<string, string>;
  management_disabled: boolean;
}

export function Extensions() {
  const q = useQuery({
    queryKey: ['admin', 'extensions'],
    queryFn: () => unwrap(api.GET('/api/admin/extensions')).then((d) => d as unknown as Res),
    retry: false,
  });
  const failed = Object.entries(q.data?.failed ?? {});
  const state = (e: Ext) =>
    q.data?.failed[e.package_name]
      ? { label: 'Failed', dot: 'error' }
      : q.data?.pending_disabled.includes(e.package_name)
        ? { label: 'Off after restart', dot: 'starting' }
        : q.data?.disabled.includes(e.package_name)
          ? { label: 'Off', dot: '' }
          : { label: 'On', dot: 'running' };
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>System</span>
        <Icon name="chevr" size={14} />
        <span>Extensions</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Extensions <small>{q.data?.extensions.length ?? ''}</small>
          </h2>
          <p>Add-ons built into the panel. H0rizon’s own backend is one of them.</p>
        </div>
        <a className="pbtn ol" href={`${CLASSIC}/admin/extensions`}>
          <Icon name="out" size={14} />
          Manage in classic admin
        </a>
      </div>
      {failed.length ? (
        <Alert
          tone="error"
          icon="x"
          title={`${failed.length} ${failed.length === 1 ? 'extension' : 'extensions'} failed to load`}
        >
          {failed.map(([k, v]) => `${k}: ${v}`).join(' · ')}
        </Alert>
      ) : null}
      <div className="acard atb" style={{ ['--cols' as string]: '28px minmax(0,1.6fr) 140px 110px 140px' }}>
        <div className="r h">
          <span />
          <span>Extension</span>
          <span className="x">Status</span>
          <span className="x">Version</span>
          <span className="x">Built for</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : q.isError ? (
          <div className="erow">
            <b>Extensions aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.extensions.length ? (
          q.data.extensions.map((e) => {
            const st = state(e);
            return (
              <div className="r" key={e.package_name}>
                <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                  <Icon name="plug" size={14} />
                </span>
                <span className="nm">
                  <b>{e.metadata_toml.name}</b>
                  <small>
                    {e.description || e.package_name}
                    {e.authors.length ? ` · by ${e.authors.join(', ')}` : ''}
                  </small>
                </span>
                <span className="x">
                  <span className="chip">
                    <span className={`dot ${st.dot}`} />
                    {st.label}
                  </span>
                </span>
                <span className="x mono" style={{ fontSize: 12.5 }}>
                  {e.version}
                </span>
                <span className="x mono mute" style={{ fontSize: 12.5 }}>
                  Panel {e.metadata_toml.panel_version}
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="plug" title="No extensions installed" />
        )}
      </div>
      <span className="hint">
        Installing, rebuilding or restarting an extension restarts the panel for everyone, so it is only done
        from the classic admin.
      </span>
    </div>
  );
}
