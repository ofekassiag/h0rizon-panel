import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { Sparkline } from '@/components/ui/Sparkline';
import { ErrorState } from '@/components/ui/States';
import { describeStatus, StatusChip } from '@/components/ui/Status';
import { fileApi } from '@/features/files/api';
import { at, useGameRoot } from '@/features/instances/gameRoot';
import { PowerButtons } from '@/features/servers/PowerButtons';
import { type ConsoleLine, useConsole, useConsoleStore } from '@/features/servers/socket';
import { levelClass, parseAnsi } from '@/lib/ansi';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useMinecraftStatus } from '@/lib/api/h0rizon';
import { usePublicSettings, useResources, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { classify, countLevels, LEVELS, type LogLevel } from '@/lib/console/levels';
import { bytes, mib, percent } from '@/lib/format';
import type { PastedLog } from '@/lib/mclogs';
import { completeCommand, isMinecraftEgg } from '@/lib/minecraft/commands';
import { can } from '@/lib/permissions';
import { maskAddress, redactLine, useRedact } from '@/lib/redact';
import type { SocketState } from '@/lib/ws/ServerSocket';
import { toast, toastError } from '@/stores/toast';
import { ShareLogDialog } from './LogShare';
import { BootCard, InstanceCard, PlayersCard, ServerCard, UsageCard } from './Overview';

const HISTORY_MAX = 50;

function Line({ line }: { line: ConsoleLine }) {
  const redact = useRedact((x) => x.on);
  const text = redact ? redactLine(line.text) : line.text;
  const segs = useMemo(() => parseAnsi(text), [text]);
  const plain = segs.length === 1 && !segs[0]?.cls;
  const lvl = plain ? levelClass(text) : undefined;
  return (
    <div className={`ln${line.sys ? ' sys' : ''}${lvl ? ` ${lvl}` : ''}`}>
      {segs.map((s, i) =>
        s.cls ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and immutable per line
          <span key={i} className={s.cls}>
            {s.text}
          </span>
        ) : (
          s.text
        ),
      )}
    </div>
  );
}

const CONN_LABEL: Record<SocketState, string> = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  denied: 'Unavailable',
  closed: 'Paused',
};

function ConnBadge() {
  const conn = useConsole((s) => s.conn);
  const err = useConsole((s) => s.connError);
  const retry = useConsole((s) => s.nextRetryMs);
  const sock = useConsole((s) => s.socket);
  const tone =
    conn === 'live'
      ? 'running'
      : conn === 'denied'
        ? 'error'
        : conn === 'idle' || conn === 'closed'
          ? ''
          : 'starting';
  return (
    <span className="conn" title={err ?? undefined}>
      <i className={`dot ${tone}`} aria-hidden />
      {CONN_LABEL[conn]}
      {conn === 'reconnecting' && retry ? ` (in ${Math.ceil(retry / 1000)}s)` : ''}
      {conn === 'reconnecting' || conn === 'denied' || conn === 'closed' ? (
        <button
          type="button"
          className="pbtn ol"
          style={{ padding: '0 8px' }}
          onClick={() => sock?.reconnectNow()}
        >
          Retry
        </button>
      ) : null}
    </span>
  );
}

/** Plain text of a line (ANSI removed), cached per line object. */
const plainCache = new WeakMap<ConsoleLine, string>();
const plainOf = (l: ConsoleLine) => {
  let t = plainCache.get(l);
  if (t === undefined) {
    t = parseAnsi(l.text)
      .map((s) => s.text)
      .join('');
    plainCache.set(l, t);
  }
  return t;
};
const levelCache = new WeakMap<ConsoleLine, LogLevel>();
export const levelOf = (l: ConsoleLine): LogLevel => {
  let v = levelCache.get(l);
  if (v === undefined) {
    v = classify(plainOf(l), l.sys);
    levelCache.set(l, v);
  }
  return v;
};
export function filterLines(
  lines: readonly ConsoleLine[],
  q: string,
  level: LogLevel | 'all' = 'all',
): readonly ConsoleLine[] {
  const f = q.trim().toLowerCase();
  if (!f && level === 'all') return lines;
  return lines.filter(
    (l) => (level === 'all' || levelOf(l) === level) && (!f || plainOf(l).toLowerCase().includes(f)),
  );
}

const FONT_KEY = 'h0:console-font';
export const FONT_MIN = 10;
export const FONT_MAX = 20;
export const clampFont = (n: number) => Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(n)));
const readFont = () => {
  try {
    const n = Number(localStorage.getItem(FONT_KEY));
    return n ? clampFont(n) : null;
  } catch {
    return null;
  }
};

function Terminal() {
  const all = useConsole((s) => s.lines);
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<LogLevel | 'all'>('all');
  const counts = useMemo(() => countLevels(all.map(levelOf)), [all]);
  const [dlg, setDlg] = useState<'closed' | 'form' | 'result'>('closed');
  const [shared, setShared] = useState<PastedLog | null>(null);
  const [font, setFontState] = useState<number | null>(readFont);
  const setFont = (n: number) => {
    const v = clampFont(n);
    setFontState(v);
    try {
      localStorage.setItem(FONT_KEY, String(v));
    } catch {
      /* private mode */
    }
  };
  const size = font ?? 12.5;
  const lines = useMemo(() => filterLines(all, q, level), [all, q, level]);
  const filterLabel =
    level !== 'all'
      ? (LEVELS.find((x) => x.id === level)?.label ?? level)
      : q.trim()
        ? `lines matching "${q.trim()}"`
        : null;
  const ref = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on every new line batch
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  }, [lines, atBottom]);

  const jump = () => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
    setAtBottom(true);
  };

  return (
    <>
      <div className="hdr ctermhd">
        <div className="segj sm" role="radiogroup" aria-label="Show lines">
          <button
            type="button"
            role="radio"
            aria-checked={level === 'all'}
            className={level === 'all' ? 'on' : ''}
            onClick={() => setLevel('all')}
          >
            All
          </button>
          {LEVELS.filter((x) => x.id !== 'system' || counts.system).map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={level === x.id}
              className={level === x.id ? 'on' : ''}
              onClick={() => setLevel(level === x.id ? 'all' : x.id)}
            >
              {x.id === 'error' || x.id === 'warn' ? (
                <i className={`dot ${x.id === 'error' ? 'error' : 'starting'}`} aria-hidden />
              ) : null}
              {x.label}
              <small>{counts[x.id].toLocaleString()}</small>
            </button>
          ))}
        </div>
        <span className="grow" />
        {q.trim() || level !== 'all' ? (
          <small className="mute" aria-live="polite">
            {lines.length.toLocaleString()} of {all.length.toLocaleString()} lines
          </small>
        ) : null}
        <button
          type="button"
          className="ib"
          aria-label="Smaller console text"
          disabled={size <= FONT_MIN}
          onClick={() => setFont(size - 1)}
        >
          <span aria-hidden style={{ fontSize: 11 }}>
            A−
          </span>
        </button>
        <button
          type="button"
          className="ib"
          aria-label="Larger console text"
          disabled={size >= FONT_MAX}
          onClick={() => setFont(size + 1)}
        >
          <span aria-hidden style={{ fontSize: 14 }}>
            A+
          </span>
        </button>
        <label className="spill" style={{ width: 200 }}>
          <Icon name="search" size={14} />
          <input
            aria-label="Filter console output"
            placeholder="Filter output"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQ('')}
          />
        </label>
        {shared ? (
          <button
            type="button"
            className="pbtn ol"
            title="Show the last shared log"
            onClick={() => setDlg('result')}
          >
            <Icon name="globe" size={14} />{' '}
            <span className="lbl">{shared.url.replace(/^https:\/\//, '')}</span>
          </button>
        ) : null}
        <button
          type="button"
          className="pbtn ol"
          aria-label="Share log to mclo.gs"
          title="Upload the console output to mclo.gs and get a link"
          onClick={() => setDlg('form')}
        >
          <Icon name="upload" size={14} /> <span className="lbl">Share</span>
        </button>
      </div>
      <ShareLogDialog
        open={dlg !== 'closed'}
        onOpenChange={(o) => !o && setDlg('closed')}
        textFor={(scope) => consoleText(scope === 'filtered' ? lines : all)}
        filterLabel={filterLabel}
        result={dlg === 'result' ? shared : null}
        onResult={(r) => {
          setShared(r);
          setDlg(r ? 'result' : 'form');
        }}
      />
      <div
        ref={ref}
        className="term console-term"
        style={font ? { fontSize: font, lineHeight: 1.6 } : undefined}
        onScroll={onScroll}
        role="log"
        aria-live="off"
        aria-label="Server console output"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard-reachable
        tabIndex={0}
      >
        {lines.length === 0 ? (
          <div className="ln sys">
            {!all.length
              ? 'Waiting for output…'
              : level !== 'all' && !q.trim()
                ? `No ${filterLabel?.toLowerCase()} in the last ${all.length.toLocaleString()} lines.`
                : 'No lines match the filter.'}
          </div>
        ) : null}
        {lines.map((l) => (
          <Line key={l.id} line={l} />
        ))}
        {!atBottom ? (
          <button type="button" className="pbtn wh console-jump" onClick={jump}>
            <Icon name="chev" size={14} /> Jump to latest
          </button>
        ) : null}
      </div>
    </>
  );
}

type Snippet = { uuid: string; name: string; command: string; eggs: string[] };

/** Calagopus command snippets for this server's egg (docs /docs/panel/features/dashboard/command-snippets). */
function useSnippets(eggUuid: string | undefined) {
  return useQuery({
    queryKey: ['account', 'command-snippets', 'egg', eggUuid],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/eggs/{egg}/command-snippets', {
          // the 1.2.9 spec omits this route's path parameter
          params: { path: { egg: eggUuid ?? '' } } as never,
        }),
      ).then((d) => d.command_snippets as Snippet[]),
    enabled: !!eggUuid,
    staleTime: 60_000,
    retry: false,
  });
}

/** `!name` → snippet command (exact, case-insensitive), else null. */
export function expandSnippet(value: string, snippets: readonly Snippet[]): string | null {
  const m = /^!(\S+)$/.exec(value.trim());
  if (!m) return null;
  return snippets.find((x) => x.name.toLowerCase() === (m[1] ?? '').toLowerCase())?.command ?? null;
}

type Suggestion = { key: string; label: string; detail: string; value: string; snippet: boolean };

function Composer({
  serverId,
  eggUuid,
  eggName,
  allowed,
}: {
  serverId: string;
  eggUuid?: string;
  eggName?: string;
  allowed: boolean;
}) {
  const sock = useConsole((s) => s.socket);
  const conn = useConsole((s) => s.conn);
  const power = useConsole((s) => s.power);
  const [value, setValue] = useState('');
  const [prefix, setPrefix] = useState('');
  const [editPrefix, setEditPrefix] = useState(false);
  const [pick, setPick] = useState(0);
  /** Esc closes command suggestions until the next keystroke */
  const [hideHints, setHideHints] = useState(false);
  /** ↑/↓ is walking command history: no suggestions until the next keystroke */
  const [browsing, setBrowsing] = useState(false);
  const history = useRef<string[]>([]);
  const cursor = useRef(-1);
  const draft = useRef('');
  const snippets = useSnippets(eggUuid);
  const snippetHits: Suggestion[] =
    value.startsWith('!') && !value.includes(' ')
      ? (snippets.data ?? [])
          .filter((x) => x.name.toLowerCase().startsWith(value.slice(1).toLowerCase()))
          .slice(0, 8)
          .map((x) => ({
            key: x.uuid,
            label: `!${x.name}`,
            detail: x.command,
            value: x.command,
            snippet: true,
          }))
      : [];
  // vanilla command names (Tab completes; Enter still sends what was typed)
  const suggestions: Suggestion[] = snippetHits.length
    ? snippetHits
    : !hideHints && !browsing && !prefix && isMinecraftEgg(eggName) && !value.startsWith('!')
      ? completeCommand(value).map((c) => ({
          key: c.name,
          label: c.name,
          detail: c.hint,
          value: `${value.startsWith('/') ? '/' : ''}${c.name} `,
          snippet: false,
        }))
      : [];

  useEffect(() => {
    try {
      history.current = JSON.parse(sessionStorage.getItem(`h0.hist.${serverId}`) ?? '[]');
    } catch {
      history.current = [];
    }
  }, [serverId]);

  const send = useCallback(async () => {
    const body = value.replace(/[\r\n]+/g, ' ').trim();
    if (!body) return;
    const cmd = `${prefix}${body}`;
    if (cmd.length > 1024) return toastError('Commands are limited to 1024 characters.');
    const ok = sock?.send('send command', cmd) ?? false;
    if (!ok) {
      // WS down: fall back to the REST endpoint (same permission: control.console)
      try {
        await unwrap(
          api.POST('/api/client/servers/{server}/command', {
            params: { path: { server: serverId } },
            body: { command: cmd },
          }),
        );
        toast('Command sent (console reconnecting)');
      } catch (e) {
        return toastError(e instanceof ApiError ? e.message : 'Command failed');
      }
    }
    history.current = [body, ...history.current.filter((h) => h !== body)].slice(0, HISTORY_MAX);
    try {
      sessionStorage.setItem(`h0.hist.${serverId}`, JSON.stringify(history.current));
    } catch {
      /* ignore */
    }
    cursor.current = -1;
    setValue('');
  }, [value, prefix, sock, serverId]);

  const choose = (x: Suggestion) => {
    setValue(x.value);
    setPick(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setPick((p) => (p + (e.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length);
      return;
    }
    if (suggestions.length && e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const x = suggestions[pick];
      if (x) choose(x);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // `!name` + Enter pastes the snippet's command in place (Calagopus behaviour); a second Enter sends.
      const expanded = expandSnippet(value, snippets.data ?? []);
      if (expanded !== null) return setValue(expanded);
      const sel = suggestions[pick];
      if (sel?.snippet && value !== sel.label) return choose(sel);
      void send();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const h = history.current;
      if (!h.length) return;
      e.preventDefault();
      if (cursor.current === -1) draft.current = value;
      const next = e.key === 'ArrowUp' ? Math.min(cursor.current + 1, h.length - 1) : cursor.current - 1;
      cursor.current = Math.max(-1, next);
      setBrowsing(cursor.current !== -1);
      setPick(0);
      setValue(cursor.current === -1 ? draft.current : (h[cursor.current] ?? ''));
    } else if (e.key === 'Escape' && suggestions.length) {
      if (suggestions[0]?.snippet) setValue('');
      else setHideHints(true);
    }
  };

  const running = power === 'running' || power === 'starting';
  const disabled = !allowed || (!running && conn === 'live');
  const placeholder = !allowed
    ? "You don't have permission to send commands"
    : !running
      ? 'Start the server to send commands'
      : `Type a command…  (↑/↓ history${isMinecraftEgg(eggName) ? ', Tab completes' : ''}${snippets.data?.length ? ', ! snippets' : ''})`;

  return (
    <div style={{ position: 'relative' }}>
      {suggestions.length && !disabled ? (
        <div
          className="pop"
          role="listbox"
          id="h0-snippets"
          aria-label={suggestions[0]?.snippet ? 'Command snippets' : 'Command suggestions'}
          style={{ position: 'absolute', bottom: '100%', left: 0, right: 0, zIndex: 5, padding: 4 }}
        >
          {suggestions.map((x, i) => (
            <div
              key={x.key}
              id={`h0-opt-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === pick}
              className={i === pick ? 'lr on' : 'lr'}
              style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(x);
              }}
            >
              <b className="mono">{x.label}</b>
              <small
                // full text colour on the highlighted row: muted grey on its background is 4.47:1 (axe)
                className={i === pick ? 'mono grow' : 'mono mute grow'}
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {x.detail}
              </small>
            </div>
          ))}
        </div>
      ) : null}
      {editPrefix ? (
        <div className="hdr" style={{ margin: '0 0 6px' }}>
          <input
            className="inp mono grow"
            aria-label="Command prefix"
            placeholder="e.g. say  (include a trailing space)"
            maxLength={64}
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="pbtn ol" onClick={() => setPrefix('')} disabled={!prefix}>
            Clear
          </button>
          <button type="button" className="pbtn" onClick={() => setEditPrefix(false)}>
            Done
          </button>
        </div>
      ) : null}
      <div className="cmd">
        <button
          type="button"
          className="ib"
          aria-label={prefix ? `Command prefix: ${prefix}` : 'Set a command prefix'}
          aria-pressed={!!prefix}
          title="Command prefix (this view only)"
          onClick={() => setEditPrefix(!editPrefix)}
        >
          <span className="mono" aria-hidden>
            &gt;
          </span>
        </button>
        {prefix ? <span className="chip mono">{prefix}</span> : null}
        <input
          aria-label="Console command"
          role="combobox"
          aria-controls={suggestions.length && !disabled ? 'h0-snippets' : undefined}
          aria-activedescendant={suggestions.length && !disabled ? `h0-opt-${pick}` : undefined}
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0 && !disabled}
          value={value}
          maxLength={1024}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            setValue(e.target.value);
            setPick(0);
            setHideHints(false);
            setBrowsing(false);
            cursor.current = -1;
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          type="button"
          className="send"
          aria-label="Send command"
          disabled={disabled || !value.trim()}
          onClick={() => void send()}
        >
          <Icon name="up" size={16} />
        </button>
      </div>
    </div>
  );
}

/** Minecraft refuses to start until eula.txt says eula=true; Calagopus shows this prompt on Minecraft eggs. */
export const EULA_LINE = /You need to agree to the EULA|eula\.txt for more info/i;

function EulaPrompt({ server, state }: { server: ApiServer; state: string | null | undefined }) {
  const lines = useConsole((x) => x.lines);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // eula.txt sits next to the game: `/` or the active instance's folder
  const game = useGameRoot(server);
  const needed = !done && state === 'offline' && lines.slice(-200).some((l) => EULA_LINE.test(l.text));
  if (!needed || !can(server, 'files.create') || !game.root) return null;
  const eula = at(game.root, 'eula.txt');
  const accept = async () => {
    setBusy(true);
    try {
      await fileApi.write(
        server.uuid,
        eula,
        `# Accepted in H0rizon Panel on ${new Date().toISOString()}\neula=true\n`,
      );
      setDone(true);
      if (can(server, 'control.start'))
        await unwrap(
          api.POST('/api/client/servers/{server}/power', {
            params: { path: { server: server.uuid } },
            body: { action: 'start' },
          }),
        );
      toast('EULA accepted, starting the server');
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Could not accept the EULA');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card ck2 wn" role="alert" style={{ alignItems: 'center' }}>
      <Icon name="bulb" />
      <span className="grow">
        Minecraft needs you to accept the{' '}
        <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noopener noreferrer">
          Minecraft EULA
        </a>{' '}
        before the server can start.
      </span>
      <button type="button" className="pbtn wh" disabled={busy} onClick={() => void accept()}>
        Accept EULA{can(server, 'control.start') ? ' and start' : ''}
      </button>
    </div>
  );
}

/** Typical JVM/Minecraft messages when the image's Java is too old or too new for the server jar. */
export const JAVA_LINE =
  /UnsupportedClassVersionError|has been compiled by a more recent version of the Java Runtime|requires running the server with Java \d+|Unsupported Java detected|class file version \d+/i;

/** "...class file version 65.0" → Java 21 (major = version - 44); "Java 21" → 21. */
export function requiredJava(lines: string[]): number | null {
  for (const l of [...lines].reverse()) {
    const cf = /class file version (\d+)/i.exec(l);
    if (cf) return Number(cf[1]) - 44;
    const j = /(?:requires running the server with|needs at least) Java (\d+)/i.exec(l);
    if (j) return Number(j[1]);
  }
  return null;
}

function JavaPrompt({ server, state }: { server: ApiServer; state: string | null | undefined }) {
  const settings = usePublicSettings();
  const lines = useConsole((x) => x.lines);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const recent = lines.slice(-300).map((l) => l.text);
  const hit = !done && state === 'offline' && recent.some((t) => JAVA_LINE.test(t));
  const images = Object.entries(server.egg.docker_images ?? {}) as [string, string][];
  const need = requiredJava(recent);
  const suggested =
    (need &&
      images.find(([label, img]) =>
        new RegExp(`(java|jdk|jre)[_ -]?${need}\\b`, 'i').test(`${label} ${img}`),
      )?.[1]) ||
    images.find(([, img]) => img !== server.image)?.[1] ||
    '';
  const [pick, setPick] = useState('');
  const choice = pick || suggested;
  // an admin-set custom image may only be replaced when the panel allows it (same rule as Startup; 417 otherwise)
  const customImage = !images.some(([, img]) => img === server.image);
  const mayOverwrite = !customImage || !!settings.data?.server?.allow_overwriting_custom_docker_image;
  if (!hit || images.length < 2 || !can(server, 'startup.docker-image') || !mayOverwrite) return null;
  const apply = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/startup/docker-image', {
          params: { path: { server: server.uuid } },
          body: { image: choice },
        }),
      );
      setDone(true);
      void qc.invalidateQueries({ queryKey: ['server', server.uuid] });
      if (can(server, 'control.start'))
        await unwrap(
          api.POST('/api/client/servers/{server}/power', {
            params: { path: { server: server.uuid } },
            body: { action: 'start' },
          }),
        );
      toast('Docker image updated, starting the server');
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Could not change the image');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card ck2 wn" role="alert" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <Icon name="bulb" />
      <span className="grow">
        The server stopped because of an unsupported Java version{need ? ` (it needs Java ${need})` : ''}.
        Pick another image:
      </span>
      <Select
        aria-label="Docker image"
        value={choice}
        onChange={setPick}
        options={images.map(([label, img]) => ({
          value: img,
          label: `${label}${img === server.image ? ' (current)' : ''}`,
        }))}
      />
      <button
        type="button"
        className="pbtn wh"
        disabled={busy || !choice || choice === server.image}
        onClick={() => void apply()}
      >
        Update image{can(server, 'control.start') ? ' and start' : ''}
      </button>
    </div>
  );
}

type CmdEvent = {
  user?: { username: string } | null;
  is_schedule?: boolean;
  is_api: boolean;
  data?: { command?: string } | null;
  created: string;
};

/** Commands sent to this server, from the activity log (needs activity.read), like the stock "Command History". */
function CommandHistory({ server, onClose }: { server: ApiServer; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['server', server.uuid, 'activity', 'commands'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/activity', {
          params: {
            path: { server: server.uuid },
            query: { page: 1, per_page: 30, search: 'server:console.command' },
          },
        }),
      ).then((d) => (d.activities.data as CmdEvent[]).filter((a) => a.data?.command)),
    staleTime: 10_000,
  });
  const resend = async (cmd: string) => {
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/command', {
          params: { path: { server: server.uuid } },
          body: { command: cmd },
        }),
      );
      toast('Command sent');
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Command failed');
    }
  };
  return (
    <section className="card" aria-label="Command history" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <h3 className="grow" style={{ margin: 0 }}>
          Command history
        </h3>
        <button type="button" className="ib" aria-label="Close command history" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {q.isPending ? (
        <Skeleton h={80} r={10} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <p className="mute">No commands sent yet.</p>
      ) : (
        <div className="lst" style={{ maxHeight: 260, overflow: 'auto' }}>
          {q.data.map((a, i) => {
            const cmd = a.data?.command ?? '';
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: activity rows have no id
              <div key={`${a.created}-${i}`} className="lr">
                <div className="grow" style={{ minWidth: 0 }}>
                  <b
                    className="mono"
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      display: 'block',
                    }}
                  >
                    {cmd}
                  </b>
                  <small className="mute">
                    {a.user?.username ?? (a.is_schedule ? 'Schedule' : 'System')}
                    {a.is_api ? ' (API)' : ''} · {new Date(a.created).toLocaleString()}
                  </small>
                </div>
                <button
                  type="button"
                  className="ib"
                  aria-label={`Copy ${cmd}`}
                  onClick={() => navigator.clipboard?.writeText(cmd).then(() => toast('Command copied'))}
                >
                  <Icon name="copy" size={14} />
                </button>
                {can(server, 'control.console') ? (
                  <button type="button" className="pbtn ol" onClick={() => void resend(cmd)}>
                    Send again
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Server home: header, power, live stats, console, limits/runtime (Overview + Console merged). */
/** Plain-text log (ANSI colour codes removed) for saving. */
export function consoleText(lines: readonly ConsoleLine[]): string {
  return `${lines
    .map((l) =>
      parseAnsi(l.text)
        .map((s) => s.text)
        .join(''),
    )
    .join('\n')}\n`;
}

/** Saves what the console currently holds (the last lines Wings sent plus live output). */
function SaveLogButton({ name }: { name: string }) {
  const store = useConsoleStore();
  return (
    <button
      type="button"
      className="pbtn ol"
      title="Download the console output shown here as a text file"
      aria-label="Save log"
      onClick={() => {
        const lines = store.getState().lines;
        if (!lines.length) return void toast('Nothing to save yet');
        const url = URL.createObjectURL(new Blob([consoleText(lines)], { type: 'text/plain;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${name.replace(/[^\w.-]+/g, '_') || 'server'}-console-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    >
      <Icon name="download" size={14} /> <span className="lbl">Save log</span>
    </button>
  );
}

/** Opens the console in its own small window (stock PopoutConsole / openConsolePopout). */
export function openConsolePopout(id: string) {
  const w = window.open(
    `/popout/${encodeURIComponent(id)}`,
    `h0-console-${id}`,
    'popup,width=960,height=640',
  );
  w?.focus();
  return w;
}

/** Chrome-less console for the pop-out window: status, power, live log and the command box. */
export function PopoutConsole() {
  const { id = '' } = useParams();
  const server = useServer(id);
  const res = useResources(id);
  const wsPower = useConsole((s) => s.power);
  const s = server.data;
  useEffect(() => {
    if (s) document.title = `${s.name} · console`;
  }, [s]);
  if (server.isPending)
    return (
      <Loading>
        <Skeleton h={360} r={14} />
      </Loading>
    );
  if (server.error || !s) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  const state = wsPower ?? res.data?.state;
  return (
    <main className="popout">
      <div className="hdr" style={{ marginTop: 0 }}>
        <h1
          className="grow"
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: 'inherit',
            fontWeight: 'bold',
            margin: 0,
          }}
        >
          {s.name} <ConnBadge />
        </h1>
        <StatusChip info={describeStatus(s, state)} />
        <PowerButtons server={s} state={state} />
      </div>
      {s.is_suspended ? (
        <div className="card ck2 wn" role="status">
          <Icon name="lock" />
          <span>This server is suspended.</span>
        </div>
      ) : can(s, 'control.read-console') ? (
        <>
          <Terminal />
          <Composer
            serverId={id}
            eggUuid={s.egg.uuid}
            eggName={s.egg.name}
            allowed={can(s, 'control.console')}
          />
        </>
      ) : (
        <div className="card ck2 wn">
          <Icon name="lock" />
          <span>You don't have permission to view this server's console.</span>
        </div>
      )}
    </main>
  );
}

export function ConsolePage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  const res = useResources(id);
  const wsStats = useConsole((s) => s.stats);
  const samples = useConsole((c) => c.samples);
  const wsPower = useConsole((s) => s.power);
  const runningNow = (wsPower ?? res.data?.state) === 'running';
  const [showCmds, setShowCmds] = useState(false);
  const redactOn = useRedact((x) => x.on);
  const mc = useMinecraftStatus(id, runningNow && !!server.data && can(server.data, 'control.read-console'));

  if (server.isPending)
    return (
      <Loading>
        <Skeleton w={240} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={360} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;

  const s = server.data;
  const r = wsStats ?? res.data;
  const state = wsPower ?? r?.state;
  const info = describeStatus(s, state);
  const redact = redactOn;
  const memLimit = r?.memory_limit_bytes || s.limits.memory * 1024 * 1024;
  const diskLimit = s.limits.disk * 1024 * 1024;

  if (s.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Power, console and files are locked until it is unsuspended.</span>
      </div>
    );

  return (
    <>
      <div className="hdr">
        <div className="grow" style={{ minWidth: 0 }}>
          <h2>{s.name}</h2>
          <p className="mute">
            {s.description || `${s.egg.name} on ${s.node_name}`} · <ConnBadge />
          </p>
        </div>
        <StatusChip info={info} />
      </div>
      <div className="hdr ctools">
        <PowerButtons server={s} state={state} />
        <span className="grow" />
        {can(s, 'activity.read') ? (
          <button
            type="button"
            className="pbtn ol"
            aria-pressed={showCmds}
            aria-label="Commands"
            onClick={() => setShowCmds(!showCmds)}
          >
            <Icon name="list" size={14} /> <span className="lbl">Commands</span>
          </button>
        ) : null}
        {can(s, 'control.read-console') ? <SaveLogButton name={s.name} /> : null}
        {can(s, 'control.read-console') ? (
          <button
            type="button"
            className="pbtn ol"
            title="Open the console in its own window"
            aria-label="Pop out"
            onClick={() => openConsolePopout(id)}
          >
            <Icon name="panel" size={14} /> <span className="lbl">Pop out</span>
          </button>
        ) : null}
        <Link className="pbtn ol" to={`/servers/${id}/history`} aria-label="History">
          <Icon name="clock" size={14} /> <span className="lbl">History</span>
        </Link>
      </div>
      {showCmds ? <CommandHistory server={s} onClose={() => setShowCmds(false)} /> : null}
      <EulaPrompt server={s} state={state} />
      <JavaPrompt server={s} state={state} />
      <BootCard state={state} />
      <div className="ovgrid">
        <ServerCard server={s} state={state} uptimeMs={r?.uptime ?? null} mc={mc.data} />
        <InstanceCard server={s} />
        <PlayersCard server={s} state={state} mc={mc.data} mcAvailable={mc.data !== null} />
      </div>
      <div className="stats">
        <div className="card stat">
          <small>CPU</small>
          <b>{r ? `${r.cpu_absolute.toFixed(1)}%` : '—'}</b>
          <Sparkline values={samples.map((x) => x.cpu)} max={s.limits.cpu || 100} />
          <div className="bar">
            <i style={{ width: `${r ? percent(r.cpu_absolute, s.limits.cpu || 100) : 0}%` }} />
          </div>
        </div>
        <div className="card stat">
          <small>Memory</small>
          <b>{r ? `${bytes(r.memory_bytes)} / ${bytes(memLimit, 0)}` : '—'}</b>
          <Sparkline values={samples.map((x) => x.mem)} max={memLimit} />
          <div className="bar">
            <i style={{ width: `${r ? percent(r.memory_bytes, memLimit) : 0}%` }} />
          </div>
        </div>
        <div className="card stat">
          <small>Disk</small>
          <b>{r ? `${bytes(r.disk_bytes)}${diskLimit ? ` / ${bytes(diskLimit, 0)}` : ''}` : '—'}</b>
          <div className="bar">
            <i style={{ width: `${r && diskLimit ? percent(r.disk_bytes, diskLimit) : 0}%` }} />
          </div>
        </div>
        <div className="card stat">
          <small>Network ↓ / ↑</small>
          <b>{r ? `${bytes(r.network.rx_bytes, 0)} / ${bytes(r.network.tx_bytes, 0)}` : '—'}</b>
        </div>
      </div>
      {can(s, 'control.read-console') ? (
        <section className="card ovc ovconsole" aria-label="Console">
          <Terminal />
          <Composer
            serverId={id}
            eggUuid={s.egg.uuid}
            eggName={s.egg.name}
            allowed={can(s, 'control.console')}
          />
        </section>
      ) : (
        <div className="card ck2 wn">
          <Icon name="lock" />
          <span>You don't have permission to view this server's console.</span>
        </div>
      )}
      <UsageCard server={s} />
      <div className="cols">
        <div className="card ovc">
          <h3>Limits</h3>
          <div className="det" style={{ padding: 0 }}>
            <span>Memory</span>
            <span>{mib(s.limits.memory)}</span>
            <span>Disk</span>
            <span>{mib(s.limits.disk)}</span>
            <span>CPU</span>
            <span>{s.limits.cpu ? `${s.limits.cpu}%` : 'Unlimited'}</span>
            <span>Backups</span>
            <span>{s.feature_limits.backups}</span>
            <span>Databases</span>
            <span>{s.feature_limits.databases}</span>
          </div>
        </div>
        <div className="card ovc">
          <h3>Connection</h3>
          <div className="det" style={{ padding: 0 }}>
            {mc.data?.reachable && state === 'running' ? (
              <>
                <span>MOTD</span>
                <span>{mc.data.motd || '—'}</span>
                <span>Status check</span>
                <span title="Status check round trip from the panel (not your in-game ping)">
                  {mc.data.latency_ms != null ? `answered in ${mc.data.latency_ms} ms` : '—'}
                </span>
              </>
            ) : null}
            <span>SFTP</span>
            <span className="mono">
              {redact ? maskAddress(s.sftp_host) : s.sftp_host}:{s.sftp_port}
            </span>
            <span>Image</span>
            <span className="mono">{s.image}</span>
          </div>
        </div>
      </div>
    </>
  );
}
