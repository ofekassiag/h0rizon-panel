// The card every Home section sits in: the "Coded" prototype's shadcn-style card (home.css `.hx-card`), with a title,
// a muted description under it, an action on the right, then the body.
import type { ReactNode } from 'react';

/** The prototype's card: a title, a description under it, an action on the right, then the body. */
export function Card({
  title,
  desc,
  action,
  label,
  className = '',
  children,
}: {
  title: ReactNode;
  desc?: ReactNode;
  action?: ReactNode;
  label?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={`hx-card ${className}`} aria-label={label}>
      <div className="hx-ch">
        <h3 className="hx-t">{title}</h3>
        {desc ? <div className="hx-d">{desc}</div> : null}
        {action ? <div className="hx-a">{action}</div> : null}
      </div>
      <div className="hx-cb">{children}</div>
    </section>
  );
}
