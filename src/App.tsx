import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setMetricLang, useMetricLang } from "./metricNames";
import { hasNoPrice, type Ctx } from "./columns";
import type { Backup } from "../shared/backup";
import type { KnownStock } from "../shared/importMatch";
import type { Cell } from "../shared/importParse";
import { DEFAULT_IMPORT_MAX_AGE_DAYS } from "../shared/importMerge";
import { allScorecards } from "../shared/scorecardIO";
import type { Snapshot } from "../shared/scoreHistory";
import type { WatchlistRow } from "../shared/types";
import { api, IS_DEMO } from "./api";
import { updatedLabel, useFreshQuotes, type LoadClock } from "./freshness";
import { shortcutBlocked } from "./keys";
import { neighbours, shownRows, useListView } from "./listView";
import { ColumnPicker } from "./components/ColumnPicker";
import { DetailPanel } from "./components/DetailPanel";
import { RestoreDialog } from "./components/RestoreDialog";
import { FixTicker } from "./components/FixTicker";
import { ImportDialog } from "./components/ImportDialog";
import { Legend } from "./components/Legend";
import { LensPicker } from "./components/LensPicker";
import { ListHeader } from "./components/ListHeader";
import { ScorecardEditor } from "./components/ScorecardEditor";
import { SearchField } from "./components/SearchField";
import { ThemeToggle } from "./components/ThemeToggle";
import { Sidebar } from "./components/Sidebar";
import { StoreNotices, Unreachable, restoreQuestion } from "./components/StoreStatus";
import { WatchlistTable } from "./components/WatchlistTable";
import { IMPORT_NOT_SAVED_NOTICE } from "./storeSync";
import { useMediaQuery } from "./useMediaQuery";
import { useRoute } from "./useRoute";
import { useStore } from "./useStore";

export function App() {
  const s = useStore();
  const { route, go } = useRoute();
  const store = s.store;

  const [rows, setRows] = useState<WatchlistRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [provider, setProvider] = useState<string>();
  const [baseCurrency, setBaseCurrency] = useState("SEK");
  const [updated, setUpdated] = useState<Date>();
  const [progress, setProgress] = useState<string>();
  const [fixing, setFixing] = useState<string>();
  const [importing, setImporting] = useState<{ fileName: string; table: Cell[][] }>();
  /** A backup file waiting for a yes before it replaces everything. */
  const [restoring, setRestoring] = useState<{ fileName: string; backup: Backup }>();
  const [menuOpen, setMenuOpen] = useState(false);
  const metricLang = useMetricLang();
  const [legendOpen, setLegendOpen] = useState(false);
  const closeLegend = useCallback(() => setLegendOpen(false), []);
  const [bannerHidden, setBannerHidden] = useState(() => {
    try {
      return localStorage.getItem("demoBannerHidden") === "1";
    } catch {
      return false;
    }
  });
  const hideBanner = () => {
    setBannerHidden(true);
    try {
      localStorage.setItem("demoBannerHidden", "1");
    } catch {
      /* private mode: hidden for this visit only */
    }
  };
  /** The one search field: its text filters the list, and it offers stocks to add. */
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  /** On a phone the search field sits in the table's toolbar, next to the count, so the first row starts higher up. */
  const narrow = useMediaQuery("(max-width: 760px)");
  /** The stock just added, so the table can scroll to it once its row arrives. */
  const [justAdded, setJustAdded] = useState<string>();
  const clearJustAdded = useCallback(() => setJustAdded(undefined), []);
  // "?" opens and closes the legend, "/" goes to the search field. Same guard as the table's arrows.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "?") {
        if (shortcutBlocked(e, document, true)) return;
        e.preventDefault();
        setLegendOpen((o) => !o);
      } else if (e.key === "/") {
        if (shortcutBlocked(e, document) || !searchRef.current) return;
        e.preventDefault();
        searchRef.current.focus();
        searchRef.current.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  const loadId = useRef(0);
  const loadClock = useRef<LoadClock>({});
  /** Company names seen this session, so imported rows can be matched by name. */
  const seenNames = useRef(new Map<string, string>());

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setProvider(h.provider);
        setBaseCurrency(h.baseCurrency ?? "SEK");
      })
      .catch(() => setProvider("offline"));
  }, []);

  // Active list comes from the URL; fall back to the first list.
  const list = store?.lists.find((l) => l.id === route.listId) ?? store?.lists[0];
  useEffect(() => {
    if (list && list.id !== route.listId) go(list.id, undefined, true);
  }, [list, route.listId, go]);

  const symbolKey = list?.symbols.join(",") ?? "";

  /** Loads rows in chunks so big lists fill in progressively. */
  const refresh = useCallback(() => {
    const symbols = symbolKey ? symbolKey.split(",") : [];
    const id = ++loadId.current;
    if (!symbols.length) return setRows([]);
    loadClock.current = { ...loadClock.current, triedAt: Date.now(), busy: true };
    setLoading(true);
    setError(undefined);
    const CHUNK = 20;
    (async () => {
      let acc: WatchlistRow[] = [];
      for (let i = 0; i < symbols.length; i += CHUNK) {
        if (symbols.length > CHUNK) setProgress(`Loading ${Math.min(i + CHUNK, symbols.length)}/${symbols.length}…`);
        const part = await api.watchlist(symbols.slice(i, i + CHUNK));
        if (id !== loadId.current) return; // a newer load started
        acc = [...acc, ...part];
        // Show fresh rows plus last load's rows for symbols not refreshed yet (no flicker on refresh).
        const fresh = new Set(acc.map((r) => r.quote.symbol));
        const wanted = new Set(symbols);
        setRows((prev) => [...acc, ...prev.filter((r) => !fresh.has(r.quote.symbol) && wanted.has(r.quote.symbol))]);
      }
      setRows(acc);
      const now = new Date();
      loadClock.current.loadedAt = now.getTime();
      setUpdated(now);
    })()
      .catch((e: Error) => id === loadId.current && setError(e.message))
      .finally(() => {
        if (id === loadId.current) {
          loadClock.current.busy = false;
          setLoading(false);
          setProgress(undefined);
        }
      });
  }, [symbolKey]);

  useEffect(refresh, [refresh]);
  useFreshQuotes(loadClock, refresh);
  /** The current refresh, for a callback that waits for a save while the list changes under it. */
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  useEffect(() => {
    for (const r of rows) if (!r.error && !hasNoPrice(r) && r.quote.name) seenNames.current.set(r.quote.symbol, r.quote.name);
  }, [rows]);

  // Key-figure history for the score-change column, fetched once the list has loaded
  // (the server has just saved today's snapshot by then).
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot[]>>();
  useEffect(() => {
    // Without a price nothing is saved, so an old history would pass for a recent change.
    const symbols = rows.filter((r) => !r.error && !hasNoPrice(r)).map((r) => r.quote.symbol);
    if (!symbols.length) return;
    let alive = true;
    api
      .snapshotsMany(symbols)
      .then((s) => alive && setSnapshots(s))
      .catch(() => alive && setSnapshots({}));
    return () => {
      alive = false;
    };
  }, [rows]);
  const known = useMemo((): KnownStock[] => {
    if (!importing || !store) return [];
    const symbols = new Set(store.lists.flatMap((l) => l.symbols));
    return [...symbols].map((symbol) => ({ symbol, name: store.stocks?.[symbol]?.name ?? seenNames.current.get(symbol) }));
  }, [importing, store]);

  const listId = list?.id;
  const { removeSymbol } = s;
  const onRemove = useCallback((sym: string) => listId && removeSymbol(listId, sym), [listId, removeSymbol]);
  const openStock = useCallback((sym: string) => listId && go(listId, sym), [listId, go]);
  const backToList = useCallback(() => listId && go(listId), [listId, go]);
  const openScorecard = useCallback((id: string) => listId && go(listId, undefined, true, id), [listId, go]);

  // Every stock in the list, whatever the table shows: what the open one is compared with.
  const ordered = useMemo(
    () => (list ? list.symbols.map((sym) => rows.find((r) => r.quote.symbol === sym)).filter((r): r is WatchlistRow => !!r) : []),
    [list, rows],
  );
  const stockRow = route.symbol ? ordered.find((r) => r.quote.symbol === route.symbol) : undefined;
  const group = store?.groups.find((g) => g.id === list?.groupId);
  const ctx: Ctx = useMemo(
    () => ({
      baseCurrency,
      stocks: store?.stocks,
      trafficLights: store?.settings?.trafficLights !== false,
      scoring: { smooth: store?.settings?.smoothScoring !== false, minCoverage: (store?.settings?.minCoverage ?? 60) / 100 },
      scorecards: allScorecards(store?.scorecards),
      lensId: list?.scorecardId,
      snapshots,
      trendDays: store?.settings?.trendDays ?? 91,
      metricLang,
    }),
    [metricLang, baseCurrency, store?.stocks, store?.scorecards, list?.scorecardId, snapshots, store?.settings?.trendDays, store?.settings?.trafficLights, store?.settings?.smoothScoring, store?.settings?.minCoverage],
  );
  const lensId = ctx.scorecards.some((c) => c.id === list?.scorecardId) ? list?.scorecardId : undefined;
  const [view, setView] = useListView(listId, lensId && `score.${lensId}`);
  // The rows as the table shows them, which is also the order of previous/next on the stock page.
  // Memoised: the table re-renders forever if it gets a fresh array each time.
  const shown = useMemo(
    () => shownRows(rows, ctx, view, { filter: query, columnIds: store?.columns, justAdded, open: route.symbol }),
    [rows, ctx, view, query, store?.columns, justAdded, route.symbol],
  );
  const step = route.symbol ? neighbours(shown, route.symbol) : {};
  const fixMeta = fixing ? store?.stocks?.[fixing] : undefined;

  const restoreLocal = () => {
    if (window.confirm(restoreQuestion(s.localLists()))) void s.restoreLocal();
  };
  if (s.status !== "ready" && s.loadError) {
    return <Unreachable error={s.loadError} busy={s.status === "loading"} localLists={s.localLists()} onRetry={() => void s.retry()} />;
  }
  if (!store || !list) return <main className="loading-screen muted">Loading…</main>;
  const showsTable = route.scorecard == null && !route.symbol && list.symbols.length > 0;
  const searchInTable = narrow && showsTable;
  const searchField = (
    <SearchField
      ref={searchRef}
      value={query}
      onChange={setQuery}
      listed={list.symbols}
      compact={searchInTable}
      onAdd={(sym) => {
        s.addSymbol(list.id, sym);
        setJustAdded(sym.trim().toUpperCase());
      }}
    />
  );

  return (
    <div className={`layout${menuOpen ? " menu-open" : ""}`}>
      <Sidebar
        store={store}
        api={s}
        activeListId={list.id}
        onOpenList={(id) => {
          go(id);
          setMenuOpen(false);
        }}
        // The menu holds the name field: it stays open until the name is confirmed.
        onNewList={go}
        onListNamed={() => setMenuOpen(false)}
        scorecardsOpen={route.scorecard != null}
        onOpenScorecards={() => {
          go(list.id, undefined, false, list.scorecardId ?? "");
          setMenuOpen(false);
        }}
        scorecards={ctx.scorecards}
        activeScorecard={route.scorecard || undefined}
        onOpenScorecard={(id) => {
          go(list.id, undefined, false, id);
          setMenuOpen(false);
        }}
      />
      {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <main>
        <header>
          <button className="menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open watchlists" aria-expanded={menuOpen}>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <h1>Market Screener</h1>
          <span className="badge" title="Data provider (set PROVIDER in .env)">
            {provider ?? "…"}
          </span>
          <div className="spacer" />
          {!searchInTable && searchField}
          <button className="refresh" onClick={refresh} disabled={loading} title="Fetch new prices">
            <span className="refresh-icon" aria-hidden="true">
              ↻
            </span>
            <span className="refresh-text">{loading ? "Loading…" : "Refresh"}</span>
          </button>
          <button
            className="theme-toggle lang-toggle"
            onClick={() => setMetricLang(metricLang === "sv" ? "en" : "sv")}
            aria-pressed={metricLang === "sv"}
            title={metricLang === "sv" ? "Key figures and the core scorecards have Swedish names. Click for English." : "Swedish names for key figures and the core scorecards (Direktavkastning, Sundhet …)"}
          >
            {metricLang === "sv" ? "SV" : "EN"}
          </button>
          <button
            className="theme-toggle legend-toggle"
            onClick={() => setLegendOpen((o) => !o)}
            aria-expanded={legendOpen}
            aria-label="What the marks mean"
            title="What the marks mean (?)"
          >
            ?
          </button>
          <ThemeToggle />
        </header>
        {legendOpen && <Legend ctx={ctx} onClose={closeLegend} />}

        {IS_DEMO && !bannerHidden && (
          <p className="demo-banner">
            <span className="demo-text">
              <strong>Demo</strong> with made-up prices and key figures. Lists stay in this browser.{" "}
              <a href="https://github.com/godvig/market-screener">Code</a> · <a href="https://adamenglund.eu/">Adam Englund</a>
            </span>
            <button className="demo-close" onClick={hideBanner} aria-label="Hide the demo note" title="Hide">
              ×
            </button>
          </p>
        )}

        <StoreNotices
          notice={s.notice}
          saveError={s.saveError}
          offerRestore={s.offerRestore}
          localLists={s.offerRestore ? s.localLists() : 0}
          onDismissNotice={s.clearNotice}
          onRestore={restoreLocal}
          onKeep={s.dismissRestore}
        />
        {error && <p className="neg">Could not load data: {error}</p>}

        {route.scorecard != null ? (
          <ScorecardEditor
            cards={ctx.scorecards}
            selectedId={route.scorecard || undefined}
            rows={rows}
            ctx={ctx}
            listName={list.name}
            lensId={list.scorecardId}
            onSelect={openScorecard}
            onSave={s.saveScorecard}
            onDelete={s.deleteScorecard}
            onLens={(id) => s.setListLens(list.id, id)}
            onBack={backToList}
          />
        ) : route.symbol ? (
          stockRow ? (
            <DetailPanel
              row={stockRow}
              ctx={ctx}
              listName={list.name}
              peers={ordered.filter((r) => r !== stockRow)}
              lensId={list.scorecardId}
              onMeta={(patch) => s.setMeta(stockRow.quote.symbol, patch)}
              onAssess={(k, v) => s.setAssessment(stockRow.quote.symbol, k, v)}
              prev={step.prev}
              next={step.next}
              onBack={backToList}
              onNavigate={openStock}
            />
          ) : (
            <div className="stock-view">
              <nav className="breadcrumb">
                <button className="crumb-link" onClick={backToList}>
                  ← {list.name}
                </button>
                <span className="muted"> › {route.symbol}</span>
              </nav>
              <div className="card empty">{loading ? "Loading…" : `${route.symbol} is not in this list.`}</div>
            </div>
          )
        ) : (
          <>
            <ListHeader
              list={list}
              group={group}
              canDelete={store.lists.length > 1}
              store={store}
              onRename={(name) => s.renameList(list.id, name)}
              onDuplicate={() => {
                const id = s.duplicateList(list.id);
                if (id) go(id);
              }}
              onDelete={() => {
                const nextList = store.lists.find((l) => l.id !== list.id);
                s.deleteList(list.id);
                if (nextList) go(nextList.id);
              }}
              onImport={(lists) => {
                const id = s.importLists(lists);
                if (id) go(id);
              }}
              onImportBundle={(b) => {
                const id = s.importBundle(b);
                if (id) go(id);
              }}
              onImportTable={(fileName, table) => setImporting({ fileName, table })}
              onRestoreBackup={(fileName, backup) => setRestoring({ fileName, backup })}
            />
            {restoring && (
              <RestoreDialog
                {...restoring}
                current={store}
                onClose={() => setRestoring(undefined)}
                onRestore={async () => {
                  const restored = restoring.backup.store;
                  const out = await s.restoreBackup(restored);
                  if (out.status === "failed") return out.error;
                  setRestoring(undefined);
                  if (out.status === "conflict") return; // the notice says so
                  if (!restored.lists.some((l) => l.id === list.id)) go(restored.lists[0].id);
                  // The same stocks can have other imported figures now.
                  latestRefresh.current();
                }}
              />
            )}
            {importing && (
              <ImportDialog
                fileName={importing.fileName}
                table={importing.table}
                known={known}
                savedMappings={store.importMappings}
                maxAgeDays={store.settings?.importMaxAgeDays ?? DEFAULT_IMPORT_MAX_AGE_DAYS}
                onMaxAge={async (days) => {
                  s.setImportMaxAge(days);
                  if (await s.flush()) refresh();
                }}
                importedCount={Object.keys(store.imported ?? {}).length}
                onClearImported={async () => {
                  s.clearImported();
                  if (await s.flush()) refresh();
                }}
                onClose={() => setImporting(undefined)}
                onImport={async (imp) => {
                  const id = s.importFigures(imp);
                  setImporting(undefined);
                  // The server merges imported figures into the rows, so they must be saved before the
                  // rows are reloaded. If they weren't, don't carry on as if they were: after a conflict
                  // the other device's lists are shown with IMPORT_NOT_SAVED_NOTICE (the import is gone),
                  // after an error the save error is shown and nothing is reloaded.
                  if (!(await s.flush(IMPORT_NOT_SAVED_NOTICE))) return;
                  if (id) go(id);
                  else refresh();
                }}
              />
            )}
            {fixing && (
              <FixTicker
                symbol={fixing}
                name={fixMeta?.name}
                country={fixMeta?.country}
                onClose={() => setFixing(undefined)}
                onPick={async (sym) => {
                  s.replaceSymbol(fixing, sym);
                  setFixing(undefined);
                  // Imported figures move to the new ticker, and the server reads them from the saved store.
                  if (await s.flush()) latestRefresh.current();
                }}
              />
            )}
            {list.symbols.length === 0 ? (
              <div className="card empty">This list is empty. Add tickers with the search box above.</div>
            ) : (
              <WatchlistTable
                rows={rows}
                shown={shown}
                view={view}
                onView={setView}
                ctx={ctx}
                filter={query}
                onClearFilter={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                search={searchInTable ? searchField : undefined}
                justAdded={justAdded}
                onJustAddedShown={clearJustAdded}
                columnIds={store.columns}
                onColumns={s.setColumns}
                progress={progress}
                toolbar={
                  <>
                    <LensPicker
                      cards={ctx.scorecards}
                      value={list.scorecardId}
                      onChange={(id) => s.setListLens(list.id, id)}
                      onEdit={() => go(list.id, undefined, false, list.scorecardId ?? "")}
                    />
                    <ColumnPicker
                      value={store.columns}
                      onChange={s.setColumns}
                      rows={rows}
                      ctx={ctx}
                      onTrafficLights={s.setTrafficLights}
                      onSmoothScoring={s.setSmoothScoring}
                      onMinCoverage={s.setMinCoverage}
                      onTrendDays={s.setTrendDays}
                    />
                  </>
                }
                onOpen={openStock}
                onRemove={onRemove}
                onFix={setFixing}
              />
            )}
          </>
        )}

        <footer className="muted">
          {/* The header has no room for the provider badge on a phone. */}
          {provider && !IS_DEMO && <span className="provider-note">Data: {provider} · </span>}
          {updated && `${updatedLabel(updated)} · `}
          Free data may be delayed. Not investment advice.
          {IS_DEMO && " Visits to this demo are counted anonymously, without cookies."}
        </footer>
      </main>
    </div>
  );
}
