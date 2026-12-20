// The design round of 2026-12-20: empty filter, dividend cells, traffic-light
// text, scorecard names, the shared range picker and the demo catalogue.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyMetrics } from "../shared/analysis";
import { SCORECARDS } from "../shared/scoring";
import type { Fundamentals, WatchlistRow } from "../shared/types";
import { DEMO_CATALOGUE, mockProvider, searchCatalogue } from "../server/providers/mock";
import { COLUMNS, LIGHT_TEXT, Light, columnCoverage, trendName, type Ctx } from "./columns";
import { CORE_NAMES_EN, columnName, scorecardName } from "./metricNames";
import { RangePicker } from "./components/RangePicker";
import { EmptyFilter } from "./components/WatchlistTable";
import { emptyFilterText } from "./search";

const ctx: Ctx = { baseCurrency: "SEK", trafficLights: true, scoring: {}, scorecards: SCORECARDS, trendDays: 91 };
const row = (symbol: string, fundamentals: Fundamentals): WatchlistRow => ({
  quote: { symbol, name: symbol, currency: "SEK", price: 100, change: 0, changePct: 0 },
  metrics: emptyMetrics,
  fx: 1,
  fundamentals,
});
const col = (id: string) => COLUMNS.find((c) => c.id === id)!;

describe("a filter that hides every row", () => {
  it("names the text, and says nothing while rows show or nothing is typed", () => {
    expect(emptyFilterText("zzz", 0, 6)).toBe("No stock in this list matches “zzz”.");
    expect(emptyFilterText("  zzz ", 0, 6)).toBe("No stock in this list matches “zzz”.");
    expect(emptyFilterText("sand", 1, 6)).toBeNull();
    expect(emptyFilterText("", 0, 6)).toBeNull();
    expect(emptyFilterText("zzz", 0, 0)).toBeNull(); // an empty list has its own message
  });

  it("shows the sentence with a Clear button", () => {
    const html = renderToStaticMarkup(<EmptyFilter text="No stock in this list matches “zzz”." onClear={() => {}} />);
    expect(html).toContain("No stock in this list matches “zzz”.");
    expect(html).toMatch(/<button[^>]*>Clear<\/button>/);
    expect(html).toContain('role="status"');
    expect(renderToStaticMarkup(<EmptyFilter text={null} onClear={() => {}} />)).toBe("");
  });
});

describe("yield and payout without a dividend", () => {
  const payer = row("PAY", { dividendYield: 3.1, payoutRatio: 45 });
  const none = row("NONE", { dividendYield: 0, payoutRatio: 0 });

  it("shows – instead of 0.0 % for a company that pays none", () => {
    for (const id of ["dividendYield", "payoutRatio"]) {
      expect(col(id).value(none, ctx)).toBeNull();
      expect(renderToStaticMarkup(<>{col(id).render!(none, ctx)}</>)).toContain(">–<");
      expect(col(id).value(payer, ctx)).not.toBeNull();
    }
    expect(renderToStaticMarkup(<>{col("dividendYield").render!(payer, ctx)}</>)).toContain("3.1 %");
  });

  it("sorts them last: no value, which the table always puts at the end", () => {
    // The table maps null to undefined and sorts with sortUndefined: "last", in both directions.
    const values = [none, payer].map((r) => col("dividendYield").value(r, ctx) ?? undefined);
    expect(values).toEqual([undefined, 3.1]);
  });

  it("leaves them out of the column's coverage", () => {
    const missing = row("MISS", { dividendYield: 2 }); // pays, but no payout figure
    expect(columnCoverage(col("payoutRatio"), [payer, none], ctx)).toBe(1);
    expect(columnCoverage(col("payoutRatio"), [payer, none, missing], ctx)).toBe(0.5);
  });
});

describe("traffic lights", () => {
  it("say their state in words, not only in colour", () => {
    expect(renderToStaticMarkup(<Light rating="good" />)).toContain('aria-label="in the green range"');
    expect(renderToStaticMarkup(<Light rating="bad" />)).toContain('title="in the red range"');
    expect(Object.keys(LIGHT_TEXT)).toEqual(["good", "ok", "bad"]);
  });
});

describe("names on screen", () => {
  it("shows the core scorecards in English on EN and in Swedish on SV", () => {
    const sundhet = SCORECARDS.find((c) => c.id === "sundhet")!;
    expect(scorecardName(sundhet, "en")).toBe("Health");
    expect(scorecardName(sundhet, "sv")).toBe("Sundhet");
    expect(Object.keys(CORE_NAMES_EN)).toEqual(["sundhet", "quality", "dividend"]);
    expect(columnName({ id: "score.dividend", label: "Utdelning" })).toBe("Dividend");
  });

  it("leaves your own scorecards and the other presets alone", () => {
    expect(scorecardName({ id: "custom-x", name: "Sundhet light" }, "en")).toBe("Sundhet light");
    expect(scorecardName({ id: "growth", name: "Tillväxt" }, "en")).toBe("Tillväxt");
  });

  it("spells out Δ 3M for screen readers", () => {
    expect(trendName(91)).toBe("Score change, 3 months");
    expect(trendName(365)).toBe("Score change, 1 year");
  });
});

describe("the shared range picker", () => {
  it("marks the chosen period with aria-pressed and keeps the casing", () => {
    const html = renderToStaticMarkup(
      <RangePicker label="Price chart period" options={[{ label: "6M", value: "6mo" }, { label: "1Y", value: "1y" }]} value="1y" onChange={() => {}} />,
    );
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Price chart period"');
    expect(html).toMatch(/aria-pressed="false"[^>]*>6M</);
    expect(html).toMatch(/aria-pressed="true"[^>]*>1Y</);
  });
});

describe("the demo catalogue", () => {
  it("finds well-known names and tickers", () => {
    expect(searchCatalogue("Tes")[0]).toEqual({ symbol: "TSLA", name: "Tesla, Inc.", exchange: "NASDAQ" });
    expect(searchCatalogue("Volvo")[0].symbol).toBe("VOLV-B.ST");
    expect(searchCatalogue("ASML")[0].symbol).toBe("ASML.AS");
    expect(searchCatalogue("sand")[0].symbol).toBe("SAND.ST");
  });

  it("finds nothing for unknown text", () => {
    expect(searchCatalogue("qqqzz")).toEqual([]);
    expect(searchCatalogue("  ")).toEqual([]);
  });

  it("has about forty stocks with real exchanges", () => {
    const entries = Object.values(DEMO_CATALOGUE);
    expect(entries.length).toBeGreaterThanOrEqual(35);
    expect(entries.every((s) => s.exchange !== "DEMO")).toBe(true);
  });

  it("gives market caps of the right order of magnitude", async () => {
    const [hm, aapl, nokia] = await mockProvider.getQuotes(["HM-B.ST", "AAPL", "NOKIA.HE"]);
    expect(hm.marketCap).toBeGreaterThan(150e9);
    expect(hm.marketCap).toBeLessThan(400e9); // SEK, not a trillion
    expect(aapl.marketCap).toBeGreaterThan(2e12);
    expect(nokia.marketCap).toBeLessThan(60e9);
    const [unknown] = await mockProvider.getQuotes(["ZZZZ"]);
    expect(unknown.marketCap).toBeLessThan(100e9);
  });
});
