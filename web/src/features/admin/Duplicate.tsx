// "Duplicate…" for admin lists: a small Dialog asking for what must differ in the copy (its name, and for mounts and
// devices the source and target too), then POST …/{id}/duplicate [Verified: openapi 1.2.9 — locations, nodes and
// egg configurations take {name}; mounts and devices {name, source, target}; announcements no body].
import { api, unwrap } from '@h0/core/api/client';
import { Button, Field, Input, RichDialog, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

export interface DupField {
  key: string;
  label: string;
  initial: string;
  mono?: boolean;
}
export interface DupTarget {
  /** the item's display name */
  name: string;
  /** e.g. /api/admin/mounts/{id}/duplicate */
  url: string;
  fields: DupField[];
  /** query keys to refresh */
  refresh: unknown[];
}

export function DuplicateDialog({
  target,
  onOpenChange,
  onDone,
}: {
  target: DupTarget | null;
  onOpenChange: (o: boolean) => void;
  onDone?: (made: unknown) => void;
}) {
  const qc = useQueryClient();
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries((target?.fields ?? []).map((f) => [f.key, f.initial])),
  );
  const [busy, setBusy] = useState(false);
  const ok = (target?.fields ?? []).every((f) => (vals[f.key] ?? '').trim());
  const save = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const body = target.fields.length
        ? Object.fromEntries(target.fields.map((f) => [f.key, (vals[f.key] ?? '').trim()]))
        : undefined;
      const r = await unwrap(api.POST(target.url as never, (body ? { body } : {}) as never));
      toast({ title: `${body?.name ?? `${target.name} (copy)`} added`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: target.refresh });
      onOpenChange(false);
      onDone?.(r);
    } catch (e) {
      toast({ title: 'Couldn’t duplicate it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!target}
      onOpenChange={onOpenChange}
      size="sm"
      icon="copy"
      iconTone="neutral"
      title={`Duplicate ${target?.name ?? ''}`}
      description={
        target?.fields.length ? 'A copy with the same settings.' : 'A copy with the same text and audience.'
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!ok} onClick={() => void save()}>
            Duplicate
          </Button>
        </>
      }
    >
      {(target?.fields ?? []).map((f) => (
        <Field key={f.key} label={f.label}>
          {({ id }) => (
            <Input
              id={id}
              mono={f.mono}
              value={vals[f.key] ?? ''}
              onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}
            />
          )}
        </Field>
      ))}
    </RichDialog>
  );
}

const nameField = (n: string): DupField => ({
  key: 'name',
  label: 'Name of the copy',
  initial: `${n} (copy)`,
});
export const dupSimple = (kind: string, id: string, name: string, refresh: unknown[]): DupTarget => ({
  name,
  url: `/api/admin/${kind}/${id}/duplicate`,
  fields: [nameField(name)],
  refresh,
});
export const dupWithPaths = (
  kind: 'mounts' | 'devices',
  x: { uuid: string; name: string; source: string; target: string },
  refresh: unknown[],
): DupTarget => ({
  name: x.name,
  url: `/api/admin/${kind}/${x.uuid}/duplicate`,
  fields: [
    nameField(x.name),
    { key: 'source', label: 'Source on the node', initial: x.source, mono: true },
    { key: 'target', label: 'Path in the server', initial: x.target, mono: true },
  ],
  refresh,
});
