import { useEffect, useState, type ReactNode } from "react";
import { columnName, scorecardName } from "../metricNames";
import { paysDividend, scoreBand, score, skipsCard } from "../../shared/scoring";
import type { Candle, HistoryRange, StockMeta, WatchlistRow } from "../../shared/types";
import type { TreblePeriod } from "../../shared/scoreHistory";
import { api } from "../api";
import { COLUMNS, SKIPPED_TITLE, TREND_COL, coreCards, coreNames, hasNoPrice, isTreble, metaOf, shortDate, sourceOf, treblePeriodsOf, type Ctx } from "../columns";
import { fmtBig, fmtNum, fmtPct, sameCurrency, toBase, tone } from "../format";
import { HorseIcon } from "./HorseIcon";
import { PriceChart } from "./PriceChart";
import { RangePicker, type RangeOption } from "./RangePicker";
import { ScorePanel } from "./ScorePanel";
import { StockInfo } from "./StockInfo";
import { TrebleIcon } from "./WatchlistTable";
import { WhyPanel } from "./WhyPanel";

/** Price chart periods, written like every other period in the app. */
export const PRICE_RANGES: RangeOption<HistoryRange>[] = [
  { label: "6M", value: "6mo" },
  { label: "1Y", value: "1y" },
  { label: "2Y", value: "2y" },
  { label: "5Y", value: "5y" },
];
type Tab = "overview" | "scores" | "info";

interface Props {
  row: WatchlistRow;
  ctx: Ctx;
  listName: string;
  /** The other stocks in the list, for the "why" comparison. */
  peers: WatchlistRow[];
  /** The list's scorecard lens, explained first. */
  lensId?: string;
  prev?: string;
  next?: string;
  onBack: () => void;
  onNavigate: (symbol: string) => void;
  onMeta: (patch: Partial<StockMeta>) => void;
  onAssess: (key: string, value: number | null) => void;
}

/** Full-page view of one stock. Breadcrumb "List › Stock"; the list name leads back. */
export function DetailPanel({ row, ctx, listName, peers, lensId, prev, next, onBack, onNavigate, onMeta, onAssess }: Props) {
  const { quote: q, metrics: m, fx, fundamentals: f } = row;
  const { baseCurrency } = ctx;
  const meta = metaOf(row, ctx);
  const [range, setRange] = useState<HistoryRange>("1y");
  const [tab, setTab] = useState<Tab>("overview");
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let alive = true;
    setCandles(null);
    setError(undefined);
    api
      .history(q.symbol, range)
      .then((c) => alive && setCandles(c))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [q.symbol, range]);

  // Esc goes back; ←/→ step through the list (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") onBack();
      if (e.key === "ArrowLeft" && prev) onNavigate(prev);
      if (e.key === "ArrowRight" && next) onNavigate(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack, onNavigate, prev, next]);

  const foreign = !sameCurrency(q.currency, baseCurrency) && fx != null;
  /** "12,34 USD (≈ 130,80 SEK)" – original first, base currency in brackets. */
  const both = (v: number | undefined, big = false) => {
    const fmt = big ? fmtBig : fmtNum;
    const base = toBase(v, fx);
    return foreign && base != null ? `${fmt(v)} ${q.currency} (≈ ${fmt(base)} ${baseCurrency})` : `${fmt(v)} ${q.currency}`;
  };

  const overview: [string, string, string?][] = [
    ["Day", fmtPct(q.changePct, 2), tone(q.changePct)],
    [
      "52w range",
      `${fmtNum(q.fiftyTwoWeekLow)} – ${fmtNum(q.fiftyTwoWeekHigh)} ${q.currency}` +
        (foreign ? ` (≈ ${fmtNum(toBase(q.fiftyTwoWeekLow, fx))} – ${fmtNum(toBase(q.fiftyTwoWeekHigh, fx))} ${baseCurrency})` : ""),
    ],
    ["SMA50 / SMA200", `${fmtNum(m.sma50)} / ${fmtNum(m.sma200)}`],
    ["Max drawdown (1y)", fmtPct(m.maxDrawdown), tone(m.maxDrawdown)],
    ["RSI(14)", fmtNum(m.rsi14, 0)],
    ["Dividend / share", both(f.dividendPerShare)],
    ["Market cap", both(f.marketCap, true)],
    ...(foreign ? ([[`${q.currency}/${baseCurrency}`, fmtNum(fx, 4)]] as [string, string][]) : []),
  ];

  // Key figures grouped like the column picker, only those with a value.
  const metricCols = COLUMNS.filter(
    (c) => c.id !== "mktcap" && c.id !== TREND_COL && !c.id.startsWith("score.") && !c.id.startsWith("info.") && c.section !== "Own assessments",
  )
    .filter((c) => c.tier === "extra" || c.id === "volatility" || c.id === "sharpe")
    .filter((c) => c.value(row, ctx) != null);
  const sections = [...new Set(metricCols.map((c) => c.section))];

  // The list's lens first, then the core scorecards.
  const lens = ctx.scorecards.find((c) => c.id === lensId);
  /** Figures the list's scorecard (or Sundhet) scores on are marked in the folded groups below. */
  const scored = new Set<string>((lens ?? ctx.scorecards[0])?.criteria.map((c) => c.metric) ?? []);
  const miniCards = [
    ...(lens ? [lens] : []),
    ...coreCards(ctx).filter((c) => c.id !== lens?.id),
  ].slice(0, 4);
  const isTrebleStock = isTreble(row, ctx);
  const periods = treblePeriodsOf(row, ctx);

  return (
    <div className="stock-view">
      <nav className="breadcrumb">
        <button className="crumb-link" onClick={onBack} title="Back to the list (Esc)">
          ← {listName}
        </button>
        <span className="muted"> › {q.symbol}</span>
        <span className="spacer" />
        <button
          className="nav-step"
          disabled={!prev}
          onClick={() => prev && onNavigate(prev)}
          aria-label={prev ? `Previous stock: ${prev}` : "No previous stock: this is the first in the list"}
          title={prev ? `Previous in list: ${prev} (←)` : "First in the list"}
        >
          <span aria-hidden="true">‹</span>
          <span className="nav-sym" aria-hidden="true">{prev ?? "First"}</span>
        </button>
        <button
          className="nav-step"
          disabled={!next}
          onClick={() => next && onNavigate(next)}
          aria-label={next ? `Next stock: ${next}` : "No next stock: this is the last in the list"}
          title={next ? `Next in list: ${next} (→)` : "Last in the list"}
        >
          <span className="nav-sym" aria-hidden="true">{next ?? "Last"}</span>
          <span aria-hidden="true">›</span>
        </button>
      </nav>

      <div className="card detail">
        <div className="detail-head">
          <div>
            <h2>
              <HorseIcon type={meta?.investmentType} size={22} />
              {q.symbol} <span className="muted">{meta?.name ?? q.name}</span>
              {meta?.investmentType && <span className="type-tag">{meta.investmentType}</span>}
            </h2>
            {(meta?.sector || meta?.niche || meta?.country) && (
              <div className="muted small">{[meta?.sector, meta?.niche, meta?.country].filter((x) => x && x !== "-").join(" · ")}</div>
            )}
            {hasNoPrice(row) ? (
              <div className="muted">No price: the data provider has none for this ticker. Key figures and scores come from your imported file.</div>
            ) : (
              <div className="price">
                {fmtNum(q.price)} {q.currency}{" "}
                <span className={tone(q.change)}>
                  {q.change > 0 ? "+" : ""}
                  {fmtNum(q.change)} ({fmtPct(q.changePct, 2)})
                </span>
              </div>
            )}
            {foreign && (
              <div className="muted">
                ≈ {fmtNum(toBase(q.price, fx))} {baseCurrency}
              </div>
            )}
            {q.source && <div className="muted small">Source: {q.source}</div>}
          </div>
          {(isTrebleStock || periods.length > 0) && (
            <div className="treble-block">
              {isTrebleStock && (
                <p className="treble-ribbon" title="A starting point for a closer look, not a buy signal on its own.">
                  <TrebleIcon size={16} />
                  <span>
                    <strong>Treble</strong> · green on{" "}
                    {paysDividend(sourceOf(row, ctx)) ? coreNames(ctx) : `${coreNames(ctx, coreCards(ctx).filter((c) => c.id !== "dividend"))} (no dividend paid)`}
                  </span>
                </p>
              )}
              <TrebleHistory periods={periods} candles={candles} current={isTrebleStock} />
            </div>
          )}
          <div className="mini-scores">
            {miniCards.map((c) => {
              const s = score(c, sourceOf(row, ctx), ctx.scoring);
              const skipped = skipsCard(c, sourceOf(row, ctx));
              return (
                <button
                  key={c.id}
                  className="mini-score"
                  onClick={() => setTab("scores")}
                  title={skipped ? `${scorecardName(c)}: ${SKIPPED_TITLE}` : `${scorecardName(c)}: ${s.covered}/${s.total} metrics`}
                >
                  {skipped ? (
                    <span className="badge-score sb-skip">no div.</span>
                  ) : (
                    <span className={`badge-score sb-${scoreBand(s.pct) ?? "none"}`}>{s.pct ?? "–"}</span>
                  )}
                  <small>{scorecardName(c)}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="tabs-bar" role="tablist">
          {(
            [
              ["overview", "Overview"],
              ["scores", "Scores"],
              ["info", "My notes"],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <>
            <WhyPanel
              key={lens?.id ?? "sundhet"}
              row={row}
              peers={peers}
              ctx={ctx}
              listName={listName}
              initialCard={lens ?? ctx.scorecards[0]}
              onShowAll={() => setTab("scores")}
            />
            <div className="ranges">
              <RangePicker label="Price chart period" options={PRICE_RANGES} value={range} onChange={setRange} />
            </div>
            {error ? <p className={hasNoPrice(row) ? "muted" : "neg"}>{hasNoPrice(row) ? "No price history to chart." : error}</p> : candles ? <PriceChart candles={candles} /> : <div className="chart loading">Loading…</div>}
            <dl className="stats">
              {overview.map(([k, v, cls]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd className={cls}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="figure-groups">
              {sections.map((sec) => {
                const cols = metricCols.filter((c) => c.section === sec);
                const used = cols.filter((c) => scored.has(c.id)).length;
                return (
                  <FigureGroup key={sec} title={sec} summary={`${cols.length} figures${used ? ` · ${used} in the score` : ""}`}>
                    <dl className="stats">
                      {cols.map((c) => (
                        <div key={c.id} title={c.title} className={scored.has(c.id) ? "in-score" : undefined}>
                          <dt>{columnName(c)}</dt>
                          <dd>{c.render ? c.render(row, ctx) : String(c.value(row, ctx))}</dd>
                        </div>
                      ))}
                    </dl>
                  </FigureGroup>
                );
              })}
            </div>
          </>
        )}

        {tab === "scores" && <ScorePanel row={row} ctx={ctx} onAssess={onAssess} />}
        {tab === "info" && <StockInfo
            symbol={q.symbol}
            meta={meta}
            usedTypes={Object.values(ctx.stocks ?? {}).flatMap((m) => (m?.investmentType ? [m.investmentType] : []))}
            onChange={onMeta}
            onAssess={onAssess}
          />}
      </div>
    </div>
  );
}

/** A foldable group of key figures, folded until opened. Whether it is open is remembered per group in this browser. */
function FigureGroup({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const storeKey = `market-screener.figures.${title}`;
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(storeKey);
      return saved === "1";
    } catch {
      return false;
    }
  });
  return (
    <details
      className="figure-group"
      open={open}
      onToggle={(e) => {
        const next = (e.currentTarget as HTMLDetailsElement).open;
        if (next === open) return;
        setOpen(next);
        try {
          localStorage.setItem(storeKey, next ? "1" : "0");
        } catch {
          // Storage can be unavailable (private mode); the group just won't remember.
        }
      }}
    >
      <summary>
        <span className="fg-title">{title}</span>
        <span className="muted">{summary}</span>
      </summary>
      {children}
    </details>
  );
}

/** Close on the first trading day on or after `day`, or null when the chart doesn't reach that far back. */
function closeOn(candles: Candle[], day: string): number | null {
  if (!candles.length || candles[0].time > day) return null;
  return candles.find((c) => c.time >= day)?.close ?? null;
}

/**
 * When this stock was a treble and how the price moved while it was. The
 * record that tells whether trebles are worth a look: it grows from the key
 * figures saved each day, so it starts short.
 */
function TrebleHistory({ periods, candles, current }: { periods: TreblePeriod[]; candles: Candle[] | null; current: boolean }) {
  if (!periods.length) return null;
  const last = candles?.at(-1);
  const items = [...periods].reverse().slice(0, 4).map((p) => {
    const start = candles ? closeOn(candles, p.from) : null;
    const end = p.to == null ? (last?.close ?? null) : candles ? closeOn(candles, p.to) : null;
    // No change to show for a run that began on the last trading day.
    const change = start && end && p.from !== p.to && p.from < (last?.time ?? "") ? ((end - start) / start) * 100 : null;
    return { ...p, change };
  });
  return (
    <ul className="treble-history" aria-label="Treble history">
      {items.map((p) => (
        <li key={p.from}>
          {p.to == null
            ? `${current ? "Treble since" : "Treble from"} ${shortDate(p.from)}`
            : p.to === p.from
              ? `Was a treble on ${shortDate(p.from)}`
              : `Was a treble ${shortDate(p.from)}–${shortDate(p.to)}`}
          {p.change != null && (
            <span className={p.change >= 0 ? "pos" : "neg"} title={p.to == null ? "Price change since it became a treble" : "Price change while it was a treble"}>
              {" "}
              {p.change >= 0 ? "+" : "−"}
              {Math.abs(p.change).toFixed(1)} %
            </span>
          )}
        </li>
      ))}
      {periods.length > 4 && <li className="muted">and {periods.length - 4} earlier</li>}
    </ul>
  );
}
