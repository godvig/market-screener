import { columnName } from "../metricNames";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import type { WatchlistRow } from "../../shared/types";
import { TREND_COL, columnCoverage, coreCards, coreNames, customOf, isTreble, metaOf, moveColumn, shortDate, treblePeriodsOf, visibleColumns, type Ctx } from "../columns";
import { HorseIcon } from "./HorseIcon";
import { shortcutBlocked } from "../keys";
import { emptyFilterText, keepHighlight, matchesFilter, stepHighlight } from "../search";

const col = createColumnHelper<WatchlistRow>();

interface Props {
  rows: WatchlistRow[];
  ctx: Ctx;
  /** Text from the search field: only rows whose symbol or name contains it are shown. */
  filter: string;
  /** Empties the search field, from the "nothing matches" state. */
  onClearFilter?: () => void;
  /** The search field itself, when it sits in the toolbar (phones) rather than the page header. */
  search?: ReactNode;
  /** A stock just added: highlighted and scrolled to once its row has loaded. */
  justAdded?: string;
  /** The keys have moved the highlight on, so `justAdded` no longer holds it. */
  onJustAddedShown?: () => void;
  columnIds?: string[];
  /** Called with the new order when a column header is dragged to another place. */
  onColumns: (ids: string[]) => void;
  toolbar?: ReactNode;
  /** Shown above the table while rows are still arriving. */
  progress?: string;
  onOpen: (symbol: string) => void;
  onRemove: (symbol: string) => void;
  onFix: (symbol: string) => void;
  /** Scorecard the list is ranked by: the table sorts by it and always shows its column. */
  lensId?: string;
}

/** The first two columns stay put: they cannot be dragged and they stay visible when scrolling sideways. */
const LOCKED = new Set(["symbol", "name"]);
/** Below this share of rows with data, the header says so. */
const LOW_COVERAGE = 0.6;

interface ColMeta {
  title?: string;
  /** Spoken header, when the visible one is a symbol. */
  srHeader?: string;
  divider?: boolean;
  lens?: boolean;
  left?: boolean;
  coverage?: number | null;
}

export function WatchlistTable({ rows, ctx, filter, onClearFilter, search, justAdded, onJustAddedShown, columnIds, onColumns, toolbar, progress, onOpen, onRemove, onFix, lensId }: Props) {
  const lensCol = lensId ? `score.${lensId}` : undefined;
  const [sorting, setSorting] = useState<SortingState>(() => (lensCol ? [{ id: lensCol, desc: true }] : []));
  // Picking another lens (or opening another list) re-ranks by it.
  useEffect(() => setSorting(lensCol ? [{ id: lensCol, desc: true }] : []), [lensCol]);
  const [onlyTrebles, setOnlyTrebles] = useState(false);
  /** Rows green on all three core scorecards. */
  const trebles = useMemo(() => new Set(rows.filter((r) => isTreble(r, ctx)).map((r) => r.quote.symbol)), [rows, ctx]);
  /** "Treble since 12 Nov. " per treble, from the saved history when there is one. */
  const sinceBySymbol = useMemo(() => {
    const out = new Map<string, string>();
    for (const r of rows) {
      if (!trebles.has(r.quote.symbol)) continue;
      const open = treblePeriodsOf(r, ctx).at(-1);
      if (open && open.to == null) out.set(r.quote.symbol, `Treble since ${shortDate(open.from)}. `);
    }
    return out;
  }, [rows, trebles, ctx]);
  const trebleTitle = `Treble: green on ${coreNames(ctx)}, each with enough data (a company that pays no dividend is judged without ${coreNames(ctx, coreCards(ctx).filter((c) => c.id === "dividend"))}). A starting point for a closer look, not a buy signal on its own.`;
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const custom = useMemo(() => customOf(ctx.scorecards), [ctx.scorecards]);
  const defs = useMemo(() => {
    const visible = visibleColumns(columnIds, custom);
    if (!lensCol) return visible;
    // A ranked list leads with what it is ranked by: the lens score and its change, right after the name.
    const pair = visibleColumns([lensCol, TREND_COL], custom);
    return [...pair, ...visible.filter((d) => d.id !== lensCol && d.id !== TREND_COL)];
  }, [columnIds, custom, lensCol]);
  // The divider marks where the extra key figures start. Once columns have been
  // dragged so that the two groups are mixed, there is no such place.
  const firstExtra = useMemo(() => {
    const i = defs.findIndex((d) => d.tier === "extra");
    return i >= 0 && defs.slice(i).every((d) => d.tier === "extra") ? defs[i].id : undefined;
  }, [defs]);
  const coverage = useMemo(() => new Map(defs.map((d) => [d.id, columnCoverage(d, rows, ctx)])), [defs, rows, ctx]);

  // The mouse wheel moves the table sideways (down = right, up = left): always
  // on the header row, and on the rows whenever the page itself has nowhere
  // left to scroll in that direction. Shift + wheel works everywhere, as usual.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const onHeader = !!(e.target as Element | null)?.closest?.("thead");
      if (!onHeader) {
        const page = document.scrollingElement ?? document.documentElement;
        const pageCanMove = e.deltaY > 0 ? page.scrollTop + page.clientHeight < page.scrollHeight - 1 : page.scrollTop > 0;
        if (pageCanMove) return;
      }
      const next = Math.min(max, Math.max(0, el.scrollLeft + (e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY)));
      if (next === el.scrollLeft) return;
      e.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const dragProps = (id: string) => {
    const locked = LOCKED.has(id);
    if (id === "remove") return {};
    return {
      draggable: !locked,
      onDragStart: locked
        ? undefined
        : (e: DragEvent<HTMLTableCellElement>) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", id);
            setDragId(id);
          },
      onDragOver: (e: DragEvent<HTMLTableCellElement>) => {
        if (!dragId || dragId === id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const box = e.currentTarget.getBoundingClientRect();
        // Dropping on a locked column means "first, right after the locked ones".
        const after = locked || e.clientX > box.left + box.width / 2;
        if (drop?.id !== id || drop.after !== after) setDrop({ id, after });
      },
      onDrop: (e: DragEvent<HTMLTableCellElement>) => {
        e.preventDefault();
        if (dragId && dragId !== id) {
          const order = defs.map((d) => d.id);
          onColumns(moveColumn(order, dragId, locked ? null : id, !locked && !!drop?.after));
        }
        setDragId(null);
        setDrop(null);
      },
      onDragEnd: () => {
        setDragId(null);
        setDrop(null);
      },
    };
  };

  const columns = useMemo(
    () => [
      col.accessor((r) => r.quote.symbol, {
        id: "symbol",
        header: "Symbol",
        cell: (c) => {
          const r = c.row.original;
          const meta = metaOf(r, ctx);
          return (
            <>
              <strong>{c.getValue()}</strong>
              {trebles.has(r.quote.symbol) && (
                <span className="treble-mark" title={(sinceBySymbol.get(r.quote.symbol) ?? "") + trebleTitle} aria-label="Treble">
                  <TrebleIcon />
                </span>
              )}
              {/* Phones hide the Name column and show the name here instead. */}
              <span className={`sym-name${r.error ? " err" : ""}`}>
                {r.error ? (
                  <button
                    className="link"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFix(r.quote.symbol);
                    }}
                  >
                    ⚠ Find ticker
                  </button>
                ) : (
                  <>
                    <HorseIcon type={meta?.investmentType} size={14} />
                    {meta?.name ?? r.quote.name}
                  </>
                )}
              </span>
            </>
          );
        },
      }),
      // Your own name for the company (e.g. from the spreadsheet) wins over the provider's.
      col.accessor((r) => metaOf(r, ctx)?.name ?? r.quote.name, {
        id: "name",
        header: "Name",
        cell: (c) =>
          c.row.original.error ? (
            <span className="name err" title={c.row.original.error}>
              ⚠ {c.getValue()}{" "}
              <button
                className="link"
                onClick={(e) => {
                  e.stopPropagation();
                  onFix(c.row.original.quote.symbol);
                }}
              >
                Find ticker
              </button>
            </span>
          ) : (
            <span className="name" title={[metaOf(c.row.original, ctx)?.investmentType, c.row.original.quote.name].filter(Boolean).join(" · ")}>
              <HorseIcon type={metaOf(c.row.original, ctx)?.investmentType} size={16} />
              {c.getValue()}
            </span>
          ),
      }),
      ...defs.map((d) =>
        // undefined (not null) so TanStack's sortUndefined keeps missing values last
        col.accessor((r) => d.value(r, ctx) ?? undefined, {
          id: d.id,
          header: d.header ? d.header(ctx) : columnName(d),
          meta: { title: d.srHeader ? `${d.srHeader(ctx)}. ${d.title ?? ""}` : d.title, srHeader: d.srHeader?.(ctx), lens: d.id === lensCol, divider: d.id === firstExtra, left: d.align === "left", coverage: coverage.get(d.id) } satisfies ColMeta,
          sortingFn: "basic",
          sortUndefined: "last",
          sortDescFirst: !d.ascFirst,
          cell: (c) => (d.render ? d.render(c.row.original, ctx) : String(c.getValue() ?? "–")),
        }),
      ),
      col.display({
        id: "remove",
        header: "",
        cell: (c) => (
          <button
            className="icon remove"
            title="Remove from this list"
            aria-label={`Remove ${c.row.original.quote.symbol} from this list`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(c.row.original.quote.symbol);
            }}
          >
            ×
          </button>
        ),
      }),
    ],
    [defs, ctx, firstExtra, coverage, onRemove, onFix, lensCol, trebles, trebleTitle, sinceBySymbol],
  );

  // The table needs the same array between renders: a fresh one each time makes it re-render forever.
  // A stock just added stays in sight even when it is not a treble.
  const shown = useMemo(
    () => (onlyTrebles ? rows.filter((r) => trebles.has(r.quote.symbol) || r.quote.symbol === justAdded) : rows),
    [rows, onlyTrebles, trebles, justAdded],
  );
  // Leave the filter when the last treble drops out, so the table is never stuck empty.
  useEffect(() => {
    if (onlyTrebles && !trebles.size) setOnlyTrebles(false);
  }, [onlyTrebles, trebles]);

  const table = useReactTable({
    data: shown,
    columns,
    state: { sorting, globalFilter: filter.trim() },
    onSortingChange: setSorting,
    sortDescFirst: true,
    globalFilterFn: (row, _id, value: string) => matchesFilter(row.original.quote.symbol, row.original.quote.name, value),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  // Keyboard highlight: a stock, not a position, so it survives a sort or a new filter.
  // A stock just added takes it until the keys move it on.
  const visible = table.getRowModel().rows.map((r) => r.original.quote.symbol);
  const [chosen, setChosen] = useState<string | null>(null);
  const highlight = keepHighlight(justAdded && visible.includes(justAdded) ? justAdded : chosen, visible);
  const rowEls = useRef(new Map<string, HTMLTableRowElement>());
  useEffect(() => {
    if (highlight) rowEls.current.get(highlight)?.scrollIntoView({ block: "nearest" });
  }, [highlight]);
  // ↑/↓ move the highlight, Enter opens it as a click would. Same guard as "/" and "?".
  const latest = useRef({ visible, highlight, onOpen, onJustAddedShown });
  useEffect(() => {
    latest.current = { visible, highlight, onOpen, onJustAddedShown };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
      if (shortcutBlocked(e, document)) return;
      const { visible, highlight, onOpen, onJustAddedShown } = latest.current;
      if (e.key === "Enter") {
        if (!highlight) return;
        e.preventDefault();
        onOpen(highlight);
        return;
      }
      if (!visible.length) return;
      e.preventDefault();
      setChosen(stepHighlight(highlight, visible, e.key === "ArrowDown" ? 1 : -1));
      onJustAddedShown?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const highlightRow = highlight ? rows.find((r) => r.quote.symbol === highlight) : undefined;
  const emptyText = emptyFilterText(filter, visible.length, rows.length);

  return (
    <div className="card">
      <div className={`toolbar${search ? " with-search" : ""}`}>
        {search}
        <span className="muted count-of">
          {table.getRowModel().rows.length} of {rows.length}
        </span>
        <button
          className={`treble-filter${onlyTrebles ? " active" : ""}`}
          aria-pressed={onlyTrebles}
          disabled={!trebles.size && !onlyTrebles}
          onClick={() => setOnlyTrebles((v) => !v)}
          title={trebles.size ? trebleTitle : `No treble in this list: none is green on ${coreNames(ctx)}.`}
        >
          <TrebleIcon />
          {trebles.size} {trebles.size === 1 ? "treble" : "trebles"}
        </button>
        {progress && <span className="progress">{progress}</span>}
        <div className="spacer" />
        <div className="toolbar-tools">{toolbar}</div>
      </div>
      <span className="visually-hidden" aria-live="polite">
        {highlightRow ? `${highlightRow.quote.symbol} ${metaOf(highlightRow, ctx)?.name ?? highlightRow.quote.name}, press Enter to open` : ""}
      </span>
      <div className="table-wrap" ref={wrapRef} hidden={!!emptyText}>
        <table>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sorted = h.column.getIsSorted();
                  const meta = h.column.columnDef.meta as ColMeta | undefined;
                  const id = h.column.id;
                  const low = meta?.coverage != null && rows.length >= 3 && meta.coverage < LOW_COVERAGE;
                  return (
                    <th
                      key={h.id}
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                      title={
                        LOCKED.has(id) || id === "remove"
                          ? meta?.title
                          : [meta?.title, low ? `Only ${Math.round(meta!.coverage! * 100)} % of this list has data here.` : "", "Drag to move the column."]
                              .filter(Boolean)
                              .join(" · ")
                      }
                      onClick={h.column.getCanSort() ? h.column.getToggleSortingHandler() : undefined}
                      // Sorting from the keyboard: Tab to a header, Enter or Space.
                      tabIndex={h.column.getCanSort() ? 0 : undefined}
                      onKeyDown={
                        h.column.getCanSort()
                          ? (e) => {
                              if (e.key !== "Enter" && e.key !== " ") return;
                              e.preventDefault();
                              e.stopPropagation();
                              h.column.toggleSorting(undefined, e.shiftKey);
                            }
                          : undefined
                      }
                      className={[
                        h.column.getCanSort() ? "sortable" : "",
                        meta?.divider ? "divider" : "",
                        meta?.lens ? "lens" : "",
                        meta?.left ? "left" : "",
                        LOCKED.has(id) ? `locked locked-${id}` : id === "remove" ? "" : "movable",
                        dragId === id ? "dragging" : "",
                        drop?.id === id ? (drop.after ? "drop-after" : "drop-before") : "",
                      ].join(" ")}
                      {...dragProps(id)}
                    >
                      <span className="th-label">
                        {meta?.srHeader ? (
                          <>
                            <span aria-hidden="true">{flexRender(h.column.columnDef.header, h.getContext())}</span>
                            <span className="visually-hidden">{meta.srHeader}</span>
                          </>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                        {sorted && <span aria-hidden="true">{sorted === "asc" ? " ▲" : " ▼"}</span>}
                      </span>
                      {low && <span className="th-cov">{Math.round(meta!.coverage! * 100)} % data</span>}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr
                key={r.id}
                ref={(el) => {
                  if (el) rowEls.current.set(r.original.quote.symbol, el);
                  else rowEls.current.delete(r.original.quote.symbol);
                }}
                className={[trebles.has(r.original.quote.symbol) ? "treble" : "", highlight === r.original.quote.symbol ? "kb-active" : ""].join(" ").trim() || undefined}
                aria-current={highlight === r.original.quote.symbol ? "true" : undefined}
                onClick={() => onOpen(r.original.quote.symbol)}
              >
                {r.getVisibleCells().map((c) => {
                  const meta = c.column.columnDef.meta as ColMeta | undefined;
                  const locked = LOCKED.has(c.column.id) ? `locked locked-${c.column.id}` : "";
                  return (
                    <td key={c.id} className={[meta?.divider ? "divider" : "", meta?.lens ? "lens" : "", meta?.left ? "left" : "", locked].join(" ").trim() || undefined}>
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <EmptyFilter text={emptyText} onClear={onClearFilter} />
    </div>
  );
}

/**
 * What the table says when the search text hides every row: which text, and
 * one click to clear it. The search field's own "Add to this list" offer
 * stays open above it, so a stock that is not in the list is still one pick away.
 */
export function EmptyFilter({ text, onClear }: { text: string | null; onClear?: () => void }) {
  if (!text) return null;
  return (
    <div className="table-empty" role="status">
      <p>{text}</p>
      {onClear && (
        <button type="button" onClick={onClear}>
          Clear
        </button>
      )}
    </div>
  );
}

/** Three overlapping rings: green on three scorecards. */
export function TrebleIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="treble-icon">
      <circle cx="5" cy="10" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="11" cy="10" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="8" cy="5" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
