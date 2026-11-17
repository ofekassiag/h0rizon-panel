// Admin › Settings › Email templates (AdminSettings T3 cards, CodeBlock for the HTML, the save bar), per
// ADMIN_CUSTOMISATION.md. Core routes [Verified: openapi 1.2.9; panel shared/src/extensions/email_templates]:
//  - GET /api/admin/system/email/templates → {email_templates: [{identifier, available_variables}]}
//  - GET/PUT …/templates/{identifier} {enabled, subject, content}: PUT fields are double options, so null resets a
//    field to the built-in default and a missing field is left alone.
//  - Variables (the words inside an email, `{{ vars.name }}`): per template …/templates/{identifier}/variables and
//    shared /api/admin/system/email/variables; POST {name, value}, PUT {value} (null = back to default), DELETE.
// Templates are minijinja HTML. The preview fills `{{ … }}` with the variables and sample values and shows the
// result in a sandboxed iframe (no scripts, no same-origin).
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  RichDialog,
  Select,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

interface Template {
  available_variables: string[];
  default_enabled: boolean;
  enabled: boolean;
  default_subject: string;
  subject: string | null;
  default_content: string;
  content: string | null;
}
export interface EmailVar {
  name: string;
  system: boolean;
  template_identifier?: string | null;
  default_value?: string | null;
  value?: string | null;
}
type Draft = { enabled?: boolean; subject?: string | null; content?: string | null };

const BASE = '/api/admin/system/email';
const get = <T,>(url: string) => unwrap(api.GET(url as never, {} as never)) as Promise<T>;
const send = (method: 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) =>
  unwrap(
    (method === 'POST'
      ? api.POST(url as never, { body } as never)
      : method === 'PUT'
        ? api.PUT(url as never, { body } as never)
        : api.DELETE(url as never, {} as never)) as never,
  );

/** "password_reset" → "Password reset" */
export const templateName = (id: string) => {
  const t = id.replace(/[_-]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Fills `{{ path }}` for the preview: vars.* from the variables, a few known names, the rest as [name]. */
export function fillPreview(html: string, vars: Record<string, string>, sample: Record<string, string>) {
  return html
    .replace(/\{%-?[\s\S]*?-?%\}/g, '')
    .replace(/\{\{-?\s*([\w.]+)[^}]*?-?\}\}/g, (_, path: string) => {
      if (path.startsWith('vars.')) return vars[path.slice(5)] ?? `[${path.slice(5)}]`;
      return sample[path] ?? `[${path}]`;
    });
}

/** The PUT body: only what changed; text equal to the default goes back as null (use the default). */
export function templateBody(t: Template, d: Draft) {
  const out: Draft = {};
  if (d.enabled !== undefined && d.enabled !== t.enabled) out.enabled = d.enabled;
  for (const k of ['subject', 'content'] as const) {
    if (!(k in d)) continue;
    const def = k === 'subject' ? t.default_subject : t.default_content;
    const v = d[k] === def ? null : d[k];
    if (v !== t[k]) out[k] = v ?? null;
  }
  return out;
}

export function EmailTemplates({ appName }: { appName: string }) {
  const ro = !canAdmin('email-templates.update');
  const list = useQuery({
    queryKey: ['admin', 'email-templates'],
    queryFn: () =>
      get<{ email_templates: { identifier: string }[] }>(`${BASE}/templates`).then((d) => d.email_templates),
  });
  const [id, setId] = useState<string | null>(null);
  const cur = id ?? list.data?.[0]?.identifier ?? null;
  if (list.isError)
    return (
      <EmptyState icon="lock" title="Email templates aren’t available">
        {(list.error as Error).message}
      </EmptyState>
    );
  if (!list.data) return <Skeleton w="100%" h={320} />;
  return (
    <>
      {cur ? (
        <TemplateEditor
          key={cur}
          id={cur}
          ro={ro}
          appName={appName}
          picker={
            <Select
              inline
              label="Template"
              value={cur}
              onChange={setId}
              options={list.data.map((t) => ({ value: t.identifier, label: templateName(t.identifier) }))}
            />
          }
        />
      ) : null}
      <Variables
        title="Shared words"
        sub="Variables every email can use, as {{ vars.name }}."
        url={`${BASE}/variables`}
        queryKey={['admin', 'email-vars']}
        ro={ro}
      />
    </>
  );
}

function TemplateEditor({
  id,
  ro,
  appName,
  picker,
}: {
  id: string;
  ro: boolean;
  appName: string;
  picker: React.ReactNode;
}) {
  const qc = useQueryClient();
  const url = `${BASE}/templates/${encodeURIComponent(id)}`;
  const key = ['admin', 'email-template', id];
  const q = useQuery({
    queryKey: key,
    queryFn: () => get<{ email_template: Template }>(url).then((d) => d.email_template),
  });
  const vars = useQuery({
    queryKey: [...key, 'vars'],
    queryFn: () => get<{ email_variables: EmailVar[] }>(`${url}/variables`).then((d) => d.email_variables),
  });
  const shared = useQuery({
    queryKey: ['admin', 'email-vars'],
    queryFn: () => get<{ email_variables: EmailVar[] }>(`${BASE}/variables`).then((d) => d.email_variables),
  });
  const [d, setD] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const t = q.data;
  if (q.isError)
    return (
      <div className="acard">
        <div className="erow" style={{ padding: 16 }}>
          <b>This template can’t be read</b>
          {(q.error as Error).message}
        </div>
      </div>
    );
  if (!t) return <Skeleton w="100%" h={320} />;
  const enabled = d.enabled ?? t.enabled;
  const subject = 'subject' in d ? (d.subject ?? t.default_subject) : (t.subject ?? t.default_subject);
  const content = 'content' in d ? (d.content ?? t.default_content) : (t.content ?? t.default_content);
  const body = templateBody(t, d);
  const changed = Object.keys(body).length;
  const custom = (t.subject ?? null) !== null || (t.content ?? null) !== null;
  const words: Record<string, string> = {};
  for (const v of [...(shared.data ?? []), ...(vars.data ?? [])])
    words[v.name] = v.value ?? v.default_value ?? '';
  const preview = fillPreview(content, words, {
    'settings.app.name': appName,
    subject: fillPreview(subject, words, { 'settings.app.name': appName }),
    language: 'en',
  });
  const save = async () => {
    setBusy(true);
    try {
      await send('PUT', url, body);
      toast({ title: `${templateName(id)} saved`, tone: 'ok' });
      setD({});
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t save the template', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>{templateName(id)}</h3>
            <small>
              {custom ? 'Changed from the built-in email.' : 'The built-in email.'} It can use{' '}
              {t.available_variables.map((v, i) => (
                <span key={v}>
                  {i ? ', ' : ''}
                  <span className="mono">{`{{ ${v} }}`}</span>
                </span>
              ))}
              {t.available_variables.length ? ' and ' : ''}your variables.
            </small>
          </div>
          {picker}
        </div>
        <div className="frow">
          <div className="fl2">
            <b>Send this email</b>
            <small>When it’s off, Calagopus doesn’t send it at all.</small>
          </div>
          <div className="ctl">
            <Switch
              label="Send this email"
              checked={enabled}
              disabled={ro}
              onChange={(v) => setD({ ...d, enabled: v })}
            />
          </div>
        </div>
        <div className="frow">
          <div className="fl2">
            <b>Subject</b>
          </div>
          <div className="ctl">
            <Input
              aria-label="Subject"
              disabled={ro}
              value={subject}
              maxLength={255}
              onChange={(e) => setD({ ...d, subject: e.target.value })}
            />
          </div>
        </div>
        <div style={{ padding: '0 16px 16px' }}>
          <div className="cbk">
            <div className="cbk-h">
              <span className="t">{id}.html</span>
              {ro || !custom ? null : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setD({ ...d, subject: null, content: null })}
                >
                  Use the built-in email
                </Button>
              )}
            </div>
            <textarea
              className="h0-cfg"
              aria-label="Email HTML"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              wrap="off"
              readOnly={ro}
              rows={16}
              value={content}
              onChange={(e) => setD({ ...d, content: e.target.value })}
            />
          </div>
        </div>
      </div>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>Preview</h3>
            <small>With your variables and sample values for the rest; links don’t work here.</small>
          </div>
        </div>
        <div style={{ padding: '0 16px 16px' }}>
          <iframe
            title={`${templateName(id)} preview`}
            sandbox=""
            srcDoc={preview}
            style={{ width: '100%', height: 460, border: 0, borderRadius: 10, background: '#fff' }}
          />
        </div>
      </div>
      <Variables
        title="Words in this email"
        sub="Variables only this email uses, as {{ vars.name }}."
        url={`${url}/variables`}
        queryKey={[...key, 'vars']}
        ro={ro}
      />
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changed} {changed === 1 ? 'field' : 'fields'}
          </span>
          <Button variant="ghost" onClick={() => setD({})} disabled={busy}>
            Discard
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={'content' in body && body.content === ''}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

function Variables({
  title,
  sub,
  url,
  queryKey,
  ro,
}: {
  title: string;
  sub: string;
  url: string;
  queryKey: string[];
  ro: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey,
    queryFn: () => get<{ email_variables: EmailVar[] }>(url).then((d) => d.email_variables),
  });
  const [edit, setEdit] = useState<EmailVar | 'new' | null>(null);
  const run = async (f: () => Promise<unknown>, ok: string) => {
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey });
      setEdit(null);
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    }
  };
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>{title}</h3>
          <small>{sub}</small>
        </div>
        {ro ? null : (
          <Button variant="outline" size="sm" icon="plus" onClick={() => setEdit('new')}>
            Add variable
          </Button>
        )}
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : q.isError ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>Variables aren’t available</b>
          {(q.error as Error).message}
        </div>
      ) : q.data.length ? (
        q.data.map((v) => (
          <div className="frow" key={v.name}>
            <div className="fl2">
              <b className="mono" style={{ fontSize: 12.5 }}>
                {v.name}
              </b>
              <small>
                {v.value != null ? v.value : (v.default_value ?? '')}
                {v.value != null && v.default_value ? ' · changed' : ''}
              </small>
            </div>
            {ro ? null : (
              <div className="ctl" style={{ gap: 4 }}>
                <IconButton icon="edit" label={`Edit ${v.name}`} onClick={() => setEdit(v)} />
                {v.system ? null : (
                  <IconButton
                    icon="trash"
                    label={`Delete ${v.name}`}
                    onClick={() =>
                      void run(
                        () => send('DELETE', `${url}/${encodeURIComponent(v.name)}`),
                        `${v.name} deleted`,
                      )
                    }
                  />
                )}
              </div>
            )}
          </div>
        ))
      ) : (
        <EmptyState icon="spark" title="No variables yet" />
      )}
      <VarDialog
        v={edit}
        onOpenChange={(o) => !o && setEdit(null)}
        onSave={(name, value) =>
          run(
            () =>
              edit === 'new'
                ? send('POST', url, { name, value })
                : send('PUT', `${url}/${encodeURIComponent(name)}`, { value }),
            `${name} saved`,
          )
        }
        onReset={(name) =>
          run(
            () => send('PUT', `${url}/${encodeURIComponent(name)}`, { value: null }),
            `${name} is back to default`,
          )
        }
      />
    </div>
  );
}

function VarDialog({
  v,
  onOpenChange,
  onSave,
  onReset,
}: {
  v: EmailVar | 'new' | null;
  onOpenChange: (o: boolean) => void;
  onSave: (name: string, value: string) => Promise<void>;
  onReset: (name: string) => Promise<void>;
}) {
  const isNew = v === 'new';
  const cur = v && v !== 'new' ? v : null;
  const [name, setName] = useState('');
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = isNew ? name.trim() : (cur?.name ?? '');
  const val = value ?? cur?.value ?? cur?.default_value ?? '';
  const bad = isNew && n && !/^[a-z0-9_]+$/i.test(n) ? 'Letters, digits and _ only.' : null;
  const close = (o: boolean) => {
    if (!o) {
      setName('');
      setValue(null);
    }
    onOpenChange(o);
  };
  const go = async (f: () => Promise<void>) => {
    setBusy(true);
    await f();
    setBusy(false);
    setName('');
    setValue(null);
  };
  return (
    <RichDialog
      open={!!v}
      onOpenChange={close}
      size="sm"
      icon="edit"
      iconTone="neutral"
      title={isNew ? 'Add a variable' : `Edit ${n}`}
      description={`Use it in an email as {{ vars.${n || 'name'} }}.`}
      footerStart={
        cur?.value != null && cur.default_value != null ? (
          <Button variant="ghost" onClick={() => void go(() => onReset(n))} disabled={busy}>
            Back to default
          </Button>
        ) : undefined
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!n || !!bad || !val.trim()}
            onClick={() => void go(() => onSave(n, val))}
          >
            Save
          </Button>
        </>
      }
    >
      {isNew ? (
        <Field label="Name" error={bad ?? undefined}>
          {({ id }) => (
            <Input
              id={id}
              mono
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="greeting"
            />
          )}
        </Field>
      ) : null}
      <Field label="Text" hint={cur?.default_value ? `Default: ${cur.default_value}` : undefined}>
        {({ id }) => (
          <textarea
            id={id}
            className="inp"
            rows={4}
            maxLength={8192}
            style={{ width: '100%', height: 'auto', padding: 10, resize: 'vertical' }}
            value={val}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}
