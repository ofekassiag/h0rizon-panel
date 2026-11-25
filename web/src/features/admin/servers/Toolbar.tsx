// The row above the table: search, + Filter (Status, Node, Egg) with one chip per active facet, Group and Sort.
// Every control edits the one ViewQuery, so a saved view or a copied link brings all of it back.
import { ListFilter, Search, X } from 'lucide-react';
import { forwardRef, type ReactNode } from 'react';
import type { Row } from '../serverFleet';
import { Button } from '../ui-shad/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { Input } from '../ui-shad/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui-shad/select';
import type { GroupBy, SortBy, ViewQuery } from './fleetView';

export const STATES: [string, string][] = [
  ['running', 'Running'],
  ['offline', 'Offline'],
  ['starting', 'Starting'],
  ['installing', 'Installing'],
  ['install_failed', 'Install failed'],
  ['restore_failed', 'Restore failed'],
  ['suspended', 'Suspended'],
  ['transferring', 'Transferring'],
];
export const stateLabel = (k: string) => STATES.find(([x]) => x === k)?.[1] ?? k;

const GROUPS: [GroupBy, string][] = [
  ['none', 'None'],
  ['status', 'Status'],
  ['node', 'Node'],
  ['location', 'Location'],
  ['egg', 'Egg'],
  ['owner', 'Owner'],
];
const SORTS: [SortBy, string][] = [
  ['name', 'Name'],
  ['status', 'Status'],
  ['memory', 'Memory'],
];

type Facet = 'states' | 'nodes' | 'eggs';

export const Toolbar = forwardRef<
  HTMLInputElement,
  {
    rows: Row[];
    query: ViewQuery;
    onQuery: (q: ViewQuery) => void /** after Filter (the Views menu) */;
    extra?: ReactNode;
  }
>(function Toolbar({ rows, query, onQuery, extra }, searchRef) {
  const nodeNames = [...new Set(rows.map((r) => r.s.node.name))].sort();
  const eggNames = [...new Set(rows.map((r) => r.s.egg.name))].sort();
  const flip = (k: Facet, v: string, on: boolean) =>
    onQuery({ ...query, [k]: on ? [...query[k], v] : query[k].filter((x) => x !== v) });
  const chips: [Facet, string, string[]][] = [
    ['states', 'Status', query.states.map(stateLabel)],
    ['nodes', 'Node', query.nodes],
    ['eggs', 'Egg', query.eggs],
  ];
  const facet = (k: Facet, label: string, values: [string, string][]) =>
    values.length ? (
      <>
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        {values.map(([v, text]) => (
          <DropdownMenuCheckboxItem
            key={v}
            checked={query[k].includes(v)}
            onCheckedChange={(c) => flip(k, v, c === true)}
            onSelect={(e) => e.preventDefault()}
          >
            {text}
          </DropdownMenuCheckboxItem>
        ))}
      </>
    ) : null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[220px] flex-1 sm:max-w-[340px]">
        <Search
          aria-hidden
          className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground"
        />
        <Input
          ref={searchRef}
          type="search"
          aria-label="Search servers"
          placeholder="Name, id, owner, node, egg or IP"
          className="h-8 pl-8"
          value={query.search}
          onChange={(e) => onQuery({ ...query, search: e.target.value })}
        />
      </div>
      {chips.map(([k, label, vals]) =>
        vals.length ? (
          <span
            key={k}
            className="inline-flex h-7 items-center gap-1 rounded-full border bg-muted/40 pr-1 pl-2.5 text-[12px]"
          >
            <span className="text-muted-foreground">{label}</span>
            <span className="max-w-[180px] truncate">{vals.join(', ')}</span>
            <button
              type="button"
              aria-label={`Remove ${label.toLowerCase()} filter`}
              className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
              onClick={() => onQuery({ ...query, [k]: [] })}
            >
              <X aria-hidden className="size-3" />
            </button>
          </span>
        ) : null,
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8">
            <ListFilter aria-hidden />
            Filter
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[min(70vh,440px)] w-56 overflow-y-auto">
          {facet('states', 'Status', STATES)}
          <DropdownMenuSeparator />
          {facet(
            'nodes',
            'Node',
            nodeNames.map((n) => [n, n]),
          )}
          <DropdownMenuSeparator />
          {facet(
            'eggs',
            'Egg',
            eggNames.map((n) => [n, n]),
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {extra}
      <div className="ml-auto flex items-center gap-2">
        <Select value={query.group} onValueChange={(v) => onQuery({ ...query, group: v as GroupBy })}>
          <SelectTrigger size="sm" aria-label="Group by" className="h-8 min-w-[120px]">
            <span className="text-muted-foreground">Group</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {GROUPS.map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={query.sort} onValueChange={(v) => onQuery({ ...query, sort: v as SortBy })}>
          <SelectTrigger size="sm" aria-label="Sort by" className="h-8 min-w-[110px]">
            <span className="text-muted-foreground">Sort</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORTS.map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
});
