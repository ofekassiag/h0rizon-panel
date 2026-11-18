// HealthScoreDialog (design system): `.rdlg-lg.hsd` with the gauge at 220px, the trend since last week, a 7-day
// sparkline and when it was calculated on the left; "To raise the score" (Item rows by points: tone icon, what is
// wrong, the evidence, the `.imp` chip and one outline fix button) and "Doing well" (`.ok2l`) on the right; a footer
// with how the score works, Close and the biggest fix as the white primary. With the extension v1.0 the numbers come
// from its `health` route (crashes, updates, Java, history); without it the browser's own score is shown and the
// dialog says what it can't count.

import type { ApiServer } from '@h0/core/api/types';
import { bandOf, sparkPoints } from '@h0/core/extras';
import { can } from '@h0/core/permissions';
import { Button, HealthGauge, Icon, type IconName, RichDialog, Spark, Tooltip } from '@h0/ds';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import type { ExtHealth } from '@/api/extras';
import { useAccount } from '@/api/queries';
import { findInConsole } from '@/shell/accountMenu';
import type { HealthRow, HealthView } from './health';
import { jumpToUsage, type UsageJump } from './jump';

const ICON: Record<string, IconName> = {
  errors: 'x',
  crash: 'refresh',
  memory: 'gauge',
  cpu: 'gauge',
  tps: 'clock',
  updates: 'up',
  backup: 'archive',
  java: 'box',
  disk: 'folder',
};

const NOT_COUNTED: Record<string, string> = {
  tps: 'TPS (Minecraft reports it to nobody but the console)',
  crash: 'crashes',
  updates: 'waiting updates',
  java: 'the Java version',
  memory: 'memory',
  cpu: 'CPU',
  backup: 'backups',
  disk: 'disk',
};

interface Fix {
  label: string;
  /** why it can't be done (permission or plan): the button is disabled with this as its tooltip */
  blocked?: string;
  run?: () => void;
}

export function HealthDialog({
  s,
  open,
  onOpenChange,
  view,
  ext,
  software,
}: {
  s: ApiServer;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  view: HealthView;
  ext: ExtHealth | null;
  software: string;
}) {
  const router = useRouter();
  const admin = useAccount().data?.admin ?? false;
  const [how, setHow] = useState(false);
  const id = s.uuid_short;
  const go = (to: string, search?: Record<string, string>) => () => {
    onOpenChange(false);
    void router.navigate({ to: to as never, params: { id } as never, search: (search ?? {}) as never });
  };
  // "See when": the Overview's usage chart at the dip; the crash and errors: the console filtered to that line
  const seeWhen = (j: UsageJump) => () => {
    onOpenChange(false);
    setTimeout(() => jumpToUsage(j), 50);
  };
  const consoleAt = (q: string) => () => {
    onOpenChange(false);
    setTimeout(() => findInConsole(q), 50);
  };
  const lowest = ext?.history.length ? ext.history.reduce((a, b) => (b.score < a.score ? b : a)) : null;
  const readsConsole = can(s, 'control.read-console');
  const fixFor = (f: HealthRow): Fix => {
    switch (f.key) {
      case 'errors':
        return readsConsole
          ? { label: 'Open in console', run: consoleAt('error') }
          : { label: 'Open in console', blocked: 'You can’t read this server’s console.' };
      case 'memory':
        return admin
          ? { label: 'Add memory', run: go('/manage/servers/$id') }
          : { label: 'Add memory', blocked: 'Your admin sets the memory limit.' };
      case 'cpu':
        return { label: 'See usage', run: seeWhen({ key: 'cpu' }) };
      case 'crash':
        return readsConsole
          ? { label: 'View crash', run: consoleAt('crash') }
          : can(s, 'activity.read')
            ? { label: 'View crash', run: go('/servers/$id/activity', { q: 'crash' }) }
            : { label: 'View crash', blocked: 'You can’t read this server’s console or activity.' };
      case 'updates':
        return { label: 'Update all', run: go('/servers/$id/content') };
      case 'backup':
        return can(s, 'backups.create')
          ? { label: 'Back up now', run: go('/servers/$id/files', { tab: 'backups' }) }
          : { label: 'Back up now', blocked: 'You may not create backups on this server.' };
      case 'java':
        return can(s, 'startup.docker-image')
          ? { label: 'Change Java', run: go('/servers/$id/settings') }
          : { label: 'Change Java', blocked: 'You may not change the Java image.' };
      case 'disk':
        return { label: 'Open files', run: go('/servers/$id/files') };
      default:
        return {
          label: 'See when',
          run: seeWhen(lowest ? { at: Date.parse(lowest.at) } : { key: 'mem' }),
        };
    }
  };
  const band = bandOf(view.score);
  const gain = view.factors.reduce((a, f) => a + f.points, 0);
  const primary = view.factors.map((f) => ({ f, fix: fixFor(f) })).find((x) => !x.fix.blocked && x.fix.run);
  const spark = ext && ext.history.length > 1 ? sparkPoints(ext.history) : null;
  const trend = ext?.trend_7d ?? null;
  const calculated = ext ? minutesAgo(ext.health.calculated_at) : null;
  const notCounted = view.notCounted.map((k) => NOT_COUNTED[k] ?? k);
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      className="hsd"
      bodyClass="hsd-g"
      size="lg"
      icon="gauge"
      iconTone="acc"
      title="Server health"
      description={`How ${s.name} has been doing over the last 24 hours, and what would raise the score.`}
      meta={
        <>
          <span>
            <span className={`dot ${band.dot}`} />
            {band.label}
          </span>
          {software ? (
            <span>
              <Icon name="box" size={13} />
              {software}
            </span>
          ) : null}
          <span>
            <Icon name="clock" size={13} />
            Last 24 hours
          </span>
        </>
      }
      footerStart={
        <button
          type="button"
          className="lnk hint h0-side-link"
          onClick={() => setHow((x) => !x)}
          aria-expanded={how}
        >
          How the score works
        </button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {primary ? (
            <Button variant="primary" onClick={primary.fix.run}>
              {primaryLabel(primary.f)}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="hsd-l">
        <HealthGauge score={view.score} size={220} big />
        {trend !== null ? (
          <span className="trend">
            <Icon name={trend >= 0 ? 'up' : 'chev'} size={13} />
            {trend === 0 ? 'Same as last week' : `${trend > 0 ? '+' : ''}${trend} since last week`}
          </span>
        ) : null}
        {spark ? (
          <div className="hsd-sp">
            <Spark values={spark} max={100} />
          </div>
        ) : null}
        <span className="hint">
          {ext
            ? `Updated ${calculated} · every ${Math.round(ext.refresh_secs / 60)} min`
            : 'Worked out in your browser from the console, the last 24 hours and your backups'}
        </span>
      </div>
      <div className="hsd-r">
        {view.score >= 90 && !view.factors.length ? (
          <p>Nothing to fix right now.</p>
        ) : (
          <>
            <h4>To raise the score · up to +{gain}</h4>
            <div className="igrp">
              {view.factors.map((f) => {
                const fix = fixFor(f);
                const btn = (
                  <Button variant="outline" size="sm" disabled={!!fix.blocked} onClick={fix.run}>
                    {fix.label}
                  </Button>
                );
                return (
                  <div key={f.key} className="irow sm">
                    <span className={`irow-m ${f.tone}`}>
                      <Icon name={ICON[f.key] ?? 'gauge'} size={16} />
                    </span>
                    <span className="irow-c">
                      <b>{f.title}</b>
                      {f.evidence ? <small>{f.evidence}</small> : null}
                    </span>
                    <span className="irow-a">
                      <span className="imp">+{f.points}</span>
                      {fix.blocked ? (
                        <Tooltip text={fix.blocked}>
                          <span>{btn}</span>
                        </Tooltip>
                      ) : (
                        btn
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {view.good.length ? (
          <>
            <h4>Doing well</h4>
            <div className="ok2l">
              {view.good.map((g) => (
                <span key={g.key}>
                  <Icon name="check" size={14} />
                  {g.label}
                  <small>{g.value}</small>
                </span>
              ))}
            </div>
          </>
        ) : null}
        {notCounted.length ? (
          <p className="hint">
            Not counted: {notCounted.join(', ')}.
            {ext ? '' : ' Crashes, updates, Java and the trend need the H0rizon extension v1.0.'}
          </p>
        ) : null}
        {how ? (
          <p className="hint">
            The score starts at 100 and each problem takes points off: plugin errors −4 each (up to −20),
            crashes −5 each in 7 days (up to −15), memory or CPU above 80 % −5 (above 90 % / 95 % −10), each
            waiting update −1 (up to −5), no backup in 48 hours −8, Java older than the software wants −5,
            disk above 90 % −5. 90–100 is Excellent, 70–89 Good, 40–69 Fair, below 40 Poor.
          </p>
        ) : null}
      </div>
    </RichDialog>
  );
}

function primaryLabel(f: HealthRow) {
  const word: Record<string, string> = {
    errors: 'Fix errors first',
    memory: 'Fix memory first',
    crash: 'See the crash',
    updates: 'Update all',
    backup: 'Back up now',
    java: 'Fix Java first',
    disk: 'Free up disk',
    cpu: 'See usage',
  };
  return word[f.key] ?? 'Fix this first';
}

function minutesAgo(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? 'just now' : `${m} min ago`;
}
