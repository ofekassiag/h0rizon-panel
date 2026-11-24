// Files › copy to other servers and download from a link (classic parity). Core routes [Verified: openapi 1.2.9]:
// POST …/files/copy-remote-many {root, files: [{from, to}], destination, destination_servers (1–25), overwrite}
// → {results}; POST …/files/pull/query {url} → {query_result: {file_name, file_size, final_url}};
// POST …/files/pull {root, url, name, foreground} (as the marketplace installs).
// The design system has neither dialog: RichDialog + Field + CheckField, as the other Files dialogs.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { Button, CheckField, Field, Input, RichDialog, toast } from '@h0/ds';
import { useState } from 'react';
import { useServers } from '@/api/queries';

const P = (id: string) => ({ path: { server: id } });

export function CopyToServersDialog({
  s,
  dir,
  names,
  open,
  onClose,
}: {
  s: ApiServer;
  dir: string;
  names: string[];
  open: boolean;
  onClose: () => void;
}) {
  const servers = useServers('', false);
  const others = (servers.data ?? []).filter((x) => x.uuid !== s.uuid && !x.is_suspended);
  const [to, setTo] = useState<string[]>([]);
  const [dest, setDest] = useState(dir);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const close = () => {
    setTo([]);
    setErr(null);
    onClose();
  };
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/files/copy-remote-many', {
          params: P(s.uuid_short),
          body: {
            root: dir,
            files: names.map((n) => ({ from: n, to: n })),
            destination: dest.trim() || '/',
            destination_servers: to,
            overwrite,
          } as never,
        }),
      );
      toast({
        title: `Copying ${names.length === 1 ? names[0] : `${names.length} items`}`,
        description: `To ${to.length === 1 ? (others.find((o) => o.uuid === to[0])?.name ?? '1 server') : `${to.length} servers`}. It runs in the background.`,
        tone: 'working',
      });
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      tile={false}
      icon="copy"
      title={`Copy ${names.length === 1 ? names[0] : `${names.length} items`} to other servers`}
      description="The originals stay here."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!to.length || to.length > 25}
            busy={busy}
            onClick={() => void go()}
          >
            Copy
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        {others.length ? (
          <fieldset className="h0-stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="mute" style={{ marginBottom: 6 }}>
              Copy to
            </legend>
            {others.map((o) => (
              <CheckField
                key={o.uuid}
                title={o.name}
                description={o.egg?.name}
                checked={to.includes(o.uuid)}
                onChange={(on) => setTo((t) => (on ? [...t, o.uuid] : t.filter((x) => x !== o.uuid)))}
              />
            ))}
          </fieldset>
        ) : (
          <p className="mute">{servers.isPending ? 'Loading your servers…' : 'You have no other servers.'}</p>
        )}
        <Field label="Into the folder" hint="On each server you picked" error={err}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              lead="folder"
              className="mono"
              aria-describedby={describedBy}
              invalid={invalid}
              value={dest}
              onChange={(e) => setDest(e.target.value)}
            />
          )}
        </Field>
        <CheckField
          checked={overwrite}
          onChange={setOverwrite}
          title="Replace files that are already there"
        />
      </div>
    </RichDialog>
  );
}

export function PullDialog({
  s,
  dir,
  open,
  onClose,
  onDone,
}: {
  s: ApiServer;
  dir: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [info, setInfo] = useState<{ size?: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const okUrl = /^https?:\/\/\S+$/i.test(url.trim());
  const close = () => {
    setUrl('');
    setName('');
    setInfo(null);
    setErr(null);
    onClose();
  };
  const check = async () => {
    if (!okUrl) return;
    setErr(null);
    try {
      const r = await unwrap(
        api.POST('/api/client/servers/{server}/files/pull/query', {
          params: P(s.uuid_short),
          body: { url: url.trim() },
        }),
      );
      const q = (r as unknown as { query_result: { file_name?: string | null; file_size?: number | null } })
        .query_result;
      setInfo({ size: q.file_size });
      if (!name && q.file_name) setName(q.file_name);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/files/pull', {
          params: P(s.uuid_short),
          body: { root: dir, url: url.trim(), name: name.trim() || undefined, foreground: false } as never,
        }),
      );
      toast({
        title: `Downloading ${name.trim() || 'the file'}`,
        description: `Into ${dir}`,
        tone: 'working',
      });
      onDone();
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="download"
      title="Download from a link"
      description={`The server fetches the file straight into ${dir}.`}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!okUrl} busy={busy} onClick={() => void go()}>
            Download
          </Button>
        </>
      }
    >
      <form
        className="h0-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (okUrl) void go();
        }}
      >
        <Field
          label="Link"
          hint={info?.size ? `About ${bytes(info.size)}` : 'An https:// address of the file'}
          error={err}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              lead="globe"
              type="url"
              inputMode="url"
              aria-describedby={describedBy}
              invalid={invalid}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setInfo(null);
              }}
              onBlur={() => void check()}
              autoFocus
            />
          )}
        </Field>
        <Field label="Save as" hint="Leave empty to use the name from the link">
          {({ id, describedBy }) => (
            <Input
              id={id}
              lead="file"
              className="mono"
              aria-describedby={describedBy}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <button type="submit" hidden />
      </form>
    </RichDialog>
  );
}
