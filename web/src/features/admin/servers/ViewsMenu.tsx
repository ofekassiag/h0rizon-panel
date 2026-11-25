// Saved views as one button in the toolbar (owner, 2026-11-25: the "Views: … · Save the current filters" line under
// the sentence is gone). Your views, then the ones other admins share, then Save or manage (ViewsDialog).
import { Bookmark } from 'lucide-react';
import { Button } from '../ui-shad/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import type { SavedView } from './data';

export function ViewsMenu({
  views,
  onApply,
  onManage,
}: {
  views: SavedView[];
  onApply: (v: SavedView) => void;
  /** opens Saved views (save the current filters, rename, share, delete) */
  onManage: () => void;
}) {
  const mine = views.filter((v) => v.mine);
  const theirs = views.filter((v) => !v.mine);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8">
          <Bookmark aria-hidden />
          Views
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[min(70vh,440px)] w-60 overflow-y-auto">
        {mine.length ? (
          <>
            <DropdownMenuLabel>Your views</DropdownMenuLabel>
            {mine.map((v) => (
              <DropdownMenuItem key={v.id} onSelect={() => onApply(v)}>
                <span className="truncate">{v.name}</span>
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {theirs.length ? (
          <>
            {mine.length ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>Shared by admins</DropdownMenuLabel>
            {theirs.map((v) => (
              <DropdownMenuItem key={v.id} onSelect={() => onApply(v)}>
                <span className="truncate">{v.name}</span>
                <span className="ml-auto shrink-0 text-muted-foreground text-xs">{v.owner_username}</span>
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {views.length ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem onSelect={onManage}>
          {views.length ? 'Save or manage views…' : 'Save the current filters…'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
