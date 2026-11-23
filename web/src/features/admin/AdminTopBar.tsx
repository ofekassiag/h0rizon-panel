// The admin area's top bar (D-039, outside the design system with the owner's OK; the user panel keeps TitleStrip):
// logo, sidebar fold (Ctrl/⌘ B), the breadcrumb of the page, a search field that opens the command palette
// (Ctrl/⌘ K, AdminPalette), then alerts, help and a way back to the panel. shadcn inside `.h0-shad`.
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CircleHelp, PanelLeft, Search } from 'lucide-react';
import { Fragment, type ReactNode, useEffect } from 'react';
import { BrandMark } from '@/api/branding';
import { useAdminChrome } from './chrome';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from './ui/breadcrumb';
import { Button } from './ui/button';
import { Kbd, KbdGroup } from './ui/kbd';
import { Separator } from './ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function AdminTopBar({
  crumbs,
  onSearch,
  onHelp,
  bell,
}: {
  crumbs: string[];
  onSearch: () => void;
  onHelp: () => void;
  bell?: ReactNode;
}) {
  const { rail, toggleRail } = useAdminChrome();
  // Ctrl/⌘ B folds the sidebar, as in shadcn's sidebar; not while typing
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b' || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, [contenteditable=true]')) return;
      e.preventDefault();
      toggleRail();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [toggleRail]);
  return (
    <TooltipProvider delayDuration={400}>
      <header className="dk-top h0-shad h0-atop">
        <Link to="/" className="h0-atop-logo" aria-label="Home">
          <BrandMark size={24} />
        </Link>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h0-atop-fold size-8 text-muted-foreground"
              aria-label={rail ? 'Expand the sidebar' : 'Collapse the sidebar'}
              aria-pressed={rail}
              onClick={toggleRail}
            >
              <PanelLeft />
            </Button>
          </TooltipTrigger>
          <TooltipContent className="h0-shad">
            {rail ? 'Expand' : 'Collapse'} sidebar{' '}
            <KbdGroup>
              <Kbd>{mac ? '⌘' : 'Ctrl'}</Kbd>
              <Kbd>B</Kbd>
            </KbdGroup>
          </TooltipContent>
        </Tooltip>
        <Separator orientation="vertical" className="h0-atop-sep mx-1 h-4!" />
        <Breadcrumb className="h0-atop-crumb min-w-0">
          <BreadcrumbList className="flex-nowrap text-[13px]">
            <BreadcrumbItem className="text-muted-foreground">Admin</BreadcrumbItem>
            {crumbs.map((c, i) => (
              <Fragment key={c}>
                <BreadcrumbSeparator />
                <BreadcrumbItem className="min-w-0">
                  {i === crumbs.length - 1 ? (
                    <BreadcrumbPage className="truncate font-medium">{c}</BreadcrumbPage>
                  ) : (
                    <span className="truncate">{c}</span>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
        <span className="grow" />
        <button type="button" className="h0-atop-search" onClick={onSearch}>
          <Search className="size-4 shrink-0" />
          <span className="truncate">Search servers, users, settings…</span>
          <KbdGroup className="ml-auto max-md:hidden">
            <Kbd>{mac ? '⌘' : 'Ctrl'}</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </button>
        <span className="grow" />
        <div className="flex shrink-0 items-center gap-1">
          <span className="h0-atop-bell">{bell}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h0-atop-help size-8 text-muted-foreground"
                aria-label="Help"
                onClick={onHelp}
              >
                <CircleHelp />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="h0-shad">Keyboard shortcuts</TooltipContent>
          </Tooltip>
          <Separator orientation="vertical" className="mx-1 h-4! max-md:hidden" />
          <Button asChild variant="outline" size="sm" className="h0-atop-back h-8 gap-1.5 text-[13px]">
            <Link to="/">
              <ArrowLeft />
              Back to panel
            </Link>
          </Button>
        </div>
      </header>
    </TooltipProvider>
  );
}
