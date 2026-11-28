// Variant 9 servers fly-out (owner 2026-11-28, tools/prototypes/consumer-shell-alt.html v9Fly): opened from the
// rail's All servers button, its "+" and the self-serve quota. A summary line and one bar per server, a filter,
// your servers and the ones shared with you (state, software, memory). No self-serve card (owner 2026-11-28).
import type { ApiServer } from '@h0/core/api/types';
import { hue } from '@h0/core/hue';
import { Icon } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { Popover as Po } from 'radix-ui';
import { type ReactNode, useState } from 'react';
import { LOOK_LABEL, type Look, look, memShare, type Res } from './fleet';
import { ini } from './initials';

const num = new Intl.NumberFormat();

export function ServersFly({
  open,
  onOpenChange,
  anchor,
  servers,
  fleet,
  current,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  anchor: ReactNode;
  servers: ApiServer[];
  fleet: Map<string, Res>;
  current?: string;
}) {
  const [q, setQ] = useState('');
  const looks = servers.map((s) => look(s, fleet.get(s.uuid)));
  const count = (k: Look | Look[]) =>
    looks.filter((l) => (Array.isArray(k) ? k.includes(l) : l === k)).length;
  const mine = servers.filter((s) => s.is_owner);
  const shared = servers.length - mine.length;
  const running = count(['running', 'attn']);
  const installing = count('installing');
  const needs = count(['attn', 'error']);
  const needle = q.trim().toLowerCase();
  const match = (s: ApiServer) =>
    !needle ||
    [s.name, s.egg?.name, s.allocation?.ip_alias, s.allocation?.ip, String(s.allocation?.port ?? '')]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(needle));
  const close = () => onOpenChange(false);
  const row = (s: ApiServer) => {
    const l = look(s, fleet.get(s.uuid));
    const mem = memShare(s, fleet.get(s.uuid));
    const on = current === s.uuid_short || current === s.uuid;
    return (
      <Link
        key={s.uuid}
        className={`frow${on ? ' on' : ''}`}
        to="/servers/$id"
        params={{ id: s.uuid_short }}
        aria-current={on ? 'page' : undefined}
        onClick={close}
      >
        <span className="tile" aria-hidden="true" style={{ background: `hsl(${hue(s.name)} 50% 50% / .22)` }}>
          {ini(s.name)}
        </span>
        <span className="nm">
          <b>
            <bdi>{s.name}</bdi>
          </b>
          <small>
            <span className={`dot ${l}`} />
            {LOOK_LABEL[l]}
            {s.egg?.name ? ` · ${s.egg.name}` : ''}
          </small>
        </span>
        {l === 'running' || l === 'attn' ? (
          <span className="rt" title={`Memory ${Math.round(mem * 100)} %`}>
            <span className="mm" aria-hidden="true">
              <i
                className={l === 'attn' ? 'w' : undefined}
                style={{ transform: `scaleX(${Math.min(1, mem)})` }}
              />
            </span>
            <span className="h0-sr">Memory {Math.round(mem * 100)} %</span>
          </span>
        ) : null}
      </Link>
    );
  };
  const yours = mine.filter(match);
  const theirs = servers.filter((s) => !s.is_owner && match(s));
  return (
    <Po.Root
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setQ('');
      }}
    >
      <Po.Anchor asChild>{anchor}</Po.Anchor>
      <Po.Portal>
        <Po.Content
          className="h0-fly"
          side="right"
          align="start"
          sideOffset={14}
          collisionPadding={{ top: 52, bottom: 40, left: 8, right: 8 }}
          aria-label="Servers"
          // the rail buttons that open it toggle it themselves; a press on them is not "outside"
          onPointerDownOutside={(e) => {
            if ((e.target as Element | null)?.closest?.('[data-fly]')) e.preventDefault();
          }}
        >
          <div className="fh">
            <h3>Servers</h3>
            <p>
              <b>
                {num.format(mine.length)} {mine.length === 1 ? 'server' : 'servers'}
              </b>
              {shared ? (
                <>
                  , <b>{num.format(shared)} shared</b>
                </>
              ) : null}
              . <b>{num.format(running)}</b> running
              {installing ? (
                <>
                  , <b>{num.format(installing)}</b> installing
                </>
              ) : null}
              {needs ? (
                <>
                  {' '}
                  and <b className="w">{num.format(needs)} need you</b>
                </>
              ) : null}
              .
            </p>
            {servers.length ? (
              <span className="segbar" aria-hidden="true">
                {looks.slice(0, 40).map((l, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: one bar per server, in list order
                  <i key={i} className={l} />
                ))}
              </span>
            ) : null}
          </div>
          <label className="sbox">
            <Icon name="search" size={14} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, address or software"
              aria-label="Filter servers"
            />
          </label>
          <div className="fl">
            {yours.length ? (
              <>
                <div className="fsec">
                  <span>Yours</span>
                  <span>Memory</span>
                </div>
                {yours.map(row)}
              </>
            ) : null}
            {theirs.length ? (
              <>
                <div className="fsec">
                  <span>Shared with you</span>
                </div>
                {theirs.map(row)}
              </>
            ) : null}
            {!yours.length && !theirs.length ? (
              <p className="none">{servers.length ? 'No server matches.' : 'No servers yet.'}</p>
            ) : null}
          </div>
        </Po.Content>
      </Po.Portal>
    </Po.Root>
  );
}
