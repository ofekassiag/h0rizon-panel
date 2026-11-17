// Admin › Announcements › an announcement: who sees it (servers on chosen locations, nodes, backup targets or eggs)
// and its translations. Who-sees-it is a Dialog of four checkbox lists (AdminDialogs D3 picker rows), like the mount
// allow-lists; the choices go into the editor's draft and save with the rest [Verified: openapi 1.2.9
// AdminApiAnnouncement locations/nodes/backup_configurations/eggs are uuid lists; PATCH takes the same, and
// title_translations / content_translations as {language: text}].
import { Button, Checkbox, Field, IconButton, Input, RichDialog, Select, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { all } from './api';

export interface Audience {
  locations: string[];
  nodes: string[];
  backup_configurations: string[];
  eggs: string[];
}
type Item = { uuid: string; name: string; sub?: string };

export function AudienceDialog({
  open,
  value,
  onOpenChange,
  onApply,
}: {
  open: boolean;
  value: Audience;
  onOpenChange: (o: boolean) => void;
  onApply: (a: Audience) => void;
}) {
  const [v, setV] = useState(value);
  const q = useQuery({
    queryKey: ['admin', 'announcement-audience-choices'],
    enabled: open,
    queryFn: async () => {
      const [locations, nodes, backups, nests] = await Promise.all([
        all<Item>('/api/admin/locations', 'locations'),
        all<Item>('/api/admin/nodes', 'nodes'),
        all<Item>('/api/admin/backup-configurations', 'backup_configurations'),
        all<{ uuid: string; name: string }>('/api/admin/nests', 'nests'),
      ]);
      const eggs = (
        await Promise.all(
          nests.map((n) =>
            all<Item>(`/api/admin/nests/${n.uuid}/eggs`, 'eggs').then((l) =>
              l.map((e) => ({ ...e, sub: n.name })),
            ),
          ),
        )
      ).flat();
      return { locations, nodes, backup_configurations: backups, eggs };
    },
  });
  const groups: [keyof Audience, string][] = [
    ['locations', 'Locations'],
    ['nodes', 'Nodes'],
    ['backup_configurations', 'Backup targets'],
    ['eggs', 'Eggs'],
  ];
  const n = groups.reduce((s, [k]) => s + v[k].length, 0);
  const toggle = (k: keyof Audience, id: string, on: boolean) =>
    setV({ ...v, [k]: on ? [...v[k], id] : v[k].filter((x) => x !== id) });
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      icon="users"
      iconTone="neutral"
      title="Who sees it"
      description="Nothing ticked: everyone. Otherwise people whose servers are on any of the ticked ones."
      footerStart={<span className="hint">{n ? `${n} ticked` : 'Everyone'}</span>}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              onApply(v);
              onOpenChange(false);
            }}
          >
            Use these
          </Button>
        </>
      }
    >
      {q.isPending ? (
        <Skeleton w="100%" h={200} />
      ) : (
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}
        >
          {groups.map(([k, label]) => (
            <div key={k}>
              <b style={{ display: 'block', marginBottom: 8 }}>{label}</b>
              <div className="lst" style={{ maxHeight: 260, overflow: 'auto' }}>
                {(q.data?.[k] ?? []).map((it) => (
                  // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
                  <label className="pick-r" key={it.uuid}>
                    <Checkbox
                      label={`${label}: ${it.name}`}
                      checked={v[k].includes(it.uuid)}
                      onChange={(on) => toggle(k, it.uuid, on)}
                    />
                    <div className="grow">
                      <b>{it.name}</b>
                      {it.sub ? <small>{it.sub}</small> : null}
                    </div>
                  </label>
                ))}
                {q.data?.[k].length ? null : <span className="hint">None yet.</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </RichDialog>
  );
}

const LANGS: [string, string][] = [
  ['he', 'Hebrew'],
  ['en', 'English'],
  ['ar', 'Arabic'],
  ['de', 'German'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['it', 'Italian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['nl', 'Dutch'],
  ['pl', 'Polish'],
  ['pt', 'Portuguese'],
  ['ru', 'Russian'],
  ['tr', 'Turkish'],
  ['uk', 'Ukrainian'],
  ['zh', 'Chinese'],
];
export const langName = (c: string) => LANGS.find(([k]) => k === c)?.[1] ?? c;

/** Per-language title and text; a language with neither is dropped. */
export function Translations({
  title,
  content,
  ro,
  onChange,
}: {
  title: Record<string, string>;
  content: Record<string, string>;
  ro: boolean;
  onChange: (title: Record<string, string>, content: Record<string, string>) => void;
}) {
  const langs = [...new Set([...Object.keys(title), ...Object.keys(content)])];
  const [adding, setAdding] = useState('');
  const free = LANGS.filter(([k]) => !langs.includes(k));
  const set = (lang: string, t: string | null, c: string | null) => {
    const nt = { ...title };
    const nc = { ...content };
    if (t === null) delete nt[lang];
    else nt[lang] = t;
    if (c === null) delete nc[lang];
    else nc[lang] = c;
    onChange(nt, nc);
  };
  return (
    <>
      {langs.map((l) => (
        <div className="frow" key={l} style={{ alignItems: 'flex-start' }}>
          <div className="fl2">
            <b>{langName(l)}</b>
            <small className="mono">{l}</small>
          </div>
          <div className="ctl" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <Input
              aria-label={`Title in ${langName(l)}`}
              disabled={ro}
              value={title[l] ?? ''}
              onChange={(e) => set(l, e.target.value, content[l] ?? '')}
            />
            <textarea
              aria-label={`Text in ${langName(l)}`}
              className="inp"
              rows={3}
              disabled={ro}
              style={{ height: 'auto', padding: 10, resize: 'vertical' }}
              value={content[l] ?? ''}
              onChange={(e) => set(l, title[l] ?? '', e.target.value)}
            />
          </div>
          {ro ? null : (
            <IconButton
              icon="trash"
              label={`Remove the ${langName(l)} translation`}
              onClick={() => set(l, null, null)}
            />
          )}
        </div>
      ))}
      {ro || !free.length ? null : (
        <div className="frow">
          <Field label="Add a language">
            {({ id }) => (
              <Select
                id={id}
                width={200}
                value={adding}
                placeholder="Choose…"
                onChange={(v) => {
                  setAdding('');
                  set(v, '', '');
                }}
                options={free.map(([value, label]) => ({ value, label }))}
              />
            )}
          </Field>
        </div>
      )}
    </>
  );
}
