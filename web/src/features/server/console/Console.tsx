// The server console, one design everywhere (design system Console + CommandInput + Marker): `.con.cmdb` with the
// toolbar (level tabs with counts, filter, Share, ⋯ menu with text size, timestamps, save, copy, pop out, clear), the
// `.term` log (at most 1 000 lines in view, older ones load on scroll-up, "Jump to latest" when scrolled up, power
// changes as `.mkr.sep` markers, sent commands echoed as muted `>` lines) and the `.cmd` line (history on Up/Down,
// `.sug` completions with Tab, `.cmd.bad` when a vanilla command misses its argument).
import { parseAnsi } from '@h0/core/ansi';
import type { ApiServer } from '@h0/core/api/types';
import { classify, type LogLevel } from '@h0/core/console/levels';
import { fitLog, type PastedLog, pasteLog } from '@h0/core/mclogs';
import { checkCommand, isMinecraftEgg, type Suggestion, suggest } from '@h0/core/minecraft/commands';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { storage } from '@h0/core/storage';
import { Button, Icon, IconButton, type IconName, Input, Menu, RichDialog, toast, useSlider } from '@h0/ds';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StoreApi } from 'zustand';
import { type ConsoleLine, type ConsoleState, pushLine, useConsole } from '../socket';
import { openConsolePopout } from './popout';

const LEVEL_TABS: { id: LogLevel | 'all'; label: string; dot?: 'error' | 'starting' }[] = [
  { id: 'all', label: 'All' },
  { id: 'error', label: 'Errors', dot: 'error' },
  { id: 'warn', label: 'Warnings', dot: 'starting' },
  { id: 'info', label: 'Info' },
  { id: 'chat', label: 'Chat' },
];
const LINE_CLASS: Partial<Record<LogLevel, string>> = { error: 'e', warn: 'w', system: 'm' };
const VIEW = 1000;
const MORE = 500;
const SIZES = { s: 11.5, m: 12.5, l: 14 } as const;
type Size = keyof typeof SIZES;
const MARKER_ICON: Record<string, IconName> = { ok: 'play', err: 'x', warn: 'bulb' };

const stored = storage.pick;
const store = storage.set;

const hms = (t: number) =>
  new Date(t).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
const hm = (t: number) => hms(t).slice(0, 5);
/** Minecraft lines carry their own time (`[12:00:00 INFO]`, `[12:00:00] [...]`); others get the arrival time. */
const HAS_TIME = /^\s*\[\d{2}:\d{2}:\d{2}/;

interface Row {
  id: number;
  text: string;
  level: LogLevel;
  at: number;
  kind?: ConsoleLine['kind'];
  tone?: ConsoleLine['tone'];
}

function copy(text: string, what: string) {
  platform()
    .copy(text)
    .then(() => toast({ title: `${what} copied`, tone: 'ok' }))
    .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }));
}

function download(name: string, text: string) {
  void platform().saveFile(name, new Blob([text], { type: 'text/plain' }));
}

function Highlight({ s }: { s: Suggestion }) {
  const n = s.typed.length;
  const head = s.value.slice(0, n);
  return (
    <span>
      {head.toLowerCase() === s.typed.toLowerCase() ? <mark>{head}</mark> : head}
      {s.value.slice(n)}
    </span>
  );
}

export function Console({
  s,
  store: cs,
  popout = false,
  header,
}: {
  s: ApiServer;
  store: StoreApi<ConsoleState>;
  /** inside the pop-out window: no "Pop out" item */
  popout?: boolean;
  /** optional `.cbk-h` header row (pop-out) */
  header?: ReactNode;
}) {
  const lines = useConsole(cs, (x) => x.lines);
  const socket = useConsole(cs, (x) => x.socket);
  const conn = useConsole(cs, (x) => x.conn);
  const [level, setLevel] = useState<LogLevel | 'all'>('all');
  const levelSlide = useSlider<HTMLDivElement>(level);
  const [filter, setFilter] = useState('');
  const [size, setSize] = useState<Size>(() => stored('h0:console-font', ['s', 'm', 'l'] as const, 'm'));
  const [times, setTimes] = useState(
    () => stored('h0:console-times', ['on', 'off'] as const, 'off') === 'on',
  );
  const [cmd, setCmd] = useState('');
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [bad, setBad] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  // keep the highlighted completion in view while the arrows move through a long list
  useEffect(() => {
    document.getElementById(`sug-${s.uuid_short}-${sel}`)?.scrollIntoView({ block: 'nearest' });
  }, [sel, s.uuid_short]);
  const [sugOpen, setSugOpen] = useState(false);
  const [share, setShare] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shared, setShared] = useState<PastedLog | null>(null);
  const [view, setView] = useState(VIEW);
  const [stuck, setStuck] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const term = useRef<HTMLDivElement>(null);
  const keep = useRef<number | null>(null);
  const minecraft = isMinecraftEgg(s.egg.name);

  const rows = useMemo<Row[]>(
    () =>
      lines.map((l) => {
        const text = parseAnsi(l.text)
          .map((x) => x.text)
          .join('');
        const level: LogLevel = l.kind ? 'system' : classify(text, l.sys);
        return { id: l.id, text, level, at: l.at, kind: l.kind, tone: l.tone };
      }),
    [lines],
  );
  const output = useMemo(() => rows.filter((r) => !r.kind), [rows]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: output.length };
    for (const l of output) c[l.level] = (c[l.level] ?? 0) + 1;
    return c;
  }, [output]);
  const q = filter.trim().toLowerCase();
  const matching = rows.filter((r) =>
    r.kind === 'marker'
      ? level === 'all' && !q
      : (level === 'all' || r.level === level) && (!q || r.text.toLowerCase().includes(q)),
  );
  const shown = matching.slice(-view);
  const hidden = matching.length - shown.length;

  // follow the end unless the user scrolled up; count what arrived meanwhile for the chip
  const lastId = rows.at(-1)?.id ?? 0;
  const seenId = useRef(lastId);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when new lines arrive
  useLayoutEffect(() => {
    const el = term.current;
    if (!el) return;
    if (keep.current !== null) {
      el.scrollTop = el.scrollHeight - keep.current;
      keep.current = null;
    } else if (stuck) {
      el.scrollTop = el.scrollHeight;
      seenId.current = lastId;
      setUnseen(0);
    } else setUnseen(rows.filter((r) => r.id > seenId.current && !r.kind).length);
  }, [lastId, shown.length, size, times]);

  const jump = () => {
    const el = term.current;
    if (!el) return;
    setView(VIEW);
    setStuck(true);
    el.scrollTop = el.scrollHeight;
  };

  const sugs = useMemo(
    () => (sugOpen && !bad && cmd ? suggest(cmd, hist, minecraft, 60, s.egg?.name) : []),
    [sugOpen, bad, cmd, hist, minecraft, s.egg?.name],
  );
  const canSend = can(s, 'control.console') && conn === 'live';
  const send = () => {
    const c = cmd.trim().replace(/^\//, '');
    if (!c || !socket) return;
    const why = minecraft ? checkCommand(c) : null;
    if (why) {
      setBad(why);
      return;
    }
    if (socket.send('send command', c)) {
      pushLine(cs, `> ${c}`, { kind: 'echo' });
      setHist((h) => [c, ...h.filter((x) => x !== c)].slice(0, 50));
      setCmd('');
      setHi(-1);
      setSugOpen(false);
      jump();
    } else toast({ title: 'The console isn’t connected', tone: 'error' });
  };
  const accept = (v: string) => {
    setCmd(v.includes(' ') ? v : `${v} `);
    setSel(0);
    setSugOpen(false);
  };
  const doShare = async () => {
    setSharing(true);
    try {
      // the dialog then shows the link: opening a window after the upload would be blocked as a popup
      setShared(await pasteLog(fitLog(output.map((l) => l.text).join('\n')).text));
    } catch (e) {
      toast({ title: 'Couldn’t share the log', description: (e as Error).message, tone: 'error' });
    } finally {
      setSharing(false);
    }
  };
  const logText = () =>
    output.map((l) => (times && !HAS_TIME.test(l.text) ? `[${hms(l.at)}] ${l.text}` : l.text)).join('\n');
  const stamp = new Date()
    .toISOString()
    .slice(0, 16)
    .replace(/[-:T]/g, '')
    .replace(/^(\d{8})/, '$1-');
  const setSizeTo = (v: Size) => {
    setSize(v);
    store('h0:console-font', v);
  };

  return (
    <div className="con cmdb h0-con">
      {header}
      <div className="con-t">
        <div ref={levelSlide} className="tabs" role="tablist" aria-label="Log level">
          {LEVEL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={level === t.id}
              className={`tab${level === t.id ? ' on' : ''}`}
              onClick={() => setLevel(t.id)}
            >
              {t.dot ? <span className={`dot ${t.dot}`} /> : null}
              {t.label} <small>{counts[t.id] ?? 0}</small>
            </button>
          ))}
        </div>
        <span className="grow" />
        <div className="spill">
          <Icon name="search" size={16} />
          <input
            placeholder="Filter output"
            aria-label="Filter output"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <button type="button" className="pbtn ol" disabled={!output.length} onClick={() => setShare(true)}>
          <Icon name="upload" size={14} />
          Share
        </button>
        <Menu
          trigger={<IconButton icon="dots" label="More" />}
          align="end"
          items={[
            { kind: 'label', label: 'Text size' },
            { kind: 'check', label: 'Small', checked: size === 's', onCheckedChange: () => setSizeTo('s') },
            { kind: 'check', label: 'Medium', checked: size === 'm', onCheckedChange: () => setSizeTo('m') },
            { kind: 'check', label: 'Large', checked: size === 'l', onCheckedChange: () => setSizeTo('l') },
            { kind: 'separator' },
            {
              kind: 'check',
              label: 'Timestamps',
              checked: times,
              onCheckedChange: (v) => {
                setTimes(v);
                store('h0:console-times', v ? 'on' : 'off');
              },
            },
            { kind: 'separator' },
            {
              label: 'Save log',
              icon: 'download',
              disabled: !output.length,
              onSelect: () => download(`${s.name.replace(/[^\w.-]+/g, '_')}-console-${stamp}.log`, logText()),
            },
            {
              label: 'Copy log',
              icon: 'copy',
              disabled: !output.length,
              onSelect: () => copy(logText(), 'Log'),
            },
            ...(popout
              ? []
              : [
                  {
                    label: 'Pop out',
                    icon: 'panel' as IconName,
                    onSelect: () => openConsolePopout(s.uuid_short),
                  },
                ]),
            { kind: 'separator' },
            { label: 'Clear', icon: 'trash', onSelect: () => cs.setState({ lines: [] }) },
          ]}
        />
      </div>
      <div
        className="term"
        ref={term}
        role="log"
        aria-label="Console output"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the log scrolls; keyboard users need to reach it
        tabIndex={0}
        style={{
          overflowY: 'auto',
          fontSize: SIZES[size],
          lineHeight: `${Math.round(SIZES[size] * 1.55)}px`,
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          if (atEnd !== stuck) setStuck(atEnd);
          if (atEnd) {
            seenId.current = lastId;
            setUnseen(0);
          }
          if (el.scrollTop < 40 && hidden > 0) {
            keep.current = el.scrollHeight - el.scrollTop;
            setView((v) => v + MORE);
          }
        }}
      >
        {hidden > 0 ? (
          <div className="m">{hidden.toLocaleString('en')} earlier lines · scroll up to load</div>
        ) : null}
        {shown.length ? (
          shown.map((l) =>
            l.kind === 'marker' ? (
              <div key={l.id} className={`mkr sep${l.tone ? ` ${l.tone}` : ''}`}>
                <Icon name={(l.tone && MARKER_ICON[l.tone]) || 'refresh'} size={14} />
                {l.text} · {hm(l.at)}
              </div>
            ) : (
              <div key={l.id} className={l.kind === 'echo' ? 'm' : LINE_CLASS[l.level]}>
                {times && !HAS_TIME.test(l.text) ? <span className="m">[{hms(l.at)}] </span> : null}
                {l.text || ' '}
              </div>
            ),
          )
        ) : (
          <div className="m">
            {conn === 'live'
              ? output.length
                ? 'No lines match.'
                : 'Nothing in the console yet.'
              : conn === 'denied'
                ? 'You don’t have access to this console.'
                : 'Connecting to the console…'}
          </div>
        )}
      </div>
      {!stuck && unseen > 0 ? (
        <button type="button" className="chip h0-jump" onClick={jump}>
          <Icon name="chev" size={13} />
          Jump to latest · {unseen > 999 ? '999+' : unseen} new
        </button>
      ) : null}
      <form
        className={`cmd h0-cmdrel${bad ? ' bad' : ''}`}
        aria-invalid={bad ? true : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {/* quick type opens inward: over the bottom of the log, sliding up from the line (owner 2026-11-17) */}
        {sugs.length ? (
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the design system's `.sug` listbox (CommandInput preview); focus stays in the combobox input
          <ul className="sug h0-sug" role="listbox" id={`sug-${s.uuid_short}`} aria-label="Completions">
            {sugs.map((x, i) => (
              // biome-ignore lint/a11y/useFocusableInteractive: combobox pattern, the input owns focus via aria-activedescendant
              <li
                key={x.value}
                id={`sug-${s.uuid_short}-${i}`}
                // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the `.sug` listbox option
                role="option"
                aria-selected={i === sel}
                onMouseDown={(e) => {
                  e.preventDefault();
                  accept(x.value);
                }}
              >
                <Highlight s={x} />
                <span className="d" title={x.syntax ? `${x.value} ${x.syntax}` : undefined}>
                  {x.hint}
                </span>
                {x.from && x.from !== 'Minecraft' ? <span className="h0-sug-from">{x.from}</span> : null}
                {i === sel ? <kbd>Tab</kbd> : null}
              </li>
            ))}
          </ul>
        ) : null}
        <span className="pr" style={bad ? { color: 'var(--bad)' } : undefined}>
          ›
        </span>
        <input
          placeholder={
            canSend
              ? 'Type a command…'
              : can(s, 'control.console')
                ? 'Console not connected'
                : 'No permission to send commands'
          }
          aria-label="Command"
          role="combobox"
          aria-expanded={sugs.length > 0}
          aria-controls={sugs.length ? `sug-${s.uuid_short}` : undefined}
          aria-activedescendant={sugs.length ? `sug-${s.uuid_short}-${sel}` : undefined}
          aria-autocomplete="list"
          aria-describedby={bad ? `bad-${s.uuid_short}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={cmd}
          disabled={!canSend}
          onChange={(e) => {
            setCmd(e.target.value);
            setBad(null);
            setSel(0);
            setSugOpen(true);
          }}
          onBlur={() => setSugOpen(false)}
          onKeyDown={(e) => {
            if (sugs.length) {
              if (e.key === 'Tab') {
                e.preventDefault();
                accept(sugs[sel]?.value ?? cmd);
                return;
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setSel((v) => (v + (e.key === 'ArrowDown' ? 1 : sugs.length - 1)) % sugs.length);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setSugOpen(false);
                return;
              }
            }
            if (e.key === 'ArrowUp' && hist.length) {
              e.preventDefault();
              const n = Math.min(hi + 1, hist.length - 1);
              setHi(n);
              setCmd(hist[n] ?? '');
              setSugOpen(false);
            } else if (e.key === 'ArrowDown' && hi >= 0) {
              e.preventDefault();
              const n = hi - 1;
              setHi(n);
              setCmd(n < 0 ? '' : (hist[n] ?? ''));
              setSugOpen(false);
            }
          }}
        />
        {bad ? (
          <span
            className="cap"
            id={`bad-${s.uuid_short}`}
            role="alert"
            style={{ fontFamily: 'var(--font-sans)' }}
          >
            {bad}
          </span>
        ) : (
          <span className="kbdg" aria-hidden="true">
            {sugs.length ? (
              <kbd>Enter</kbd>
            ) : (
              <>
                <kbd>↑</kbd>
                <kbd>↓</kbd>
              </>
            )}
          </span>
        )}
        <button
          className="send"
          type="submit"
          aria-label="Send"
          disabled={!canSend || !cmd.trim() || !!bad}
          style={bad ? { opacity: 0.4 } : undefined}
        >
          <Icon name="up" size={14} />
        </button>
      </form>
      <RichDialog
        open={share}
        onOpenChange={(o) => {
          setShare(o);
          if (!o) setShared(null);
        }}
        size="sm"
        icon={shared ? 'check' : 'upload'}
        iconTone={shared ? 'acc' : 'neutral'}
        title={shared ? 'Your log is online' : 'Share this log?'}
        description={
          shared
            ? 'Send this link to whoever is helping you. It stops working after a while.'
            : 'It goes to mclo.gs, a free log viewer for Minecraft. Anyone with the link can read it.'
        }
        footer={
          shared ? (
            <>
              <Button variant="outline" size="lg" icon="copy" onClick={() => copy(shared.url, 'Log link')}>
                Copy link
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon="out"
                onClick={() => platform().openExternal(shared.url)}
              >
                Open log
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="lg" onClick={() => setShare(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="lg" busy={sharing} onClick={() => void doShare()}>
                Upload log
              </Button>
            </>
          )
        }
      >
        {shared ? (
          <>
            <Input
              aria-label="Log link"
              mono
              readOnly
              value={shared.url}
              onFocus={(e) => e.target.select()}
            />
            {shared.errors ? (
              <span className="hint">
                mclo.gs spotted {shared.errors} error{shared.errors === 1 ? '' : 's'}; the log page explains
                them.
              </span>
            ) : null}
          </>
        ) : null}
      </RichDialog>
    </div>
  );
}
