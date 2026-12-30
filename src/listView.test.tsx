import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyMetrics } from "../shared/analysis";
import { SCORECARDS } from "../shared/scoring";
import type { WatchlistRow } from "../shared/types";
import type { Ctx } from "./columns";
import { WatchlistTable } from "./components/WatchlistTable";
import { neighbours, shownRows, viewFor, type ListView, type ShownOptions } from "./listView";

const ctx: Ctx = { baseCurrency: "SEK", trafficLights: true, scoring: {}, scorecards: SCORECARDS, trendDays: 91 };
const row = (symbol: string, price: number, pe?: number): WatchlistRow => ({
  quote: { symbol, name: `${symbol} Inc`, currency: "SEK", price, change: 0, changePct: 0 },
  metrics: emptyMetrics,
  fx: 1,
  fundamentals: pe == null ? {} : { pe },
});
/** Good enough on every core scorecard to be a treble (it pays no dividend, so Dividend is left out). */
const treble = (symbol: string, price: number): WatchlistRow => ({
  ...row(symbol, price),
  fundamentals: {
    pe: 9, forwardPe: 9, pb: 1, ps: 1, peg: 0.5, evEbit: 6, evEbitda: 5, fcfYield: 12, profitMargin: 30, operatingMargin: 35, ebitdaMargin: 40, fcfMargin: 30,
    roe: 35, roa: 20, roic: 35, debtToEquity: 0.1, netDebtEbitda: -1, equityRatio: 70, quickRatio: 3, currentRatio: 3, epsGrowth: 25, revenueGrowth: 25, earningsGrowth: 25,
    revenueCagr3y: 20, revenueCagr5y: 20, earningsCagr3y: 20, earningsCagr5y: 20, epsCagr3y: 20, epsCagr5y: 20, dividendYield: 0, payoutRatio: 0,
  } as WatchlistRow["fundamentals"],
});

// The order the stocks were added is deliberately not the order of any sorting.
const rows = [row("BBB", 20, 30), row("DDD", 40), row("AAA", 10, 10), row("CCC", 30, 20)];
const view = (over: Partial<ListView> = {}): ListView => ({ ...viewFor(undefined, undefined), ...over });
const symbols = (r: WatchlistRow[]) => r.map((x) => x.quote.symbol);
const shown = (v: ListView, over: Partial<ShownOptions> = {}, from = rows) => symbols(shownRows(from, ctx, v, { filter: "", columnIds: ["price", "pe"], ...over }));

describe("the order a list is shown in", () => {
  it("is the order the stocks were added until something sorts it", () => {
    expect(shown(view())).toEqual(["BBB", "DDD", "AAA", "CCC"]);
  });

  it("follows the sorting, with missing values last in both directions", () => {
    expect(shown(view({ sorting: [{ id: "price", desc: true }] }))).toEqual(["DDD", "CCC", "BBB", "AAA"]);
    expect(shown(view({ sorting: [{ id: "pe", desc: true }] }))).toEqual(["BBB", "CCC", "AAA", "DDD"]);
    expect(shown(view({ sorting: [{ id: "pe", desc: false }] }))).toEqual(["AAA", "CCC", "BBB", "DDD"]);
    expect(shown(view({ sorting: [{ id: "symbol", desc: false }] }))).toEqual(["AAA", "BBB", "CCC", "DDD"]);
  });

  it("ignores a sorting on a column that is no longer shown", () => {
    expect(shown(view({ sorting: [{ id: "pe", desc: true }] }), { columnIds: ["price"] })).toEqual(["BBB", "DDD", "AAA", "CCC"]);
  });

  it("follows the text and the treble filter, and the treble filter never empties the list", () => {
    expect(shown(view({ sorting: [{ id: "price", desc: true }] }), { filter: "aaa" })).toEqual(["AAA"]);
    const mixed = [...rows, treble("TTT", 5)];
    expect(shown(view({ onlyTrebles: true }), {}, mixed)).toEqual(["TTT"]);
    expect(shown(view({ onlyTrebles: true }), { justAdded: "CCC" }, mixed)).toEqual(["CCC", "TTT"]);
    expect(shown(view({ onlyTrebles: true }))).toHaveLength(4); // no treble left
  });

  it("is the order of the rows in the table", () => {
    const v = view({ sorting: [{ id: "price", desc: true }] });
    const html = renderToStaticMarkup(
      <WatchlistTable
        rows={rows}
        shown={shownRows(rows, ctx, v, { filter: "", columnIds: ["price", "pe"] })}
        view={v}
        onView={() => {}}
        ctx={ctx}
        filter=""
        columnIds={["price", "pe"]}
        onColumns={() => {}}
        onOpen={() => {}}
        onRemove={() => {}}
        onFix={() => {}}
      />,
    );
    expect([...html.matchAll(/<strong>(\w+)<\/strong>/g)].map((m) => m[1])).toEqual(["DDD", "CCC", "BBB", "AAA"]);
    expect(html).toContain('aria-sort="descending"');
  });
});

describe("previous and next on the stock page", () => {
  const byPrice = view({ sorting: [{ id: "price", desc: true }] });
  const around = (open: string, v = byPrice, over: Partial<ShownOptions> = {}, from = rows) =>
    neighbours(shownRows(from, ctx, v, { filter: "", columnIds: ["price", "pe"], open, ...over }), open);

  it("follow the ranking, not the order the stocks were added", () => {
    // DDD tops the ranking; CCC tops nothing but was added last.
    expect(around("DDD")).toEqual({ prev: undefined, next: "CCC" });
    expect(around("CCC")).toEqual({ prev: "DDD", next: "BBB" });
    expect(around("AAA")).toEqual({ prev: "BBB", next: undefined });
  });

  it("stay within the filter", () => {
    const mixed = [...rows, treble("TT1", 5), treble("TT2", 50)];
    expect(around("TT2", view({ ...byPrice, onlyTrebles: true }), {}, mixed)).toEqual({ prev: undefined, next: "TT1" });
  });

  it("keep the open stock's place when it falls outside the filter", () => {
    // Opened by link, or no longer a treble after an own assessment: its nearest shown neighbours are still a step away.
    const mixed = [...rows, treble("TT1", 5), treble("TT2", 50)];
    expect(around("CCC", view({ ...byPrice, onlyTrebles: true }), {}, mixed)).toEqual({ prev: "TT2", next: "TT1" });
    expect(around("BBB", byPrice, { filter: "ddd" })).toEqual({ prev: "DDD", next: undefined });
  });

  it("lead nowhere for a stock that is not in the list", () => {
    expect(around("ZZZ")).toEqual({ prev: undefined, next: undefined });
  });
});

describe("a list's view during the session", () => {
  it("starts ranked by the list's scorecard, or unsorted without one", () => {
    expect(viewFor(undefined, "score.quality")).toEqual({ lensCol: "score.quality", sorting: [{ id: "score.quality", desc: true }], onlyTrebles: false });
    expect(viewFor(undefined, undefined).sorting).toEqual([]);
  });

  it("keeps the chosen sorting and filter while the scorecard is the same", () => {
    const saved: ListView = { lensCol: "score.quality", sorting: [{ id: "pe", desc: false }], onlyTrebles: true };
    expect(viewFor(saved, "score.quality")).toBe(saved);
  });

  it("re-ranks when another scorecard is picked, and keeps the filter", () => {
    const saved: ListView = { lensCol: "score.quality", sorting: [{ id: "pe", desc: false }], onlyTrebles: true };
    expect(viewFor(saved, "score.sundhet")).toEqual({ lensCol: "score.sundhet", sorting: [{ id: "score.sundhet", desc: true }], onlyTrebles: true });
  });
});
