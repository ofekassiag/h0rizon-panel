// Share, in the page header: save the current filters as a view (extension 1.4) or copy the page's link.
// Without the views routes only Copy link is offered.
import { Link2, Share2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '../ui-shad/button';
import { cn } from '../ui-shad/cn';
import { Input } from '../ui-shad/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui-shad/popover';
import { Switch } from '../ui-shad/switch';

export function ShareMenu({
  onSaveView,
  viewsAvailable,
  onCopyLink,
}: {
  onSaveView: (name: string, shared: boolean) => Promise<void>;
  viewsAvailable: boolean;
  onCopyLink: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSaveView(name.trim(), shared);
      setOpen(false);
      setName('');
      setShared(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 active:scale-[0.97] motion-reduce:active:scale-100"
        >
          <Share2 aria-hidden />
          <span className="max-[400px]:sr-only">Share</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        {viewsAvailable ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Save as a view">
              <Input
                aria-label="View name"
                placeholder="e.g. node2 Paper"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span id="h0-share-admins">Share with admins</span>
              <Switch aria-labelledby="h0-share-admins" checked={shared} onCheckedChange={setShared} />
            </div>
            <Button type="submit" size="sm" disabled={!name.trim() || busy}>
              Save view
            </Button>
          </form>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className={cn('w-full justify-start', viewsAvailable && 'mt-2')}
          onClick={() => {
            onCopyLink();
            setOpen(false);
          }}
        >
          <Link2 aria-hidden />
          Copy link
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium text-sm">{label}</span>
      {children}
    </div>
  );
}
