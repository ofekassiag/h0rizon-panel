// Alerts (AdminSearch's alerts list as a page): every "needs attention" item with its severity tile and action.
import { Button, EmptyState, Icon } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { type Alert, useAlerts } from './alerts';

export function AttentionRows({ items }: { items: Alert[] }) {
  return (
    <>
      {items.map((i) => (
        <div className="arow" key={i.id}>
          <span className={`aic ${i.tone}`}>
            <Icon name={i.icon} size={16} />
          </span>
          <div className="grow">
            <b>{i.title}</b>
            <small>{i.sub}</small>
          </div>
          {i.action.to ? (
            <Link
              className="pbtn ol btn-sm"
              to={i.action.to as never}
              search={(i.action.search ?? {}) as never}
            >
              {i.action.label}
            </Link>
          ) : (
            <a className="pbtn ol btn-sm" href={i.action.href}>
              {i.action.label}
            </a>
          )}
        </div>
      ))}
    </>
  );
}

export function AlertsPage() {
  const a = useAlerts();
  return (
    <div className="adm2">
      <div className="scr-h">
        <div className="grow">
          <h2>Alerts</h2>
          <p>Worked out from live data each time you open the admin area.</p>
        </div>
        {a.unread ? (
          <Button variant="ghost" onClick={a.markAll}>
            Mark all read
          </Button>
        ) : null}
      </div>
      {a.items.length ? (
        <div className="acard">
          <AttentionRows items={a.items} />
        </div>
      ) : (
        <EmptyState icon="check" title="Nothing needs you">
          Nodes answer, installs finished and the marketplace queue is empty.
        </EmptyState>
      )}
    </div>
  );
}
