// Saved views (spec goal 7): save the current filters as a view, rename, share or delete your own, and copy one another
// admin shared into yours.
import { Copy, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui-shad/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui-shad/dialog';
import { Input } from '../ui-shad/input';
import { Switch } from '../ui-shad/switch';
import type { SavedView } from './data';
import type { ViewQuery } from './fleetView';

type Api = {
  rename: (id: string, name: string) => Promise<unknown>;
  share: (id: string, on: boolean) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  create: (name: string, query: ViewQuery, shared: boolean) => Promise<unknown>;
};

export function ViewsDialog({
  open,
  onOpenChange,
  views,
  onSaveCurrent,
  ...api
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  views: SavedView[];
  /** saves the page's current filters under this name (rejects when it fails; the page shows the toast) */
  onSaveCurrent: (name: string, shared: boolean) => Promise<void>;
} & Api) {
  const mine = views.filter((v) => v.mine);
  const theirs = views.filter((v) => !v.mine);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent overlayClassName="h0d-scrim" className="h0-shad h0d-surface gap-4 p-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="h0d-title">Saved views</DialogTitle>
          <DialogDescription>
            Save the current filters, rename, share or delete yours; copy one another admin shared.
          </DialogDescription>
        </DialogHeader>
        <SaveCurrent onSave={onSaveCurrent} />
        {mine.length ? (
          <ul className="flex flex-col gap-2">
            {mine.map((v) => (
              <MineRow key={v.id} v={v} api={api} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">You have no saved views yet.</p>
        )}
        {theirs.length ? (
          <>
            <h3 className="mt-2 font-medium text-muted-foreground text-xs uppercase tracking-[.06em]">
              Shared by admins
            </h3>
            <ul className="flex flex-col gap-1">
              {theirs.map((v) => (
                <li key={v.id} aria-label={v.name} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {v.name} <span className="text-muted-foreground">· {v.owner_username}</span>
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => void api.create(v.name, v.query, false)}>
                    <Copy aria-hidden />
                    Copy to my views
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MineRow({ v, api }: { v: SavedView; api: Api }) {
  const [name, setName] = useState(v.name);
  const commit = () => {
    const n = name.trim();
    if (!n || n === v.name) {
      setName(v.name);
      return;
    }
    void api.rename(v.id, n);
  };
  return (
    <li aria-label={v.name} className="flex items-center gap-2">
      <Input
        aria-label={`Name of ${v.name}`}
        maxLength={60}
        value={name}
        className="h-8 flex-1"
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      <Switch
        aria-label={`Share ${v.name} with admins`}
        title="Share with admins"
        checked={v.shared}
        onCheckedChange={(on) => void api.share(v.id, on)}
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${v.name}`}
        onClick={() => void api.remove(v.id)}
      >
        <Trash2 aria-hidden className="text-[var(--bad)]" />
      </Button>
    </li>
  );
}

function SaveCurrent({ onSave }: { onSave: (name: string, shared: boolean) => Promise<void> }) {
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = name.trim();
  return (
    <form
      className="flex flex-col gap-2 rounded-md border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!n || busy) return;
        setBusy(true);
        onSave(n, shared)
          .then(() => {
            setName('');
            setShared(false);
          })
          .catch(() => {})
          .finally(() => setBusy(false));
      }}
    >
      <span className="font-semibold text-sm">Save the current filters</span>
      <div className="flex items-center gap-2">
        <Input
          aria-label="View name"
          placeholder="e.g. node2 Paper"
          maxLength={60}
          value={name}
          className="h-8 min-w-0 flex-1"
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" size="sm" className="h-8" disabled={!n || busy}>
          Save view
        </Button>
      </div>
      <div className="flex items-center justify-between gap-3 text-muted-foreground text-sm">
        <span id="h0-save-share">Share with admins</span>
        <Switch aria-labelledby="h0-save-share" checked={shared} onCheckedChange={setShared} />
      </div>
    </form>
  );
}
