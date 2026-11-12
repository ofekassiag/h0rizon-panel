import type * as React from 'react';

/**
 * shadcn/ui Input. Put it inside a `.f` block with a `Label` above it: panel.css gives the DS recessed
 * field (rule 12). `className="pfld"` is the 40px sign-in variant.
 */
export function Input(props: React.ComponentProps<'input'>) {
  return <input data-slot="input" {...props} />;
}
