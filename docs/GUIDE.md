# Market Screener guide

The details behind the [README](../README.md): every feature, the scorecards, importing your own data, data providers and how each metric is calculated.

## All features

- **Sidebar with categories.** Group watchlists into categories, drag lists between categories and drag categories to reorder them. Double-click to rename. Everything is saved on the server in `data/store.json`, with rolling backups in `data/backups/` (at most one per ten minutes, the newest 20) and a copy in the browser for recovery. Two devices can share the lists: if one saves on top of a change it hasn't seen, it gets the other's version and the note *Updated on another device, reloaded* instead of overwriting it. If the server can't be reached when the app opens, it says so and saves nothing. Export/import lists as JSON, or [back up everything](#backing-up-everything) in one file
- **Scorecards.** Nine scoring models (Sundhet with two weight profiles, Kvalitet & värdering, Key Metrics, Utdelning, Utdelningspoäng, Tillväxt, Tillväxt graderad, Egen bedömning) shown as sortable 0–100 columns, with a thin bar under each score when part of the scorecard lacks data (hover it for what is missing). Points are blended smoothly between tiers, and a score is only shown when enough of the scorecard has data. The stock page breaks every score down per criterion: value, tier and points
- **Build your own scorecards.** Duplicate a preset or start fresh, then change criteria, thresholds, points and weights in the browser. A live ranking of the open list shows which stocks move up or down as you edit. Export a scorecard as a JSON file to share it, import someone else's. See [Your own scorecards](#your-own-scorecards)
- **Why this score.** The stock page explains the score against the rest of the list: which criteria lift it above a typical stock in the list and which pull it down, in score points, with the list's median next to each value. "#2 of 6, +9 vs the list average" at a glance
- **Score history.** The figures behind the scores are saved every time a list loads (daily for five weeks, then weekly), so any scorecard, even one you built today, can be scored back in time. The stock page shows the trend for 1M / 3M / 1Y and which figures moved it ("ROIC 22 % → 19 %, −3.9")
- **Rank a list by a scorecard.** Each list can have its own "lens", e.g. *Utdelning* for a dividend list and *Tillväxt* for a growth list. The table sorts by it and leads with its score and a **score change** column (Δ 1M / 3M / 6M / 1Y, set under *Columns*); hover a change to see which figures moved it. The column shows a dash until the saved history covers the whole period; hover it to see since when there is history
- **Light and dark theme.** Follows your system, or pick one with the button in the top right
- **Traffic lights.** Green / yellow / red dots on each key figure, using the spreadsheet's icon-set thresholds (toggle in the column picker)
- **Bring your own data.** Import key figures from a CSV or Excel file, such as an export from Börsdata's screener, to fill the scorecards with 5- and 10-year growth and the rest without an API key. Columns are recognised by name (Swedish and English), you check the converted values in a preview, rows are matched to your stocks by ticker or name, and the mapping is remembered so the next export imports in one click. Imported figures stay on your machine. See [Importing key figures](#importing-key-figures-csv--excel)
- **Own notes and assessments per stock.** Sector, niche, country, free-text notes and 0–3 assessments (outlook, management, insiders, sector trend…) that feed the manual criteria. Stored only in `data/store.json` on your machine
- **Works on your phone.** Watchlists open from a ☰ drawer, list actions sit behind ⋯, the table keeps the symbol (with name and horse) pinned while you swipe through the other columns, and dialogs and the column picker fill the screen
- **Arrange the table your way.** Drag a column header to move it (Symbol and Name are locked and stay in view when you scroll sideways). Long headers wrap. The mouse wheel moves the table sideways when the pointer is on the header row, or anywhere in the table once the page has nothing left to scroll; Shift + wheel always works
- **Data coverage at a glance.** The column picker shows, per column, how many percent of the current list has a value, and a header is flagged when under 60 % of the list has data
- **Column picker.** Choose which columns to show: standard price/return/risk columns, then — right of a divider — extra key figures (dividend yield, payout ratio, dividend/share, P/E, forward P/E, P/S, P/B, EV/EBIT, EV/EBITDA, market cap, ROE, ROIC, profit margin, revenue growth, net debt/EBITDA, beta)
- **Sortable, filterable table.** Price, day change, 1M/3M/1Y/YTD returns, volatility, max drawdown, distance from the 52-week high, price vs SMA200, RSI(14), P/E, dividend yield, payout ratio and market cap
- **Original and SEK side by side.** Price, market cap, dividend per share and 52-week range are shown in the listing currency *and* converted to your base currency (`BASE_CURRENCY`, default SEK). Market cap sorts on the converted value, so it's comparable across markets
- **Stock view.** Its own page with a breadcrumb (`List › Ticker`): click the list name, press Esc or use the browser's back button to return; ← / → steps through the list in the order the table shows it, with its sorting and filters. Candlestick chart (6 mo – 5 y) with SMA50/SMA200 and every key figure available
- **One search field.** Typing filters the list; stocks that match but are not in it are offered under *Add to this list* (click, or ↓ and Enter; Enter alone adds nothing). `/` jumps to it, ↑/↓ and Enter work the table, `?` opens the legend. The watchlist is saved in the browser
- **Pluggable data providers.** Choose Yahoo Finance, Finnhub, Financial Modeling Prep or offline mock data with one env variable
- **Fresh quotes.** Fetched again every 15 minutes while the app is in view, and when you come back to it. The footer shows when, with the date if it was not today
- **Quota-friendly.** A server-side cache (memory and disk) keeps you inside free-tier limits, and API keys never reach the browser
- **Analysis runs locally.** Every metric is computed from daily closes in `shared/analysis.ts`, which has unit tests

## Scorecards

The interface is in English, but the scorecards keep the Swedish names they had in the spreadsheets they come from:

| Name | Meaning | What it scores |
|---|---|---|
| **Sundhet** | Health | Profitability, cash flow, balance sheet, valuation, growth and risk, each weighted 1–3. *Sundhet (AI-vikter)* is the same with an alternative set of weights. |
| **Kvalitet & värdering** | Quality & valuation | Margin, valuation, ROE, cash flow and debt; low yield and payout score highest (the company reinvests). |
| **Key Metrics** | – | Ten key figures, 1–5 points each. |
| **Utdelning** | Dividend | Yield, payout, P/E, margin and 5/10-year earnings and dividend growth. |
| **Utdelningspoäng (tillväxt)** | Dividend score (growth) | Earnings and dividend growth over 1, 3, 5 and 10 years. |
| **Tillväxt** / **Tillväxt (graderad)** | Growth / graded growth | Five growth series over 1–10 years; the graded one subtracts points for shrinking. |
| **Egen bedömning** | Own assessment | Your 0–3 ratings of outlook, management, insiders and more. |

### Core scorecards and trebles

*Sundhet*, *Kvalitet & värdering* and *Utdelning* are the core scorecards: they are the score columns you see by default, they head the *Rank by* menu and the sidebar, and the stock page shows them next to the list's own. They were picked because Yahoo's free data fills most of them (95, 100 and 75 % of the points), they overlap little (the other presets largely repeat them, see below), and they lean on what research links most to later returns: profitability and cash flow, valuation, and dividend discipline. Past growth, which the *Tillväxt* cards score, has a much weaker link.

A **treble** is a stock that is green (67 or more) on all three, each with enough data behind it; thin or missing data never counts as green. A company that pays no dividend (a yield of zero or none reported) is judged on *Sundhet* and *Kvalitet & värdering* alone, so a reinvesting compounder can make it too. Trebles get a brass marker and stripe in the table, a ribbon on the stock page, and a filter button above the table. It is a shortlist for a closer look, not a buy signal on its own. Note that *Kvalitet & värdering* rewards a low payout and *Utdelning* a high yield, so a dividend-paying treble is usually a profitable, fairly valued company with a moderate, well-covered dividend.

The core set lives in `CORE_SCORECARD_IDS` in [`shared/scoring.ts`](shared/scoring.ts). Overlap between the presets: *Tillväxt* and *Tillväxt (graderad)* share 89 % of their points' metrics, *Kvalitet & värdering* and *Key Metrics* 80 %, *Sundhet* and *Sundhet (AI-vikter)* 74 %, and *Utdelningspoäng (tillväxt)* is a subset of *Utdelning*.

Defined in [`shared/scoring.ts`](shared/scoring.ts) as data (criteria → tiers → points), so new models are a few lines. The presets start from the original spreadsheet formulas. Tests in `shared/scoring.test.ts` check them against the spreadsheet's results for a real row, using the "exactly like Excel" settings (`EXCEL_SCORING`); where the app deliberately scores differently (listed below), the test says by how much and why.

### Your own scorecards

Open **Scorecards** in the sidebar (or **Edit…** next to *Rank by* above the table).

- **Built-in cards are locked**, so they always match the spreadsheets. Press **Duplicate** to get an editable copy, or **+ New** for a small starter card (ROIC, net debt/EBITDA, FCF yield).
- **A criterion** is a metric, a weight and a list of tiers. Each tier has a range (`≥`/`>` from, `≤`/`<` to, or *any*) and points. The first tier whose range the value falls in gives the points; a tier with no range catches everything else. Points are blended between tiers unless a tier is marked **hard** (losses, "no dividend").
- **The preview** ranks the open list by the card you are editing. Arrows show how far each stock has moved since you opened the card, so you see what a threshold change actually does.
- **Changes save automatically.** Custom cards live in `data/store.json` next to your lists.
- **Export / Import** writes and reads a small JSON file:

```json
{
  "format": "market-screener-scorecard",
  "version": 1,
  "scorecard": {
    "name": "Compounders",
    "description": "High returns on capital, little debt",
    "criteria": [
      { "label": "ROIC", "metric": "roic", "weight": 2,
        "tiers": [{ "gte": 15, "points": 3 }, { "gte": 8, "points": 1 }, { "points": 0 }] }
    ]
  }
}
```

Imported files are validated (`shared/scorecardIO.ts`): unknown metrics are rejected, weights and points are clamped, and an imported card never replaces a built-in one or a card you already have.

### Why a stock scores what it does, and how that changed

The **Overview** tab of a stock starts with the list's scorecard (or *Sundhet*):

- **Against the list.** Each criterion's effect is *(the stock's points − the average points of the other stocks in the list) ÷ the stock's available points × 100*, so the effects add up to roughly the gap between the stock's score and the list average. Logic in [`shared/explain.ts`](shared/explain.ts).
- **Over time.** The server stores the key figures, not the scores, in `data/snapshots.json`, so editing a scorecard re-scores the whole history. One snapshot per stock per day for the last five weeks, then the last one of each week, at most 300 (about five years). Your own assessments aren't dated, so today's are used for every point. Logic in [`shared/scoreHistory.ts`](shared/scoreHistory.ts). The demo makes up a year of history from a random walk.

### Two things the app does differently from the spreadsheet

Both are on by default and can be changed under **Columns ▾**.

**1. Smooth scores instead of steps.** In the spreadsheet, P/E 14.9 gets 2 points and P/E 15.1 gets 1: a whole tier for a rounding error. With *Smooth scores* on, points are interpolated in a straight line between the tiers:

| P/E (≤10 → 3, ≤15 → 2, ≤20 → 1, above → 0) | 5 | 10 | 12.5 | 14.9 | 15.1 | 17.5 | 20 | 25 |
|---|---|---|---|---|---|---|---|---|
| Stepped (spreadsheet) | 3 | 3 | 2 | 2 | 1 | 1 | 1 | 0 |
| Smooth | 3 | 2.5 | 2 | 1.52 | 1.48 | 1 | 0.5 | 0 |

How the line is drawn: every tier gets one anchor point. A tier between two thresholds is anchored at its midpoint (so the middle of a tier scores exactly what the spreadsheet gives). The best and the worst tier are anchored half a neighbouring step beyond their threshold and are flat after that. The line therefore crosses each threshold halfway between the two tiers, and on average a smooth score is neither higher nor lower than the stepped one.

Some edges stay hard on purpose, because a blend would be wrong:

- **Losses and negative equity** (negative P/E, P/B, PEG, P/S, D/E): a loss is not "almost a low P/E".
- **No dividend** (Key Metrics) and a **payout ratio under 5 %**: not "almost a small dividend".
- **Own assessments** (0–3) and other levels or counts: they are discrete.

A criterion with a single threshold (e.g. growth ≥ 10 % in *Tillväxt*) gets half its points on the threshold and ramps from 7.5 % to 12.5 % (a quarter of the threshold on each side).

**2. Minimum coverage.** A score is "points scored ÷ points available on the criteria that had data". That is fair when one or two figures are missing, but with 8 of 18 figures a company can show 70 on thin evidence. So:

- Coverage is measured **by points, not by number of criteria**: a criterion with weight 3 counts three times as much as one with weight 1.
- If less than **60 %** of the scorecard's points have data, **no score is shown**. The badge is a grey `–` with a red coverage bar, the row sorts last, and the tooltip and the stock page say what the score would have been on the figures that exist.
- **Your own assessments don't count as missing** until you make them. A criterion fed by an assessment you haven't filled in (such as the sector and industry trend in *Sundhet*) is left out of both the score and the coverage; once filled in, it counts like any other figure.
- **No dividend is not missing data either.** For a company that pays none, the dividend scorecards show a dashed `no div.` badge instead of a red score, and the treble is judged without them.
- The limit can be set to 40, 50, 60, 75 or 90 %, or switched off.

### Which scorecards can the data sources fill?

Best case per source: the share of each scorecard's points that the source *can* deliver. Real coverage is lower for banks, investment companies and small caps, where some figures don't exist. The column picker shows the actual numbers for your list. The Börsdata column assumes every key figure is matched by name; that has only been tested against a simulated API so far.

| Scorecard | Yahoo | Börsdata | What Yahoo lacks |
|---|---|---|---|
| Sundhet (both weight profiles) | 100 % | 100 % | – (your two trend assessments count only once filled in) |
| Kvalitet & värdering | 100 % | 100 % | – |
| Key Metrics | 100 % | 100 % | – |
| Utdelning | 75 % | 100 % | 5- and 10-year earnings growth |
| Utdelningspoäng (tillväxt) | 75 % | 100 % | 5- and 10-year earnings growth |
| Tillväxt | 44 % | 100 % | every 5- and 10-year figure except dividends |
| Tillväxt (graderad) | 51 % | 100 % | every 5- and 10-year figure except dividends |
| Egen bedömning | – | – | your own assessments only |

A file import fills whatever columns the file has: a Börsdata screener export with the 5- and 10-year growth columns reaches the Börsdata column above without an API key (see [Importing key figures](#importing-key-figures-csv--excel)).

Yahoo publishes about four years of annual statements, which gives 1- and 3-year growth; dividend history goes back further, so dividend growth has all horizons. The two *Tillväxt* scorecards therefore stay greyed out on Yahoo data at the default 60 % limit. They need Börsdata (which calculates 1-, 3-, 5- and 10-year CAGR), or a lower limit.

### Other deliberate changes from the spreadsheet

- **Losses and negative equity** score 0 instead of landing in the best tier.
- **Two formula typos fixed** in *Utdelning*: the "dividend yield > 2 %" tier and 10-year dividend growth now count.
- **Sundhet**: each criterion scores 0–1 by its tiers and is multiplied by its weight (1–3), so both weight profiles share the same thresholds.
- **Key Metrics**: qualitative tiers ("positive and growing FCF") are expressed as numbers, listed in the breakdown.
- **Sundhet, volatility**: the spreadsheet gave the point for volatility under 10 %, which almost no listed company has (large caps run at 20–30 %), so it never scored. Now <20 % gives the full point and 20–30 % half.
- **Sundhet, Sharpe ratio**: calculated over three years instead of one. One year mostly measures last year's price move.
- **Sundhet, three added rows** (weight 2 in both profiles): FCF margin, ROIC and net debt/EBITDA. The spreadsheet had no cash-flow measure and nothing on how heavy the debt is relative to earnings.
- **Utdelning, payout ratio**: the spreadsheet gave the most points for a payout of 5–30 % while also rewarding a yield of 4 % or more. Both at once needs a P/E below about 7.5 (yield = payout ÷ P/E), so the two criteria worked against each other. The sweet spot is now 30–60 %, falling off on both sides. *Kvalitet & värdering* keeps the low-payout preference on purpose.

Metrics, Swedish names, descriptions and traffic-light thresholds live in [`shared/metrics.ts`](shared/metrics.ts); `ruleSource` marks which thresholds come from the spreadsheets and which are defaults.

## Importing lists

**Import** (above the table) accepts an exported list file or an import bundle:

```json
{
  "format": "market-dashboard-import",
  "version": 1,
  "lists": [{ "name": "Dividend", "group": "Spreadsheet 2024", "symbols": ["INVE-B.ST", "VOLV-B.ST"] }],
  "stocks": { "INVE-B.ST": { "name": "Investor B", "sector": "Finance", "niche": "Asset management", "country": "Sweden" } }
}
```

Categories are matched by name, and existing notes are never overwritten. Tickers that don't load show **Find ticker**, which searches by company name and swaps the ticker in every list. A company with imported key figures but no price keeps its row and scores and is marked **no price**; the mark opens the same search.

## Backing up everything

**Back up everything**, in the list menu (⋯), downloads `market-screener-backup-<date>.json`. **Restore from backup…** in the same menu replaces everything you have saved with the contents of such a file, after showing what is replaced.

```json
{
  "format": "market-screener-backup",
  "version": 1,
  "exportedAt": "2026-12-30T14:20:00.000Z",
  "store": { "version": 2, "groups": [], "lists": [], "columns": [], "stocks": {}, "settings": {}, "imported": {}, "importMappings": {}, "scorecards": [] }
}
```

- **In the file:** what `data/store.json` holds, that is lists, categories, columns, notes, assessments, own scorecards, imported key figures and settings. Keep it private if it has imported figures: many providers don't allow sharing them.
- **Not in the file:** the score history (`data/snapshots.json`; copy that file yourself if you move to another computer), theme and language (kept per browser), and API keys (in `.env`).
- **A file is taken whole or not at all.** One that is damaged, or made by a newer version of the app, is refused with the reason.
- **Undoing a restore:** the server copies the current lists to `data/backups/` right before it, and *Restore from backup…* takes those files too. The newest 20 copies are kept.

## Importing key figures (CSV / Excel)

**Import** also takes a table of key figures: `.csv` (semicolon, comma or tab separated) or `.xlsx` / `.xls` / `.ods`. The file type is read from the content, not the name. This is how you get Börsdata-quality figures into the scorecards with only a membership, not an API key: the app never ships or shares any data, it reads the file you exported for your own analysis.

1. **Columns.** Each column is matched to a key figure by its header, using the synonym table in [`shared/importSynonyms.ts`](shared/importSynonyms.ts) (Swedish and English; case, å/ä/ö, spacing, units like "(MSEK)" and "5 år"/"5år"/"5y" don't matter). Change or remove any mapping, and pick which column identifies the company: ticker, name or ISIN. The preview shows the first five rows *after* conversion, in the app's units.
2. **Numbers.** Decimal comma or point, spaces / non-breaking spaces as thousands separators, `%`, a Unicode minus and `(12)` for negatives. `-`, `n/a` and empty cells are missing, never zero.
3. **Scales**, detected per column the same way as for Börsdata's API: percentages written as fractions (`0,045`) are multiplied by 100, market cap under 10 million is read as millions (MSEK). A unit in the header or a `%` in the cells wins over the guess, and you can override each column in the preview.
4. **Stocks.** Rows are matched to the stocks in your lists by ticker (Börsdata/Nordnet style `VOLV B` → `VOLV-B.ST`, also trying `.OL`, `.CO`, `.HE`; pick the exchange for bare tickers), then exact company name, then a similar name, which you are asked to check (different share classes never match). Rows that don't match can be skipped, searched for, or added under the file's ticker; optionally all imported stocks go into a new list.
5. **Saving.** Figures are saved per stock with their source (`import: <file name>`) and date in `data/store.json` (in the demo: in your browser), apart from the providers' data. The column mapping is saved per set of headers, so the next export from the same screener opens on the last step and imports in one click.

**Which value wins:** an imported figure overrides the API for that figure until the import is older than a limit you choose in the dialog (default 120 days). After that the API's value wins where it has one, and the import only fills gaps. The stock page's score breakdown shows the source of every value, and imported values have a small **i** in the table. *Forget all imported figures* in the dialog removes them.

**Try it** with the made-up export in [`docs/examples/borsdata-screener-sample.csv`](docs/examples/borsdata-screener-sample.csv) (in the demo: *Try sample import*). Its companies don't exist, so tick *Also create a list* to see them.

### Exporting from Börsdata

*These steps are a description, not yet checked step by step against Börsdata's current interface.* In Börsdata's screener, add the key figures you want as columns, for example *Direktavkastning*, *Utdelningsandel*, *P/E*, *EV/EBIT*, *ROE*, *ROIC*, *Soliditet*, *Nettoskuld/EBITDA* and the 5- and 10-year growth figures, filter to the companies you follow, and export to Excel. Import that file as it is. Börsdata's terms allow the data for your own analysis only: keep the export on your own machine and don't share it or publish a site that shows it (see [Data and terms of use](#data-and-terms-of-use)). `.gitignore` ignores `.csv`/`.xlsx` files outside `docs/examples/`, so an export saved in the project folder isn't committed by mistake.

### Verified column names

The synonyms come from Börsdata's KPI names in the API and the spreadsheets. **None has been checked against a real Börsdata screener export yet.** When an export confirms a header, it is added to `VERIFIED_HEADERS` in `shared/importSynonyms.ts` and listed here.

| Source | Verified headers |
|---|---|
| Börsdata screener export | – (not verified yet) |

## Checking that live data works

```bash
npm run check                    # VOLV-B.ST, INVE-B.ST, AAPL, KO
npm run check -- SAND.ST ASML.AS # your own tickers
```

For each ticker this prints the quote, exchange rate, every key figure each provider returns, and one year of history, with ✔ or ✘ per step. With `PROVIDER=borsdata` it's the quickest way to confirm your API key and the KPI mapping work. Compare a few figures with Avanza, Nordnet or finance.yahoo.com.

## Data providers

| `PROVIDER` | Key | Free limits (check provider docs) | Coverage | Notes |
|---|---|---|---|---|
| `borsdata` | `BORSDATA_API_KEY` | 100 calls/10 s, aim < 10 000/day | Nordic (+ global with Pro+) | Official Börsdata API, needs Pro+. Uses the Yahoo ticker stored on each Börsdata instrument, so your tickers stay the same. KPI ids are found by name from `/instruments/kpis/metadata` (override with e.g. `BORSDATA_KPI_PE=2`) |
| `yahoo` (default) | none | unofficial, no published limit | global incl. `.ST`, `.AS`, `.DE` | Uses [`yahoo-finance2`](https://github.com/gadicc/yahoo-finance2). Not an official API, so it can break or throttle |
| `finnhub` | `FINNHUB_API_KEY` | ~60 calls/min, personal use | mainly US | Quotes, profile and metrics. History falls back to Yahoo |
| `fmp` | `FMP_API_KEY` | 250 requests/day, EOD data | mainly US | Uses the `stable` API |
| `mock` | none | – | demo symbols | Deterministic random walks for development |

Exchange rates come from [Frankfurter](https://frankfurter.dev) (ECB reference rates, free, no key, updated once per working day – the same rates the Riksbank publishes), with Yahoo currency pairs (`USDSEK=X`) as a fallback. Listings quoted in pence (`GBp`) are converted to pounds first.

**Fallback per ticker:** when the chosen provider doesn't have a ticker (say, an ETF that Börsdata lacks), the quote and history come from Yahoo instead, and key figures missing from the main provider are filled in from Yahoo. The stock view shows which source delivered the price.

### Data and terms of use

This repository contains code only: no market data is stored in it or shipped with it. The app fetches data on your machine, with your own access, and you are responsible for following each source's terms:

- **Yahoo Finance** has no official public API. `yahoo-finance2` uses the same endpoints as the website, and Yahoo's terms allow personal use only.
- **Börsdata** allows API data for your own analysis only: no commercial use, no sharing of the data and no websites or widgets that show it to others. A key requires a paid membership. The same goes for files you export from Börsdata and import here: they stay in your own `data/store.json` (or your browser, in the demo) and are never sent anywhere else. The public demo contains only made-up figures.
- **Finnhub** and **Financial Modeling Prep** free plans are for personal use; showing their data to others needs a separate licence.

Nothing here is investment advice. The scores are arithmetic on reported figures, by rules you can read and change.

To add another source, implement `MarketProvider` in `server/providers/` and register it in `server/providers/index.ts`.

## Notes on the metrics

- **ROIC** (return on invested capital) is operating profit after tax divided by equity plus debt minus cash. With Yahoo data it is calculated from the latest annual report (Yahoo's tax rate, otherwise 20 %).
- **ND/EBITDA** (net debt / EBITDA) is how many years of operating profit it would take to pay off the debt. Negative means more cash than debt. Left empty when EBITDA is negative.
- **FCF yield** is free cash flow divided by market cap. Left empty when the two are reported in different currencies.
- **Sharpe** is the return above the risk-free rate divided by volatility, over the last three years (at least one). The list fetches five years of prices for it; every other metric looks at the last year at most.
- **Vol** (volatility) is how much the price swings: the annualised standard deviation of daily log returns over one year. 20 % means the price typically moves about ±20 % a year around its trend.
- **Div yield** (direktavkastning) is the annual dividend divided by the share price. Yahoo's forward yield is used when available, otherwise the trailing yield.
- **Payout** (utdelningsandel) is the share of earnings paid out as dividends. Above 100 % (shown in red) means the company pays more than it earns, which is usually not sustainable.

- Returns use trading-day lookbacks: 21 for 1M, 63 for 3M, 126 for 6M and 252 for 1Y.
- Max drawdown is the largest peak-to-trough fall within the last year.

## Your data

Your lists, notes, assessments and imported key figures are saved only in `data/store.json`, and the score history in `data/snapshots.json` (both git-ignored). Nothing leaves your machine.

Data from free sources may be delayed or inaccurate. This is not investment advice.

