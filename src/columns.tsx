// Every table column the user can show or hide, in display order.
import { criterionName, scorecardName, type MetricLang } from "./metricNames";
// "standard" columns come first; everything in "extra" sits to the right of a divider.
import type { ReactNode } from "react";
import { MANUAL_LEVELS, METRIC_BY_KEY, metricValue, rate, type ManualKey, type MetricKey, type MetricSource, type Rating } from "../shared/metrics";
import { isImportSource } from "../shared/importMerge";
import { CORE_SCORECARD_IDS, SCORECARDS, paysDividend, score, scoreBand, skipsCard, treble, type ScoreOptions, type Scorecard } from "../shared/scoring";
import type { FundamentalKey, StockMeta, WatchlistRow } from "../shared/types";
import { HorseIcon, investmentRank } from "./components/HorseIcon";
import { coversPeriod, explainChange, snapshotBefore, treblePeriods, type Snapshot, type TreblePeriod } from "../shared/scoreHistory";
import { fmtBig, fmtNum, fmtPct, sameCurrency, toBase, tone } from "./format";

export interface Ctx {
  baseCurrency: string;
  stocks?: Record<string, StockMeta>;
  trafficLights: boolean;
  /** Smooth or stepped tiers, and the minimum coverage. */
  scoring: ScoreOptions;
  /** Every scorecard available: presets, then the user's own. */
  scorecards: Scorecard[];
  /** The open list's scorecard lens; the score-change column follows it. */
  lensId?: string;
  /** Key-figure snapshots per symbol, for the score-change column. Undefined while loading. */
  snapshots?: Record<string, Snapshot[]>;
  /** Period of the score-change column, in days. */
  trendDays: number;
  /** Language for key figure names; part of the context so the table re-renders when it changes. */
  metricLang?: MetricLang;
}

export interface ColumnDef {
  id: string;
  label: string;
  /** Tooltip, ideally with the Swedish term. */
  title?: string;
  tier: "standard" | "extra";
  section: string;
  defaultOn: boolean;
  value: (r: WatchlistRow, ctx: Ctx) => number | string | null;
  render?: (r: WatchlistRow, ctx: Ctx) => ReactNode;
  /** False for rows where the column does not apply (a dividend score for a company that pays none), so they don't count as missing data. */
  applies?: (r: WatchlistRow, ctx: Ctx) => boolean;
  align?: "left";
  /** Header text that depends on settings (e.g. "Δ 3M · Sundhet"); falls back to label. */
  header?: (ctx: Ctx) => string;
  /** What a screen reader says for a header that is a symbol ("Δ 3M" → "Score change, 3 months"). */
  srHeader?: (ctx: Ctx) => string;
  /** First click sorts ascending (e.g. Golden horse first). */
  ascFirst?: boolean;
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const metaOf = (r: WatchlistRow, ctx: Ctx) => ctx.stocks?.[r.quote.symbol.toUpperCase()];
export const sourceOf = (r: WatchlistRow, ctx: Ctx) => ({ fundamentals: r.fundamentals, metrics: r.metrics, meta: metaOf(r, ctx) });

/** A company no provider has a price for, shown on its imported key figures (the price is null after JSON). */
export const hasNoPrice = (r: WatchlistRow): boolean => !r.error && !Number.isFinite(r.quote.price);

/** What each traffic light says, for its tooltip and screen readers: the colour is never the only cue. */
export const LIGHT_TEXT: Record<Rating, string> = {
  good: "in the green range",
  ok: "in the yellow range",
  bad: "in the red range",
};

/**
 * Traffic light like the spreadsheet's icon sets, with a shape per state so it
 * reads without colour: a circle for green, a diamond for yellow, a square for red.
 */
export function Light({ rating }: { rating: Rating | null }) {
  if (!rating) return null;
  return <span className={`tl tl-${rating}`} role="img" aria-label={LIGHT_TEXT[rating]} title={LIGHT_TEXT[rating]} />;
}

const SIGNED = /Growth$|Cagr\d+y$/;

/** Formats a metric value by its unit. */
export function formatMetric(key: MetricKey, v: number | null): string {
  if (v == null) return "–";
  const def = METRIC_BY_KEY.get(key);
  switch (def?.unit) {
    case "pct":
      return SIGNED.test(key) ? fmtPct(v) : fmtPct(v).replace("+", "");
    case "x":
      return fmtNum(v, key === "beta" || key === "peg" || key === "quickRatio" || key === "debtToEquity" || key === "sharpe" ? 2 : 1);
    case "years":
      return `${Math.round(v)} yrs`;
    case "level":
      return MANUAL_LEVELS[key.slice(7) as ManualKey]?.[v] ?? String(v);
    case "amount":
      return Math.abs(v) >= 1e6 ? fmtBig(v) : fmtNum(v);
    default:
      return fmtNum(v);
  }
}

/** Where a key figure came from ("yahoo", "import: file.csv (2026-11-13)"), or undefined for computed metrics. */
export const sourceOfValue = (r: WatchlistRow, key: MetricKey) => r.sources?.[key as FundamentalKey];

/** Small marker for a value imported from a file; the tooltip names the file and date. */
export function ImportedMark({ src }: { src?: string }) {
  if (!isImportSource(src)) return null;
  return (
    <span className="imp-mark" title={`Imported – ${src}`} aria-label="imported">
      i
    </span>
  );
}

/** A metric value with its traffic light, marked when it was imported from a file. */
export function MetricCell({ k, v, lights, src }: { k: MetricKey; v: number | null; lights: boolean; src?: string }) {
  const cls = SIGNED.test(k) ? tone(v) : "";
  return (
    <span className="metric">
      {lights && <Light rating={rate(k, v)} />}
      <span className={cls}>{formatMetric(k, v)}</span>
      {v != null && <ImportedMark src={src} />}
    </span>
  );
}

const metricCol = (key: MetricKey, section: string, opts: Partial<ColumnDef> = {}): ColumnDef => {
  const def = METRIC_BY_KEY.get(key);
  return {
    id: key,
    label: def?.label ?? key,
    title: [def?.sv, def?.description].filter(Boolean).join(" – "),
    tier: "extra",
    section,
    defaultOn: false,
    value: (r, ctx) => metricValue(sourceOf(r, ctx), key),
    render: (r, ctx) => <MetricCell k={key} v={metricValue(sourceOf(r, ctx), key)} lights={ctx.trafficLights} src={sourceOfValue(r, key)} />,
    ...opts,
  };
};

/**
 * Yield and payout for a company that pays no dividend are not 0.0 %: there is
 * nothing to measure. The same rule as the "no div." badge (paysDividend):
 * those cells show "–", sort last and are left out of the column's coverage.
 */
const dividendCol = (key: "dividendYield" | "payoutRatio"): ColumnDef => {
  const base = metricCol(key, "Key Metrics", { defaultOn: true });
  const pays = (r: WatchlistRow, ctx: Ctx) => paysDividend(sourceOf(r, ctx));
  return {
    ...base,
    value: (r, ctx) => (pays(r, ctx) ? base.value(r, ctx) : null),
    render: (r, ctx) => (pays(r, ctx) ? base.render!(r, ctx) : <span className="muted" title="Pays no dividend">–</span>),
    applies: pays,
  };
};

const returnCol = (id: string, label: string, key: "ret1m" | "ret3m" | "ret6m" | "ret1y" | "retYtd", opts: Partial<ColumnDef> = {}): ColumnDef => ({
  id,
  label,
  tier: "standard",
  section: "Returns",
  defaultOn: true,
  value: (r) => num(r.metrics[key]),
  render: (r) => <span className={tone(num(r.metrics[key]))}>{fmtPct(num(r.metrics[key]))}</span>,
  ...opts,
});

const pctOf = (share: number) => `${Math.round(share * 100)} %`;

/**
 * Thin bar under a score showing how much of the scorecard had data. Hidden
 * at full coverage, so it only shows up when a score leans on part of the card.
 */
function CoverageBar({ coverage }: { coverage: number }) {
  if (coverage >= 0.999) return null;
  return (
    <span className="cov-bar" aria-hidden="true">
      <i style={{ width: `${Math.round(coverage * 100)}%` }} />
    </span>
  );
}

const listNames = (names: string[]) => (names.length > 5 ? `${names.slice(0, 5).join(", ")} and ${names.length - 5} more` : names.join(", "));

/** Names of the criteria that had no data, and of own assessments not made yet, for a tooltip. */
const missingNames = (s: ReturnType<typeof score>) => {
  const missing = s.details.filter((d) => d.value == null && !s.unassessed.includes(d)).map((d) => criterionName(d.criterion));
  const open = s.unassessed.map((d) => criterionName(d.criterion));
  return (
    (missing.length ? ` Missing: ${listNames(missing)}.` : "") +
    (open.length ? ` Not yet assessed by you (left out, add on the stock page): ${listNames(open)}.` : "")
  );
};

/** Why a dividend scorecard is greyed out for a company that pays none. */
export const SKIPPED_TITLE = "Pays no dividend, so the dividend scorecard is left out. The treble is judged on the other core scorecards.";

/** Score badge: 0–100, coloured by band, with a coverage bar when data is missing. Greyed out when too little data backs the score. */
export function ScoreBadge({ card, r, ctx }: { card: Scorecard; r: WatchlistRow; ctx: Ctx }) {
  const source = sourceOf(r, ctx);
  if (skipsCard(card, source)) {
    return (
      <span className="score skipped" title={`${scorecardName(card)}: ${SKIPPED_TITLE}`}>
        <span className="badge-score sb-skip">no div.</span>
      </span>
    );
  }
  const s = score(card, source, ctx.scoring);
  if (s.rawPct == null) return <span className="muted">–</span>;
  if (!s.sufficient) {
    return (
      <span
        className="score thin"
        title={`${scorecardName(card)}: too little data for a score. ${s.covered} of ${s.total} metrics had data, covering ${pctOf(s.coverage)} of the points (${pctOf(ctx.scoring.minCoverage ?? 0.6)} needed). On those metrics it would be ${s.rawPct}.${missingNames(s)}`}
      >
        <span className="badge-score sb-none">–</span>
        <CoverageBar coverage={s.coverage} />
      </span>
    );
  }
  return (
    <span
      className="score"
      title={`${scorecardName(card)}: ${s.points} of ${s.max} possible points. Coverage ${pctOf(s.coverage)}: ${s.covered} of ${s.total} metrics had data.${missingNames(s)}`}
    >
      <span className={`badge-score sb-${scoreBand(s.pct)}`}>{s.pct}</span>
      <CoverageBar coverage={s.coverage} />
    </span>
  );
}

/** The core scorecards as the user has them (presets may carry their own weights). */
export const coreCards = (ctx: Ctx): Scorecard[] =>
  CORE_SCORECARD_IDS.flatMap((id) => ctx.scorecards.find((c) => c.id === id) ?? []);

/** Green on all three core scorecards, each with enough data. */
export const isTreble = (r: WatchlistRow, ctx: Ctx): boolean => !r.error && trebleOf(sourceOf(r, ctx), ctx);

/** The treble test on any set of figures, e.g. a saved snapshot. */
export const trebleOf = (source: MetricSource, ctx: Ctx): boolean => treble(coreCards(ctx), source, ctx.scoring);

/** When a row was a treble, from its saved snapshots (empty until history loads). */
export const treblePeriodsOf = (r: WatchlistRow, ctx: Ctx): TreblePeriod[] =>
  treblePeriods(ctx.snapshots?.[r.quote.symbol] ?? [], (src) => trebleOf(src, ctx), metaOf(r, ctx));

/** "12 Nov" */
export const shortDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** "12 Nov 2026" */
export const longDate = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Names of the core scorecards for a sentence: "Health, Quality & valuation and Dividend" (Swedish with the switch on SV). */
export const coreNames = (ctx: Ctx, cards = coreCards(ctx)): string => {
  const names = cards.map((c) => scorecardName(c));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
};

const scoreCol = (card: Scorecard, defaultOn: boolean): ColumnDef => ({
  id: `score.${card.id}`,
  label: card.name,
  header: () => scorecardName(card),
  title: `${card.description} (${card.origin}). 0–100 = points relative to the points possible on the metrics that had data; the bar underneath shows how much of the scorecard had data (none at full coverage). No score is shown when coverage is too low. Press ? for a legend.`,
  tier: "extra",
  section: "Scores",
  defaultOn,
  value: (r, ctx) => (skipsCard(card, sourceOf(r, ctx)) ? null : score(card, sourceOf(r, ctx), ctx.scoring).pct),
  render: (r, ctx) => <ScoreBadge card={card} r={r} ctx={ctx} />,
  applies: (r, ctx) => !skipsCard(card, sourceOf(r, ctx)),
});

const infoCol = (id: "sector" | "niche" | "country", label: string, sv: string): ColumnDef => ({
  id: `info.${id}`,
  label,
  title: `Swedish: ${sv}`,
  tier: "extra",
  section: "Company info",
  defaultOn: false,
  align: "left",
  value: (r, ctx) => metaOf(r, ctx)?.[id] ?? null,
  render: (r, ctx) => <span className="info-text">{metaOf(r, ctx)?.[id] ?? "–"}</span>,
});

export const TREND_COL = "trend";
export const TREND_CHOICES = [
  [30, "1M"],
  [91, "3M"],
  [182, "6M"],
  [365, "1Y"],
] as const;
export const trendLabel = (days: number) => TREND_CHOICES.find(([d]) => d === days)?.[1] ?? `${days}d`;
const TREND_LONG: Record<number, string> = { 30: "1 month", 91: "3 months", 182: "6 months", 365: "1 year" };
/** "Score change, 3 months": the spoken and tooltip form of "Δ 3M". */
export const trendName = (days: number) => `Score change, ${TREND_LONG[days] ?? `${days} days`}`;

/** The scorecard the change column follows: the list's lens, else Sundhet. */
const trendCard = (ctx: Ctx) => ctx.scorecards.find((c) => c.id === ctx.lensId) ?? ctx.scorecards[0];

/** How the lens score moved over the chosen period, from the stored key figures; null until they reach back that far. */
function trendOf(r: WatchlistRow, ctx: Ctx) {
  const snaps = ctx.snapshots?.[r.quote.symbol];
  if (!snaps || !coversPeriod(snaps, ctx.trendDays)) return null;
  const i = snapshotBefore(snaps, ctx.trendDays);
  if (i < 0 || i === snaps.length - 1) return null;
  const card = trendCard(ctx);
  const change = explainChange(card, snaps[i], snaps[snaps.length - 1], metaOf(r, ctx), ctx.scoring);
  if (change.from.pct == null || change.to.pct == null) return null;
  return { delta: change.to.pct - change.from.pct, change, card };
}

/** Why a row has no score change. */
function noTrendText(r: WatchlistRow, ctx: Ctx): string {
  if (r.error || hasNoPrice(r)) return "No price, so no score history is saved";
  if (!ctx.snapshots) return "Loading history…";
  const snaps = ctx.snapshots[r.quote.symbol];
  if (!snaps?.length) return "No history yet";
  const period = TREND_LONG[ctx.trendDays] ?? `${ctx.trendDays} days`;
  return coversPeriod(snaps, ctx.trendDays)
    ? `Too little data for a score now or ${period} ago`
    : `History since ${longDate(snaps[0].d)}: a change over ${period} can't be shown yet`;
}

const trendCol: ColumnDef = {
  id: TREND_COL,
  label: "Score change",
  header: (ctx) => `Δ ${trendLabel(ctx.trendDays)}`,
  srHeader: (ctx) => trendName(ctx.trendDays),
  title:
    "Δ = change. How the list's scorecard (or Health) has moved over the period set in Columns, scored from the key figures saved each day the list loads. Hover a value for what moved it.",
  tier: "extra",
  section: "Scores",
  defaultOn: true,
  value: (r, ctx) => trendOf(r, ctx)?.delta ?? null,
  render: (r, ctx) => {
    const t = trendOf(r, ctx);
    if (!t) return <span className="muted" title={noTrendText(r, ctx)}>–</span>;
    const top = t.change.changes
      .filter((c) => Math.abs(c.effect) >= 0.5)
      .slice(0, 3)
      .map((c) => `${criterionName(c.criterion)}: ${formatMetric(c.criterion.metric, c.from)} → ${formatMetric(c.criterion.metric, c.to)}`);
    const tip = `${scorecardName(t.card)}, since ${longDate(t.change.from.d)}: ${t.change.from.pct} → ${t.change.to.pct}${top.length ? "\n" + top.join("\n") : ""}`;
    return (
      <span className={`trend-cell ${t.delta > 0 ? "pos" : t.delta < 0 ? "neg" : "muted"}`} title={tip}>
        {t.delta > 0 ? "▲ +" : t.delta < 0 ? "▼ −" : "± "}
        {Math.abs(t.delta)}
      </span>
    );
  },
};

const DEFAULT_SCORES = new Set<string>(CORE_SCORECARD_IDS);

const BEFORE_SCORES: ColumnDef[] = [
  // ---- standard ----
  {
    id: "price",
    label: "Price",
    tier: "standard",
    section: "Price",
    defaultOn: true,
    title: "Price in the listing currency, with the base-currency value below",
    value: (r) => num(r.quote.price),
    render: (r, { baseCurrency }) => {
      const base = toBase(r.quote.price, r.fx);
      return (
        <div className="dual">
          <span>
            {fmtNum(r.quote.price)} <small>{r.quote.currency}</small>
          </span>
          {!sameCurrency(r.quote.currency, baseCurrency) && base != null && (
            <small>
              ≈ {fmtNum(base)} {baseCurrency}
            </small>
          )}
        </div>
      );
    },
  },
  {
    id: "day",
    label: "Day",
    tier: "standard",
    section: "Price",
    defaultOn: false,
    title: "Change today",
    value: (r) => num(r.quote.changePct),
    render: (r) => <span className={tone(num(r.quote.changePct))}>{fmtPct(num(r.quote.changePct))}</span>,
  },
  returnCol("ret1m", "1M", "ret1m", { title: "Return, last 21 trading days", defaultOn: false }),
  returnCol("ret3m", "3M", "ret3m"),
  returnCol("ret6m", "6M", "ret6m", { defaultOn: false }),
  returnCol("ret1y", "1Y", "ret1y", { defaultOn: false }),
  returnCol("ytd", "YTD", "retYtd", { title: "Year to date" }),
  metricCol("volatility", "Risk & technicals", { tier: "standard", defaultOn: false }),
  {
    id: "maxdd",
    label: "Max DD",
    tier: "standard",
    section: "Risk & technicals",
    defaultOn: false,
    title: "Max drawdown, 1 year",
    value: (r) => num(r.metrics.maxDrawdown),
    render: (r) => <span className={tone(num(r.metrics.maxDrawdown))}>{fmtPct(num(r.metrics.maxDrawdown))}</span>,
  },
  {
    id: "fromHigh",
    label: "vs 52w high",
    tier: "standard",
    section: "Risk & technicals",
    defaultOn: false,
    value: (r) => num(r.metrics.fromHigh),
    render: (r) => <span className={tone(num(r.metrics.fromHigh))}>{fmtPct(num(r.metrics.fromHigh))}</span>,
  },
  {
    id: "vsSma200",
    label: "vs SMA200",
    tier: "standard",
    section: "Risk & technicals",
    defaultOn: false,
    title: "Price vs 200-day moving average",
    value: (r) => num(r.metrics.vsSma200),
    render: (r) => <span className={tone(num(r.metrics.vsSma200))}>{fmtPct(num(r.metrics.vsSma200))}</span>,
  },
  {
    id: "rsi",
    label: "RSI",
    tier: "standard",
    section: "Risk & technicals",
    defaultOn: false,
    title: "RSI(14): >70 overbought, <30 oversold",
    value: (r) => num(r.metrics.rsi14),
    render: (r) => {
      const v = num(r.metrics.rsi14);
      return <span className={v == null ? "" : v > 70 ? "neg" : v < 30 ? "pos" : ""}>{fmtNum(v, 0)}</span>;
    },
  },
  metricCol("sharpe", "Risk & technicals", { tier: "standard" }),

];

const AFTER_SCORES: ColumnDef[] = [
  trendCol,

  // Key Metrics (Allmän snurra) + dividend basics
  metricCol("profitMargin", "Key Metrics"),
  metricCol("pe", "Key Metrics", { defaultOn: true }),
  metricCol("pb", "Key Metrics"),
  metricCol("peg", "Key Metrics"),
  metricCol("roe", "Key Metrics"),
  metricCol("fcfMargin", "Key Metrics"),
  metricCol("debtToEquity", "Key Metrics"),
  dividendCol("dividendYield"),
  dividendCol("payoutRatio"),
  metricCol("epsGrowth", "Key Metrics"),
  metricCol("revenueGrowth", "Key Metrics"),

  metricCol("dividendPerShare", "Dividends"),
  metricCol("dividendGrowth", "Dividends"),
  metricCol("dividendCagr3y", "Dividends"),
  metricCol("dividendCagr5y", "Dividends"),
  metricCol("dividendCagr10y", "Dividends"),
  metricCol("dividendYearsPaid", "Dividends"),
  metricCol("dividendYearsNoCut", "Dividends"),
  metricCol("dividendYearsRaised", "Dividends"),

  metricCol("forwardPe", "Valuation"),
  metricCol("ps", "Valuation"),
  metricCol("evEbit", "Valuation"),
  metricCol("evEbitda", "Valuation"),
  metricCol("fcfYield", "Valuation"),
  metricCol("eps", "Valuation"),
  {
    id: "mktcap",
    label: "Mkt cap",
    tier: "extra",
    section: "Valuation",
    defaultOn: false,
    title: "Market cap (börsvärde), converted to the base currency so it can be compared and sorted; original below",
    value: (r) => toBase(r.fundamentals.marketCap, r.fx),
    render: (r, { baseCurrency }) => {
      const cap = r.fundamentals.marketCap;
      const base = toBase(cap, r.fx);
      return (
        <div className="dual">
          <span>{base != null ? fmtBig(base) : fmtBig(cap)}</span>
          {r.quote.currency && !sameCurrency(r.quote.currency, baseCurrency) && cap != null && (
            <small>
              {fmtBig(cap)} {r.quote.currency}
            </small>
          )}
        </div>
      );
    },
  },

  metricCol("roa", "Profitability"),
  metricCol("roic", "Profitability"),
  metricCol("operatingMargin", "Profitability"),
  metricCol("ebitdaMargin", "Profitability"),

  metricCol("quickRatio", "Balance sheet & risk"),
  metricCol("equityRatio", "Balance sheet & risk"),
  metricCol("netDebtEbitda", "Balance sheet & risk"),
  metricCol("beta", "Balance sheet & risk"),

  metricCol("revenueCagr3y", "Growth"),
  metricCol("revenueCagr5y", "Growth"),
  metricCol("revenueCagr10y", "Growth"),
  metricCol("earningsGrowth", "Growth"),
  metricCol("earningsCagr3y", "Growth"),
  metricCol("earningsCagr5y", "Growth"),
  metricCol("earningsCagr10y", "Growth"),
  metricCol("epsCagr3y", "Growth"),
  metricCol("epsCagr5y", "Growth"),
  metricCol("epsCagr10y", "Growth"),
  metricCol("ebitdaGrowth", "Growth"),
  metricCol("ebitdaCagr3y", "Growth"),
  metricCol("ebitdaCagr5y", "Growth"),
  metricCol("ebitdaCagr10y", "Growth"),
  metricCol("operatingIncomeGrowth", "Growth"),

  ...(Object.keys(MANUAL_LEVELS) as ManualKey[]).map((k) => metricCol(`manual.${k}`, "Own assessments")),

  {
    id: "info.investmentType",
    label: "Type",
    title: "Investeringstyp (Golden horse, Silver horse …). Sorts Golden → Silver → Bronze → Lucky → Stupid → Nostalgic.",
    tier: "extra",
    section: "Company info",
    defaultOn: false,
    align: "left",
    ascFirst: true,
    value: (r, ctx) => investmentRank(metaOf(r, ctx)?.investmentType),
    render: (r, ctx) => {
      const t = metaOf(r, ctx)?.investmentType;
      return t ? (
        <span className="type-label">
          <HorseIcon type={t} size={16} />
          <span className="info-text">{t}</span>
        </span>
      ) : (
        <span className="muted">–</span>
      );
    },
  },
  infoCol("sector", "Sector", "Industri/Sektor"),
  infoCol("niche", "Niche", "Nisch/Bransch"),
  infoCol("country", "Country", "Land"),
];

/** The column registry for a set of custom scorecards; the result is cached per array. */
const registryCache = new WeakMap<Scorecard[], ColumnDef[]>();
const presetColumns = SCORECARDS.map((c) => scoreCol(c, DEFAULT_SCORES.has(c.id)));
export function columnsFor(custom?: Scorecard[]): ColumnDef[] {
  if (!custom?.length) return COLUMNS;
  let cols = registryCache.get(custom);
  if (!cols) {
    cols = [...BEFORE_SCORES, ...presetColumns, ...custom.map((c) => scoreCol(c, false)), ...AFTER_SCORES];
    registryCache.set(custom, cols);
  }
  return cols;
}

/** Custom scorecards in a scorecard list (everything after the presets). */
export const customOf = (cards: Scorecard[] | undefined) => cards?.filter((c) => !SCORECARD_IDS.has(c.id));
const SCORECARD_IDS = new Set(SCORECARDS.map((c) => c.id));

export const COLUMNS: ColumnDef[] = [...BEFORE_SCORES, ...presetColumns, ...AFTER_SCORES];

export const DEFAULT_COLUMNS = COLUMNS.filter((c) => c.defaultOn).map((c) => c.id);

/** Old column ids from earlier versions → current ids. */
const RENAMED: Record<string, string> = {
  vol: "volatility",
  divYield: "dividendYield",
  payout: "payoutRatio",
  dps: "dividendPerShare",
  fwdPe: "forwardPe",
  margin: "profitMargin",
  growth: "revenueGrowth",
  ndEbitda: "netDebtEbitda",
};

const byIdCache = new WeakMap<ColumnDef[], Map<string, ColumnDef>>();
function byId(cols: ColumnDef[]) {
  let m = byIdCache.get(cols);
  if (!m) byIdCache.set(cols, (m = new Map(cols.map((c) => [c.id, c]))));
  return m;
}

export const normaliseColumnIds = (ids: string[] | undefined) => (ids ? [...new Set(ids.map((id) => RENAMED[id] ?? id))] : undefined);

/** Visible columns in the saved order (unknown ids are ignored). */
export function visibleColumns(ids: string[] | undefined, custom?: Scorecard[]): ColumnDef[] {
  const map = byId(columnsFor(custom));
  return (normaliseColumnIds(ids) ?? DEFAULT_COLUMNS).map((id) => map.get(id)).filter((c): c is ColumnDef => !!c);
}

/** Adds a column where it belongs by default: after the nearest visible column that precedes it in the registry. */
export function insertColumn(order: string[], id: string, custom?: Scorecard[]): string[] {
  if (order.includes(id)) return order;
  const cols = columnsFor(custom);
  const at = cols.findIndex((c) => c.id === id);
  for (let i = at - 1; i >= 0; i--) {
    const j = order.indexOf(cols[i].id);
    if (j >= 0) return [...order.slice(0, j + 1), id, ...order.slice(j + 1)];
  }
  return [id, ...order];
}

/** Moves a column next to another one (before or after it). */
export function moveColumn(order: string[], id: string, targetId: string | null, after: boolean): string[] {
  if (id === targetId) return order;
  const rest = order.filter((x) => x !== id);
  const j = targetId == null ? -1 : rest.indexOf(targetId);
  const at = targetId == null ? 0 : j < 0 ? rest.length : j + (after ? 1 : 0);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** Share of the rows (0–1) that have a value in a column; rows that failed to load count as missing. */
export function columnCoverage(col: ColumnDef, rows: WatchlistRow[], ctx: Ctx): number | null {
  const relevant = rows.filter((r) => !col.applies || col.applies(r, ctx));
  if (!relevant.length) return null;
  return relevant.filter((r) => !r.error && col.value(r, ctx) != null).length / relevant.length;
}
