// Progress tray (design system AdminDialogs, D8): a `.tray` panel for bulk work — title and count, minimise and
// close, an accent overall bar, and per-item rows (waiting clock, Spinner, check, or x with the reason). Minimised it
// sits in the bottom-right corner over every admin page (mounted by AdminShell). One job at a time.
import { Icon } from '@h0/ds';
import { create } from 'zustand';

type State = 'wait' | 'run' | 'ok' | 'no';
interface Row {
  id: string;
  name: string;
  state: State;
  detail?: string;
}
interface Tray {
  title: string;
  rows: Row[];
  min: boolean;
  open: boolean;
}
const useTray = create<Tray>(() => ({ title: '', rows: [], min: false, open: false }));
const patch = (id: string, p: Partial<Row>) =>
  useTray.setState((t) => ({ rows: t.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

/**
 * Runs `work` for each item, a few at a time, showing each one in the tray. Resolves with the ids that failed.
 * `work` gets a `report` callback for the row's right-hand text while it runs ("62 %"), and may return a string to
 * keep there when it is done ("2.1 GB"), as the preview's transfer tray shows.
 */
export async function runInTray<T extends { id: string; name: string }>(
  title: string,
  items: T[],
  work: (item: T, report: (detail: string) => void) => Promise<unknown>,
  limit = 3,
): Promise<string[]> {
  useTray.setState({
    title,
    rows: items.map((i) => ({ id: i.id, name: i.name, state: 'wait' })),
    min: false,
    open: true,
  });
  const failed: string[] = [];
  const queue = [...items];
  const worker = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      patch(it.id, { state: 'run' });
      try {
        const id = it.id;
        const r = await work(it, (detail) => patch(id, { detail }));
        patch(it.id, { state: 'ok', detail: typeof r === 'string' ? r : undefined });
      } catch (e) {
        failed.push(it.id);
        patch(it.id, { state: 'no', detail: (e as Error).message });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return failed;
}

export function ProgressTray() {
  const { title, rows, min, open } = useTray();
  if (!open) return null;
  const done = rows.filter((r) => r.state === 'ok' || r.state === 'no').length;
  const failed = rows.filter((r) => r.state === 'no').length;
  const finished = done === rows.length;
  return (
    <div className={min ? 'tray h0-tray min' : 'tray h0-tray'} role="status" aria-label={title}>
      <div className="tray-h">
        <div className="grow">
          <b>{title}</b>
          <small>
            {done} of {rows.length}
            {finished ? (failed ? ` · ${failed} failed` : ' · done') : ''}
          </small>
        </div>
        <button
          type="button"
          className="ib ib-sm"
          aria-label={min ? 'Expand' : 'Minimise'}
          aria-expanded={!min}
          onClick={() => useTray.setState({ min: !min })}
        >
          <Icon name="chev" size={14} />
        </button>
        <button
          type="button"
          className="ib ib-sm"
          aria-label="Close"
          disabled={!finished}
          onClick={() => useTray.setState({ open: false })}
        >
          <Icon name="x" size={14} />
        </button>
      </div>
      <div
        className="tb"
        style={{ ['--v' as string]: `${rows.length ? Math.round((done / rows.length) * 100) : 0}%` }}
      />
      {min ? null : (
        <div className="tray-l">
          {rows.map((r) => (
            <div className="tray-r" key={r.id}>
              {r.state === 'ok' ? (
                <span className="ok">
                  <Icon name="check" size={13} label="Done" />
                </span>
              ) : r.state === 'no' ? (
                <span className="no">
                  <Icon name="x" size={13} label="Failed" />
                </span>
              ) : r.state === 'run' ? (
                <svg
                  className="spn s12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  role="img"
                  aria-label="Working"
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              ) : (
                <span className="mute">
                  <Icon name="clock" size={13} label="Waiting" />
                </span>
              )}
              <span className="grow">{r.name}</span>
              <span className="t">{r.state === 'wait' ? 'Waiting' : (r.detail ?? '')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
