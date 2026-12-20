import { useEffect, useRef } from "react";
import { BANDS } from "../../shared/scoring";
import { coreCards, coreNames, trendLabel, trendName, type Ctx } from "../columns";
import { TrebleIcon } from "./WatchlistTable";

/**
 * What the marks in the table mean. The same explanations live in hover
 * tooltips, which a phone never shows, so this is the one place that works
 * everywhere. Opened with the "?" button or the ? key.
 */
export function Legend({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const minCoverage = Math.round((ctx.scoring.minCoverage ?? 0.6) * 100);
  const withoutDividend = coreCards(ctx).filter((c) => c.id !== "dividend");

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest(".legend-toggle")) onClose();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [onClose]);

  return (
    <div className="legend" role="dialog" aria-modal="true" aria-label="What the marks mean" tabIndex={-1} ref={ref}>
      <div className="legend-head">
        <strong>What the marks mean</strong>
        <button className="legend-close" onClick={onClose} aria-label="Close the legend">
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <dl>
        <dt>
          <span className="treble-mark">
            <TrebleIcon size={16} />
          </span>
        </dt>
        <dd>
          <strong>Treble:</strong> green on {coreNames(ctx)}, each with enough data. A company that pays no dividend is judged on{" "}
          {coreNames(ctx, withoutDividend)} alone. A starting point for a closer look, not a buy signal.
        </dd>

        <dt className="legend-badges">
          <span className="badge-score sb-good">80</span>
          <span className="badge-score sb-ok">50</span>
          <span className="badge-score sb-bad">20</span>
        </dt>
        <dd>
          <strong>Score, 0–100:</strong> green from {BANDS.good}, yellow from {BANDS.ok}, red below. Counted on the metrics that had data.
        </dd>

        <dt>
          <span className="score">
            <span className="badge-score sb-good">72</span>
            <span className="cov-bar">
              <i style={{ width: "70%" }} />
            </span>
          </span>
        </dt>
        <dd>
          <strong>Coverage bar:</strong> how much of the scorecard had data. No bar means all of it.
        </dd>

        <dt>
          <span className="score thin">
            <span className="badge-score sb-none">–</span>
            <span className="cov-bar">
              <i style={{ width: "35%" }} />
            </span>
          </span>
        </dt>
        <dd>
          <strong>Too little data:</strong> under {minCoverage} % of the scorecard had data, so no score is shown and it never counts as green.
        </dd>

        <dt>
          <span className="badge-score sb-skip">no div.</span>
        </dt>
        <dd>
          <strong>No dividend:</strong> the company pays none, so the dividend scorecard is left out instead of counting as red.
        </dd>

        <dt className="legend-lights">
          <span className="tl tl-good" />
          <span className="tl tl-ok" />
          <span className="tl tl-bad" />
        </dt>
        <dd>
          <strong>Traffic lights</strong> in front of a key figure such as P/E, yield or payout: a green circle when the figure is in the good range, a
          yellow diamond in between, a red square when it is weak. Each key figure has its own limits. Turn the lights off under Columns.
        </dd>

        <dt>
          <span className="legend-word">Δ {trendLabel(ctx.trendDays)}</span>
        </dt>
        <dd>
          <strong>{trendName(ctx.trendDays)}:</strong> how far the list’s scorecard has moved over the period, ▲ up or ▼ down, worked out from the key figures saved
          each day the list loads. Pick the period under Columns.
        </dd>

        <dt>
          <span className="legend-word">Trend</span>
        </dt>
        <dd>
          <strong>Your own assessments</strong> (sector and industry trend) count only once you fill them in under My notes on the stock page. Until then
          they are left out, not counted as missing.
        </dd>
      </dl>

      <section className="legend-section">
        <h3>Working with the table</h3>
        <ul>
          <li className="mouse-hint">Click a row to open the stock.</li>
          <li className="mouse-hint">Drag a column header to move the column.</li>
          <li className="mouse-hint">Scroll on the header row to move sideways.</li>
          <li className="touch-hint">Tap a row to open the stock.</li>
          <li className="touch-hint">Swipe the table for more columns.</li>
          <li>Type in the search field to filter the list. Stocks that are not in it are offered under “Add to this list”.</li>
        </ul>
      </section>

      <section className="legend-section legend-keys">
        <h3>Keyboard</h3>
        <ul>
          <li>
            <kbd>/</kbd> goes to the search field, <kbd>Esc</kbd> clears it, a second <kbd>Esc</kbd> leaves it.
          </li>
          <li>
            <kbd>↑</kbd> <kbd>↓</kbd> move through the rows, <kbd>Enter</kbd> opens the highlighted stock.
          </li>
          <li>
            In the search field, <kbd>↓</kbd> and <kbd>Enter</kbd> add a suggested stock. <kbd>Enter</kbd> alone adds nothing.
          </li>
          <li>
            <kbd>?</kbd> opens or closes this.
          </li>
        </ul>
      </section>

      <p className="muted small">On a computer, hover a score for the details behind it.</p>
    </div>
  );
}
