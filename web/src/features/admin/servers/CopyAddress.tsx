// A server address you can click to copy (owner, 2026-11-25): the copy icon turns into a check for 1.4 s and a
// screen reader hears "Copied". Feedback is a 150 ms crossfade with a small scale (ease-out), opacity only under
// reduced motion. Used in the All servers table and in the Focus sheet.
import { toast } from '@h0/ds';
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../ui-shad/cn';

const swap =
  'absolute inset-0 size-3.5 transition-[opacity,scale] duration-150 ease-(--ease-out) motion-reduce:transition-opacity';

export function CopyAddress({ value, className }: { value: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (e: React.MouseEvent) => {
    // inside a table row the click would also open the server
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      toast({ title: 'Couldn’t copy', description: `The address is ${value}.`, tone: 'error' });
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1400);
  };
  return (
    <button
      type="button"
      onClick={(e) => void copy(e)}
      // a quick second click must not open the server (the row opens on double-click)
      onDoubleClick={(e) => e.stopPropagation()}
      title={copied ? 'Copied' : 'Copy address'}
      aria-label={`Copy address ${value}`}
      className={cn(
        'group/copy inline-flex max-w-full items-center gap-1.5 rounded font-mono text-[12px] outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] motion-reduce:active:scale-100',
        className,
      )}
    >
      <span className="truncate">{value}</span>
      <span aria-hidden className="relative inline-block size-3.5 shrink-0">
        <Copy
          className={cn(
            swap,
            'text-muted-foreground group-hover/copy:text-foreground',
            copied ? 'scale-50 opacity-0' : 'scale-100 opacity-100',
          )}
        />
        <Check
          className={cn(swap, 'text-success', copied ? 'scale-100 opacity-100' : 'scale-50 opacity-0')}
        />
      </span>
      <span role="status" className="sr-only">
        {copied ? 'Copied' : ''}
      </span>
    </button>
  );
}
