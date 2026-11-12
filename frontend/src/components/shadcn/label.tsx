import { Label as P } from 'radix-ui';
import type * as React from 'react';

/** shadcn/ui Label (Radix). Inside a `.f` field it takes the DS muted label style from panel.css. */
export function Label(props: React.ComponentProps<typeof P.Root>) {
  return <P.Root data-slot="label" {...props} />;
}
