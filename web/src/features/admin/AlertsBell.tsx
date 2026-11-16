// The admin top bar's bell (design system AdminSearch › Alerts): a `.pop.alr` popover on the menu surface — header
// with Mark all read, then rows with a severity `.aic` tile, the text, and an unread accent dot; each row opens its page.
import { Icon } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { Popover as P } from 'radix-ui';
import { useState } from 'react';
import { useAlerts } from './alerts';

export function AlertsBell() {
  const { items, unread, read, markAll } = useAlerts();
  const [open, setOpen] = useState(false);
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild>
        <button type="button" className="ib" aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'}>
          <Icon name="bell" size={16} />
          {unread ? (
            <span className="nb" aria-hidden="true">
              {unread}
            </span>
          ) : null}
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content
          className="pop alr"
          role="dialog"
          aria-label="Alerts"
          align="end"
          sideOffset={6}
          collisionPadding={8}
        >
          <div className="ah">
            <b className="grow" style={{ flex: 1 }}>
              Alerts
            </b>
            {unread ? (
              <button type="button" className="pbtn gh btn-sm" onClick={markAll}>
                Mark all read
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <div className="arow">
              <span className="rd" />
              <span className="aic acc">
                <Icon name="check" size={16} />
              </span>
              <div className="grow">
                <b>All clear</b>
                <small>Nodes answer and nothing is waiting.</small>
              </div>
            </div>
          ) : (
            items.slice(0, 8).map((a) => {
              const body = (
                <>
                  <span className={read.has(a.id) ? 'rd' : 'un'}>
                    {read.has(a.id) ? null : <span className="h0-sr">Unread: </span>}
                  </span>
                  <span className={`aic ${a.tone}`}>
                    <Icon name={a.icon} size={16} />
                  </span>
                  <div className="grow">
                    <b>{a.title}</b>
                    <small>{a.sub}</small>
                  </div>
                </>
              );
              return a.action.to ? (
                <Link
                  key={a.id}
                  className="arow"
                  to={a.action.to as never}
                  search={(a.action.search ?? {}) as never}
                  onClick={() => setOpen(false)}
                >
                  {body}
                </Link>
              ) : (
                <a key={a.id} className="arow" href={a.action.href}>
                  {body}
                </a>
              );
            })
          )}
          {items.length > 8 ? (
            <Link className="arow" to="/manage/alerts" onClick={() => setOpen(false)}>
              <span className="rd" />
              <div className="grow">
                <b>All {items.length} alerts</b>
              </div>
            </Link>
          ) : null}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
