// Numbers that say what they are: the score change over a full period only,
// and a company without a price that still has its imported key figures.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyMetrics } from "../shared/analysis";
import { coversPeriod, type Snapshot } from "../shared/scoreHistory";
import { SCORECARDS } from "../shared/scoring";
import type { UserStore, WatchlistRow } from "../shared/types";
import { COLUMNS, TREND_COL, hasNoPrice, type Ctx } from "./columns";
import { WatchlistTable } from "./components/WatchlistTable";
import { demoApi } from "./demoApi";
import { viewFor } from "./listView";
import { withSymbolReplaced, withoutGroup } from "./useStore";

const figures = { roe: 25, roic: 20, pe: 12, profitMargin: 20, operatingMargin: 25, fcfMargin: 18, debtToEquity: 0.3, equityRatio: 55, quickRatio: 1.6, revenueGrowth: 12, epsGrowth: 14, netDebtEbitda: 0.5, beta: 0.9, pb: 2, peg: 0.9 };
const row: WatchlistRow = { quote: { symbol: "AAA", name: "Alpha", currency: "SEK", price: 100, change: 0, changePct: 0 }, metrics: emptyMetrics, fx: 1, fundamentals: figures };
const day = (back: number) => new Date(Date.UTC(2026, 11, 30) - back * 86_400_000).toISOString().slice(0, 10);
const snap = (back: number, roe: number): Snapshot => ({ d: day(back), f: { ...figures, roe }, m: {} });
const trend = COLUMNS.find((c) => c.id === TREND_COL)!;
const ctx = (snaps: Snapshot[] | undefined, trendDays = 91): Ctx => ({
  baseCurrency: "SEK",
  trafficLights: true,
  scoring: { minCoverage: 0 },
  scorecards: SCORECARDS,
  trendDays,
  snapshots: snaps && { AAA: snaps },
});
const cell = (c: Ctx) => renderToStaticMarkup(<>{trend.render!(row, c)}</>);

describe("the score change column", () => {
  it("shows a dash until the whole period has history, and says since when there is some", () => {
    const tenDays = ctx([snap(10, 2), snap(0, 25)]);
    expect(trend.value(row, tenDays)).toBeNull();
    expect(cell(tenDays)).toContain(">–<");
    expect(cell(tenDays)).toContain("History since 20 Dec 2026");
    expect(cell(tenDays)).toContain("3 months");
    expect(trend.value(row, ctx([snap(90, 2), snap(0, 25)]))).toBeNull();
  });

  it("shows the change once it does, and names the day it is counted from", () => {
    const full = ctx([snap(120, 25), snap(91, 2), snap(10, 10), snap(0, 25)]);
    expect(trend.value(row, full)).toBeGreaterThan(0);
    const month = ctx([snap(40, 25), snap(30, 2), snap(0, 25)], 30);
    expect(trend.value(row, month)).toBeGreaterThan(0);
    expect(cell(month)).toContain("since 30 Nov 2026");
  });

  it("says so while the history loads and when there is none", () => {
    expect(cell(ctx(undefined))).toContain("Loading history…");
    expect(cell(ctx([]))).toContain("No history yet");
  });

  it("counts the period from the newest saved day", () => {
    expect(coversPeriod([], 30)).toBe(false);
    expect(coversPeriod([snap(29, 1), snap(0, 1)], 30)).toBe(false);
    expect(coversPeriod([snap(30, 1), snap(0, 1)], 30)).toBe(true);
  });
});

describe("a company with imported key figures but no price", () => {
  // What the server's NaN looks like after JSON.
  const noPrice = { ...row, quote: { symbol: "GONE.ST", name: "GONE.ST", currency: "", price: null, change: null, changePct: null }, fx: null } as unknown as WatchlistRow;
  const failed: WatchlistRow = { ...noPrice, fundamentals: {}, error: "No quote for BAD.ST", quote: { ...noPrice.quote, symbol: "BAD.ST", name: "BAD.ST" } };
  const table = (rows: WatchlistRow[]) => {
    const view = viewFor(undefined, "score.quality");
    return renderToStaticMarkup(
      <WatchlistTable rows={rows} shown={rows} view={view} onView={() => {}} ctx={ctx(undefined)} filter="" onColumns={() => {}} onOpen={() => {}} onRemove={() => {}} onFix={() => {}} />,
    );
  };

  it("is shown with its score, marked as having no price, and not as an error", () => {
    expect([noPrice, failed, row].map(hasNoPrice)).toEqual([true, false, false]);
    const html = table([noPrice]);
    expect(html).toContain("no price");
    expect(html).not.toContain("Find ticker");
    expect(html).toMatch(/badge-score sb-(good|ok|bad)/);
    expect(table([failed])).toContain("Find ticker");
    expect(table([row])).not.toContain("no price");
    expect(renderToStaticMarkup(<>{trend.render!(noPrice, ctx([]))}</>)).toContain("no score history is saved");
  });
});

describe("the demo", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("treats imported figures without a price as the server does", async () => {
    const store = { version: 2, groups: [], lists: [], imported: { "GONE.XX": { pe: { v: 11, src: "import: made-up.csv", at: new Date().toISOString().slice(0, 10) } } } };
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(store) });
    const [gone, bad] = await demoApi.watchlist(["GONE.XX", "BAD.XX"]);
    expect(gone.error).toBeUndefined();
    expect(gone.fundamentals.pe).toBe(11);
    expect(bad.error).toBeTruthy();
  });

  it("has enough history for every period of the score change column", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(coversPeriod(await demoApi.snapshots("AAPL"), 365)).toBe(true);
  });
});

describe("edits that must not lose anything", () => {
  const store: UserStore = {
    version: 2,
    groups: [{ id: "g", name: "Sweden" }, { id: "h", name: "Other" }],
    lists: [
      { id: "a", name: "A", symbols: ["OLD", "X"], groupId: "g", scorecardId: "quality" },
      { id: "b", name: "B", symbols: ["Y"], groupId: "h", scorecardId: "dividend" },
    ],
    stocks: { OLD: { note: "mine" } },
    imported: { OLD: { pe: { v: 9, src: "import: a.csv", at: "2026-12-01" }, roe: { v: 20, src: "import: a.csv", at: "2026-12-01" } }, NEW: { pe: { v: 10, src: "import: b.csv", at: "2026-12-20" } } },
  };

  it("deleting a category takes its lists out of it and changes nothing else about them", () => {
    const next = withoutGroup(store, "g");
    expect(next.groups.map((g) => g.id)).toEqual(["h"]);
    expect(next.lists[0]).toEqual({ id: "a", name: "A", symbols: ["OLD", "X"], scorecardId: "quality" });
    expect(next.lists[1]).toBe(store.lists[1]);
  });

  it("replacing a ticker brings its imported figures along, like the notes", () => {
    const next = withSymbolReplaced(store, "OLD", "NEW");
    expect(next.lists[0].symbols).toEqual(["NEW", "X"]);
    expect(next.stocks).toEqual({ NEW: { note: "mine" } });
    expect(next.imported).toEqual({ NEW: { pe: { v: 10, src: "import: b.csv", at: "2026-12-20" }, roe: { v: 20, src: "import: a.csv", at: "2026-12-01" } } });
    expect(withSymbolReplaced({ ...store, imported: undefined }, "OLD", "NEW")).not.toHaveProperty("imported.OLD");
  });
});
