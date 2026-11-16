// The pop-out console window (/popout/:id, opened from the console's ⋯ menu or the lock banner). The design system
// has no preview for it (docs/DESIGN_GAPS.md): it is the same Console card filling the window, with the
// CommandInput preview's `.cbk-h` header (status dot, "Console · name", software) and the power group.
import { describeStatus } from '@h0/core/status';
import { EmptyState, Skeleton } from '@h0/ds';
import { useParams } from '@tanstack/react-router';
import { useEffect } from 'react';
import { PowerGroup } from '../PowerGroup';
import { useServer } from '../queries';
import { useConsole, useServerSocket } from '../socket';
import { Console } from './Console';

export function PopoutConsole() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  const s = server.data;
  const store = useServerSocket(id, !!s && !s.is_suspended);
  const power = useConsole(store, (x) => x.power);
  useEffect(() => {
    if (s) document.title = `${s.name} · Console`;
  }, [s]);
  if (server.isError)
    return (
      <main id="main" className="h0-pop">
        <EmptyState icon="x" title="Couldn’t open this console">
          <span>{server.error.message}</span>
        </EmptyState>
      </main>
    );
  if (!s)
    return (
      <main id="main" className="h0-pop" aria-busy="true">
        <Skeleton w="100%" h={480} />
      </main>
    );
  const st = describeStatus(s, power);
  return (
    <main id="main" className="h0-pop">
      <h1 className="sr">{s.name} console</h1>
      <Console
        s={s}
        store={store}
        popout
        header={
          <div className="cbk-h">
            <span className="t">
              <span className={`dot ${st.tone}`} aria-hidden="true" />
              <bdi>Console · {s.name}</bdi>
            </span>
            <span className="cap">{st.label}</span>
            <PowerGroup s={s} power={power} />
          </div>
        }
      />
    </main>
  );
}
