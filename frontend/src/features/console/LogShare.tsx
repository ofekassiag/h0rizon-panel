import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { Button } from '@/components/shadcn/button';
import { Checkbox } from '@/components/shadcn/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/shadcn/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/shadcn/field';
import { Icon } from '@/components/ui/Icon';
import { bytes } from '@/lib/format';
import { fitLog, logInsights, MAX_LINES, type PastedLog, pasteLog } from '@/lib/mclogs';
import { redactLine } from '@/lib/redact';
import { toast } from '@/stores/toast';

export type ShareScope = 'all' | 'filtered';

/**
 * "Share log" dialog (owner reference: the Create project dialog): what to share, an IP-hiding option, a tip box
 * saying the link is public, then the mclo.gs link and mclo.gs's automatic problem detection.
 */
export function ShareLogDialog({
  open,
  onOpenChange,
  textFor,
  filterLabel,
  result,
  onResult,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** plain text (ANSI removed) of the whole console or of the current filter */
  textFor: (scope: ShareScope) => string;
  /** e.g. "Errors" when a filter is on; null when everything is shown */
  filterLabel: string | null;
  result: PastedLog | null;
  onResult: (r: PastedLog | null) => void;
}) {
  const [scope, setScope] = useState<ShareScope>('all');
  const [hideIps, setHideIps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const eff: ShareScope = filterLabel ? scope : 'all';
  const raw = open && !result ? textFor(eff) : '';
  const lines = raw ? raw.replace(/\n$/, '').split('\n').length : 0;

  const share = async () => {
    setBusy(true);
    setErr(null);
    try {
      const text = hideIps ? raw.split('\n').map(redactLine).join('\n') : raw;
      const fit = fitLog(text);
      const r = await pasteLog(fit.text);
      onResult(r);
      if (fit.dropped) toast(`Shared the newest ${MAX_LINES.toLocaleString()} lines (mclo.gs limit)`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Sharing failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sharedlg" aria-modal="true">
        <div className="sharehd">
          <DialogTitle>{result ? 'Log shared' : 'Share log'}</DialogTitle>
          <DialogClose asChild>
            <button type="button" className="ib" aria-label="Close">
              <Icon name="x" size={16} />
            </button>
          </DialogClose>
        </div>
        {result ? (
          <ShareResult result={result} />
        ) : (
          <>
            <DialogDescription className="mute">
              Upload the console output to mclo.gs and get a link to send to staff or support.
            </DialogDescription>
            {filterLabel ? (
              <Field>
                <FieldLabel id="share-scope">What to share</FieldLabel>
                <div className="segj" role="radiogroup" aria-labelledby="share-scope">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={scope === 'all'}
                    className={scope === 'all' ? 'on' : ''}
                    onClick={() => setScope('all')}
                  >
                    Everything
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={scope === 'filtered'}
                    className={scope === 'filtered' ? 'on' : ''}
                    onClick={() => setScope('filtered')}
                  >
                    Only {filterLabel.toLowerCase()}
                  </button>
                </div>
                <FieldDescription>
                  The console filter is on; you can share just what it shows.
                </FieldDescription>
              </Field>
            ) : null}
            <div className="sharebox">
              <Icon name="file" size={18} />
              <span className="grow">
                <b>
                  {lines.toLocaleString()} line{lines === 1 ? '' : 's'}
                </b>{' '}
                <span className="mute">· {bytes(new TextEncoder().encode(raw).length)}</span>
              </span>
              <Field orientation="horizontal" className="swb">
                <Checkbox id="share-ips" checked={hideIps} onCheckedChange={(c) => setHideIps(c === true)} />
                <FieldLabel htmlFor="share-ips">Hide IP addresses</FieldLabel>
              </Field>
            </div>
            <div className="sharetip">
              <Icon name="bulb" size={18} />
              <span>
                mclo.gs is a public paste site for Minecraft logs. Anyone with the link can read it, and it
                can't be deleted from here; it expires on its own. Check the log for passwords or tokens
                first.
              </span>
            </div>
            {err ? (
              <p className="bad" role="alert" style={{ margin: '0 0 12px' }}>
                {err}
              </p>
            ) : null}
            <div className="sharefoot">
              <small className="mute grow">Newest {MAX_LINES.toLocaleString()} lines at most</small>
              <Button variant="primary" disabled={busy || !lines} onClick={() => void share()}>
                {busy ? 'Uploading…' : 'Share log'}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ShareResult({ result }: { result: PastedLog }) {
  const ins = useQuery({
    queryKey: ['mclogs', 'insights', result.id],
    queryFn: () => logInsights(result.id),
    staleTime: Infinity,
    retry: 1,
  });
  return (
    <>
      <DialogDescription className="mute">
        {result.lines != null ? `${result.lines.toLocaleString()} lines` : 'Uploaded'}
        {result.errors ? ` · mclo.gs counted ${result.errors} error${result.errors === 1 ? '' : 's'}` : ''}
        {result.expires ? ` · expires ${new Date(result.expires * 1000).toLocaleDateString()}` : ''}
      </DialogDescription>
      <div className="sharebox">
        <Icon name="globe" size={18} />
        <a className="grow mono ell" href={result.url} target="_blank" rel="noopener noreferrer">
          {result.url.replace(/^https:\/\//, '')}
        </a>
        <button
          type="button"
          className="pbtn ol"
          onClick={() => navigator.clipboard?.writeText(result.url).then(() => toast('Link copied'))}
        >
          <Icon name="copy" size={14} /> Copy
        </button>
      </div>
      <section aria-label="Log analysis" className="shareins">
        <h4>What mclo.gs found</h4>
        {ins.isPending ? (
          <p className="mute">Analysing…</p>
        ) : ins.error ? (
          <p className="mute">The analysis isn't available. The log is still shared.</p>
        ) : !ins.data.problems.length ? (
          <p className="mute">No known problems detected.</p>
        ) : (
          <ul>
            {ins.data.problems.map((p, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: problems have no id
              <li key={i}>
                <b>{p.message}</b>
                {p.counter > 1 ? <span className="mute"> ×{p.counter}</span> : null}
                {p.line ? <span className="mute"> · line {p.line}</span> : null}
                {p.solutions.map((s, k) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: solutions have no id
                  <small key={k} className="mute">
                    → {s}
                  </small>
                ))}
              </li>
            ))}
          </ul>
        )}
        {ins.data?.information.length ? (
          <div className="det" style={{ padding: 0, marginTop: 8 }}>
            {ins.data.information.slice(0, 6).map((x) => (
              <Fragment key={x.label}>
                <span>{x.label}</span>
                <span>{x.value}</span>
              </Fragment>
            ))}
          </div>
        ) : null}
      </section>
      <div className="sharefoot">
        <span className="grow" />
        <Button asChild variant="primary">
          <a href={result.url} target="_blank" rel="noopener noreferrer">
            Open on mclo.gs
          </a>
        </Button>
      </div>
    </>
  );
}
