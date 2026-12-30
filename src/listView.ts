import { createTable, getCoreRowModel, getSortedRowModel, type ColumnDef as TableColumn, type SortingState } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import type { WatchlistRow } from "../shared/types";
import { TREND_COL, customOf, isTreble, metaOf, visibleColumns, type ColumnDef, type Ctx } from "./columns";
import { matchesFilter } from "./search";

/**
 * How a list is shown: its sorting, its filters, and the order that gives.
 * The table and previous/next on the stock page both take the order from here,
 * so they cannot disagree.
 */
export interface ListView {
  /** Column of the scorecard the list was ranked by when this view was made; undefined without one. */
  lensCol?: string;
  sorting: SortingState;
  onlyTrebles: boolean;
}

/** The saved view, or a fresh ranking when there is none or the list has got another scorecard since. */
export function viewFor(saved: ListView | undefined, lensCol: string | undefined): ListView {
  if (saved && saved.lensCol === lensCol) return saved;
  return { lensCol, sorting: lensCol ? [{ id: lensCol, desc: true }] : [], onlyTrebles: saved?.onlyTrebles ?? false };
}

/**
 * The view per list, for as long as the page is open. It is not part of the
 * saved store on purpose: every click on a header would then be a new revision
 * and make two devices collide.
 */
export function useListView(listId: string | undefined, lensCol: string | undefined): [ListView, (patch: Partial<ListView>) => void] {
  const [views, setViews] = useState<Record<string, ListView>>({});
  const saved = listId ? views[listId] : undefined;
  const view = useMemo(() => viewFor(saved, lensCol), [saved, lensCol]);
  // Keep the new ranking, so that going back to the first scorecard ranks by it again
  // instead of bringing back a sorting chosen before.
  if (listId && saved && view !== saved) setViews((v) => ({ ...v, [listId]: view }));
  const setView = useCallback((patch: Partial<ListView>) => listId && setViews((v) => ({ ...v, [listId]: { ...view, ...patch } })), [listId, view]);
  return [view, setView];
}

/** The table's columns after symbol and name. A ranked list leads with the scorecard's score and its change. */
export function tableColumns(columnIds: string[] | undefined, ctx: Ctx, lensCol: string | undefined): ColumnDef[] {
  const custom = customOf(ctx.scorecards);
  const visible = visibleColumns(columnIds, custom);
  if (!lensCol) return visible;
  return [...visibleColumns([lensCol, TREND_COL], custom), ...visible.filter((d) => d.id !== lensCol && d.id !== TREND_COL)];
}

/** Your own name for the company (e.g. from the spreadsheet) wins over the provider's. */
export const nameOf = (r: WatchlistRow, ctx: Ctx): string => metaOf(r, ctx)?.name ?? r.quote.name;

export interface ShownOptions {
  /** Text from the search field. */
  filter: string;
  columnIds?: string[];
  /** A stock just added stays in sight even when it is not a treble. */
  justAdded?: string;
  /** The stock whose page is open keeps its place even when a filter hides it, so previous/next still lead somewhere. */
  open?: string;
}

/** The rows a list shows, in the order it shows them. */
export function shownRows(rows: WatchlistRow[], ctx: Ctx, view: ListView, { filter, columnIds, justAdded, open }: ShownOptions): WatchlistRow[] {
  const trebles = new Set(view.onlyTrebles ? rows.filter((r) => isTreble(r, ctx)) : []);
  const data = rows.filter((r) => {
    const { symbol, name } = r.quote;
    if (symbol === open) return true;
    // Without a single treble the filter is off, so the table is never stuck empty.
    if (trebles.size && !trebles.has(r) && symbol !== justAdded) return false;
    return matchesFilter(symbol, name, filter);
  });

  const columns: TableColumn<WatchlistRow>[] = [
    { id: "symbol", accessorFn: (r) => r.quote.symbol },
    { id: "name", accessorFn: (r) => nameOf(r, ctx) },
    // undefined (not null) so sortUndefined keeps missing values last
    ...tableColumns(columnIds, ctx, view.lensCol).map(
      (d): TableColumn<WatchlistRow> => ({ id: d.id, accessorFn: (r) => d.value(r, ctx) ?? undefined, sortingFn: "basic", sortUndefined: "last" }),
    ),
  ];
  const ids = new Set(columns.map((c) => c.id));
  // The table's own sort engine, without a table on screen.
  const table = createTable<WatchlistRow>({
    data,
    columns,
    state: { sorting: view.sorting.filter((s) => ids.has(s.id)) },
    onStateChange: () => {},
    renderFallbackValue: null,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  return table.getSortedRowModel().rows.map((r) => r.original);
}

/** The stocks before and after the open one, in the order the list is shown. */
export function neighbours(shown: WatchlistRow[], open: string): { prev?: string; next?: string } {
  const i = shown.findIndex((r) => r.quote.symbol === open);
  if (i < 0) return { prev: undefined, next: undefined };
  return { prev: shown[i - 1]?.quote.symbol, next: shown[i + 1]?.quote.symbol };
}
