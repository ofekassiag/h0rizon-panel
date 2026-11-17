// Admin › Node › Configuration tab (T3 cards inside the T2 node page): Wings' own config.yml, live from the node, and
// the node token. Config: GET/PATCH /api/admin/nodes/{node}/config, shown as YAML in a `.cbk` code block (header
// "config.yml") with the save bar; secrets are blanked and locked paths taken out before the text is built, and
// saving sends a merge patch of only what changed (wingsConfig.ts has the sources). Token: POST
// /api/admin/nodes/{node}/reset-token [Verified: openapi 1.2.9 → {token_id, token}] behind a typed confirm, then the
// AdminDialogs D6 "reveal once" dialog (warn Alert, `.cbk` with Copy, "I've saved it" gates Done). The current token
// (GET /token) is never fetched.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import {
  Alert,
  Button,
  Checkbox,
  CheckField,
  ConfirmDialog,
  IconButton,
  RichDialog,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { dump, load } from 'js-yaml';
import { useMemo, useState } from 'react';
import { asObj, blankSecrets, type Json, mergeDiff, patchPaths, stripLocked } from './wingsConfig';

type Node = { uuid: string; name: string };

/** The config as the editor shows it: secrets blanked, locked paths out. */
export function editableConfig(config: Json, locked: string[]) {
  return asObj(stripLocked(blankSecrets(config), locked)) ?? {};
}

/** Reads the edited YAML; returns the merge patch, or an error to show. */
export function configPatch(base: Record<string, Json>, text: string) {
  let parsed: unknown;
  try {
    parsed = load(text);
  } catch (e) {
    return { error: (e as Error).message.split('\n')[0] ?? 'Not valid YAML' };
  }
  const obj = asObj(parsed as Json);
  if (!obj) return { error: 'The file must be a map of settings at the top.' };
  return { patch: mergeDiff(base, obj) };
}

const toYaml = (v: unknown) => dump(v, { lineWidth: -1, noRefs: true, sortKeys: false });

export function NodeConfiguration({ node, online }: { node: Node; online: boolean }) {
  return (
    <div className="acol">
      <WingsConfigCard node={node} online={online} />
      <NodeTokenCard node={node} />
    </div>
  );
}

function WingsConfigCard({ node, online }: { node: Node; online: boolean }) {
  const qc = useQueryClient();
  const ro = !canAdmin('nodes.update');
  const key = ['admin', 'node', node.uuid, 'wings-config'];
  const q = useQuery({
    queryKey: key,
    enabled: online,
    retry: false,
    queryFn: async () => {
      const d = (await unwrap(
        api.GET('/api/admin/nodes/{node}/config', { params: { path: { node: node.uuid } } } as never),
      )) as unknown as { config: Json; locked_paths: string[] };
      // blank secrets here, so the token and passwords never reach the query cache
      return { base: editableConfig(d.config, d.locked_paths), locked: d.locked_paths };
    },
  });
  const baseText = useMemo(() => (q.data ? toYaml(q.data.base) : ''), [q.data]);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // a fresh read (after a save) drops the draft
  const [seen, setSeen] = useState(baseText);
  if (seen !== baseText) {
    setSeen(baseText);
    setText(null);
  }
  const cur = text ?? baseText;
  const res = q.data && text !== null ? configPatch(q.data.base, cur) : null;
  const paths = res?.patch ? patchPaths(res.patch) : [];
  const save = async () => {
    if (!res?.patch || !paths.length) return;
    setBusy(true);
    try {
      const r = (await unwrap(
        api.PATCH('/api/admin/nodes/{node}/config', {
          params: { path: { node: node.uuid } },
          body: res.patch,
        } as never),
      )) as { applied: boolean };
      if (r.applied)
        toast({ title: 'Wings configuration saved', description: 'Wings applies it at once.', tone: 'ok' });
      else
        toast({
          title: 'Wings didn’t take the change',
          description: 'This node is set to ignore configuration updates from the panel.',
          tone: 'info',
        });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t save the configuration', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>Wings configuration</h3>
            <small>Wings’ config.yml on {node.name}, read live from the node.</small>
          </div>
        </div>
        {!online ? (
          <div className="erow" style={{ padding: 16 }}>
            <b>The node isn’t answering</b>
            The configuration is read from Wings itself, so it shows once the node is back.
          </div>
        ) : q.isPending ? (
          <Skeleton w="100%" h={240} />
        ) : q.isError ? (
          <div className="erow" style={{ padding: 16 }}>
            <b>Couldn’t read the configuration</b>
            {(q.error as Error).message}
          </div>
        ) : (
          <div style={{ padding: '0 16px 16px', display: 'grid', gap: 12 }}>
            <Alert tone="info" icon="lock" title="Secrets and machine settings stay out">
              The node token and passwords are blank here: leave them blank to keep them. Settings that belong
              to the machine itself ({q.data.locked.length}, such as its token, directories and API port)
              aren’t shown and can only be changed on the node.
            </Alert>
            <div className="cbk">
              <div className="cbk-h">
                <span className="t">config.yml</span>
                {text !== null ? (
                  <Button variant="ghost" size="sm" onClick={() => setText(null)}>
                    Reset
                  </Button>
                ) : null}
              </div>
              <textarea
                className="h0-cfg"
                aria-label="Wings config.yml"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                wrap="off"
                readOnly={ro}
                rows={24}
                value={cur}
                onChange={(e) => setText(e.target.value === baseText ? null : e.target.value)}
              />
            </div>
          </div>
        )}
      </div>
      {text !== null ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            {res?.error
              ? `Not valid YAML · ${res.error}`
              : paths.length
                ? `Unsaved changes · ${paths.length === 1 ? paths[0] : `${paths.length} settings`}`
                : 'No settings changed'}
          </span>
          <Button variant="ghost" onClick={() => setText(null)} disabled={busy}>
            Discard
          </Button>
          <Button variant="primary" busy={busy} disabled={!paths.length} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

function NodeTokenCard({ node }: { node: Node }) {
  const can = canAdmin('nodes.reset-token');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const reset = async () => {
    setBusy(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/nodes/{node}/reset-token', { params: { path: { node: node.uuid } } } as never),
      )) as { token_id: string; token: string };
      setAsk(false);
      setToken(`token_id: ${r.token_id}\ntoken: ${r.token}`);
    } catch (e) {
      toast({ title: 'Couldn’t make a new token', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setToken(null);
    setSaved(false);
  };
  return (
    <div className="acard">
      <div className="frow">
        <div className="fl2">
          <b>Node token</b>
          <small>
            Wings uses it to prove it is this node. Make a new one if it leaked; Wings stops answering until
            its config.yml has the new one.
          </small>
        </div>
        <div className="ctl">
          <Button variant="outline" size="sm" disabled={!can} onClick={() => setAsk(true)}>
            Make a new token…
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={ask}
        onOpenChange={setAsk}
        tone="bad"
        icon="lock"
        title={`Make a new token for ${node.name}?`}
        description="The old token stops working at once. Servers on this node can’t be managed until Wings has the new one."
        typeToConfirm={node.name}
        confirmLabel="Make a new token"
        busy={busy}
        onConfirm={() => void reset()}
      />
      <RichDialog
        open={token !== null}
        onOpenChange={(o) => (!o && saved ? close() : undefined)}
        size="sm"
        icon="lock"
        iconTone="warn"
        title={`Node token for ${node.name}`}
        description="Put these two lines in Wings’ config.yml on the machine, then restart Wings."
        footer={
          <Button variant="primary" size="lg" disabled={!saved} onClick={close}>
            Done
          </Button>
        }
      >
        <Alert tone="warn" icon="help" title="Shown once">
          Close this and you’ll need to make a new token.
        </Alert>
        <div className="cbk sm">
          <div className="cbk-h">
            <span className="t">config.yml</span>
            <IconButton
              icon="copy"
              label="Copy token lines"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(token ?? '')
                  .then(() => toast({ title: 'Token copied', tone: 'ok' }))
                  .catch(() => toast({ title: 'Couldn’t copy it', tone: 'error' }))
              }
            />
          </div>
          <pre style={{ overflow: 'visible' }}>
            <code style={{ minWidth: 0 }}>
              <span className="cl" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {token}
              </span>
            </code>
          </pre>
        </div>
        <CheckField
          checked={saved}
          onChange={setSaved}
          title="I’ve saved it"
          description="Done stays off until this is ticked."
        />
      </RichDialog>
    </div>
  );
}

/** Several nodes at once: a YAML snippet merged into each node's config.yml (PATCH /api/admin/nodes/config
 *  {node_uuids, config} → {applied, ignored_paths}) [Verified: openapi 1.2.9]. Locked paths are ignored by the panel. */
export function BulkConfigDialog({
  nodes,
  open,
  onOpenChange,
}: {
  nodes: { uuid: string; name: string }[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ applied: number; ignored_paths: string[] } | null>(null);
  let parsed: Record<string, Json> | null = null;
  let err: string | null = null;
  if (text.trim())
    try {
      parsed = asObj(load(text) as Json);
      if (!parsed) err = 'It must be a map of settings, like api: { upload_limit: 250 }.';
    } catch (e) {
      err = (e as Error).message.split('\n')[0] ?? 'Not valid YAML';
    }
  const save = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      const r = (await unwrap(
        api.PATCH('/api/admin/nodes/config', { body: { node_uuids: [...sel], config: parsed } } as never),
      )) as { applied: number; ignored_paths: string[] };
      setResult(r);
      toast({
        title: `Applied on ${r.applied} of ${sel.size}`,
        tone: r.applied === sel.size ? 'ok' : 'info',
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'node'] });
    } catch (e) {
      toast({ title: 'Couldn’t apply it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setResult(null);
          setText('');
          setSel(new Set());
        }
        onOpenChange(o);
      }}
      size="md"
      icon="gear"
      iconTone="neutral"
      title="Change Wings settings on several nodes"
      description="The settings you write here are merged into each ticked node’s config.yml; everything else stays."
      footerStart={err ? <span className="hint">{err}</span> : undefined}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!sel.size || !parsed}
            onClick={() => void save()}
          >
            Apply to {sel.size || ''} {sel.size === 1 ? 'node' : 'nodes'}
          </Button>
        </>
      }
    >
      {result ? (
        <Alert
          tone={result.ignored_paths.length ? 'warn' : 'ok'}
          icon="check"
          title={`Applied on ${result.applied} ${result.applied === 1 ? 'node' : 'nodes'}`}
        >
          {result.ignored_paths.length
            ? `Left out (only the machine can change them): ${result.ignored_paths.join(', ')}`
            : 'Nodes that ignore panel updates are not counted.'}
        </Alert>
      ) : null}
      <div className="lst" style={{ maxHeight: 200, overflow: 'auto' }}>
        {nodes.map((n) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
          <label className="pick-r" key={n.uuid}>
            <Checkbox
              label={`Apply on ${n.name}`}
              checked={sel.has(n.uuid)}
              onChange={(on) => {
                const s = new Set(sel);
                if (on) s.add(n.uuid);
                else s.delete(n.uuid);
                setSel(s);
              }}
            />
            <div className="grow">
              <b>{n.name}</b>
            </div>
          </label>
        ))}
      </div>
      <div className="cbk">
        <div className="cbk-h">
          <span className="t">settings to merge (YAML)</span>
        </div>
        <textarea
          className="h0-cfg"
          aria-label="Settings to merge"
          spellCheck={false}
          wrap="off"
          rows={8}
          style={{ minHeight: 160 }}
          placeholder={'api:\n  upload_limit: 250\nsystem:\n  crash_detection:\n    timeout: 90'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
    </RichDialog>
  );
}
