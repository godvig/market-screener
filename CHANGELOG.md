# Changelog

Notable changes, newest first.

## 2026-12-30 – A real backup

- **Back up everything** (list menu ⋯) downloads one JSON file with all you have saved: lists with their categories and *Rank by*, columns, notes, own assessments, own scorecards, imported key figures with their column mappings, and settings. *Export all lists* is still there for sharing lists.
- **Restore from backup…** replaces everything with such a file. It first shows how much there is now and in the backup, and asks. A file that is not a backup, comes from a newer version or can't be read in full is refused with the reason, and nothing changes. If another device saved in the meantime, nothing is restored and its lists are shown.
- **The way back:** before a restore the server always copies the current lists to `data/backups/`, however recent the last copy is, and refuses to restore if it can't (`PUT /api/store?backup=now`). *Restore from backup…* also takes the files in that folder.
- **Import** used to add a backup's lists once more. It now says where to restore it instead.
- The score history (`data/snapshots.json`) is not part of a backup. A restore leaves it as it is.

## 2026-12-30 – Numbers you can trust

- **Quotes stay fresh.** While the app is in view the quotes are fetched again when they are 15 minutes old. They are also fetched when you come back to the app or the network returns, unless they are less than a minute old (the server would only answer from its cache). When the last update was not today, the footer shows its date: *Updated 29 Dec, 21:56:52*.
- **The score change column waits for its full period.** *Δ 3M* used to show the change since the oldest saved day even when that was ten days ago. It now shows a dash until the history reaches back the whole period, and hovering the dash says since which date there is history. Hovering a change names the day it is counted from. The stock page still shows shorter trends, with their start date.
- **Deleting a category** no longer clears *Rank by* on its lists.
- **Imported key figures without a price** no longer turn into an error row. The company is shown with its imported figures and scores, marked *no price*; click the mark if the ticker is wrong. No score history is saved for days without a price.
- **Replacing a ticker** (*Find ticker*) brings the imported key figures along, as it already did with notes. Figures the new ticker already has are kept.

## 2026-12-30 – Finding your way on a phone

- **The title and the search field have room.** On the stock page, in the scorecard editor and in an empty list the phone's search field gets a row of its own, and the title is no longer cut to "M…". Below 480 px the data provider is named in the footer instead of in a badge next to the title.
- **Naming a new list:** the phone's menu stays open until the name is confirmed with Enter, and the suggested name is selected, so typing replaces it. The same goes for a new category.
- **Scroll position:** a stock and the scorecard editor open at the top, and going back returns to the same place in the list.
- **Previous/next follow the table:** they step through the stocks in the order the list shows, with its sorting and filters, not in the order the stocks were added.
- **Sorting and the treble filter stay** when you open a stock and go back, separately for each list, until the page is reloaded. They are not saved with the lists, so two devices don't collide over them. Picking another scorecard under *Rank by* still ranks the list anew.

## 2026-12-20 – On your phone's home screen

- **Installable:** a web app manifest (*Market Screener*, with *Screener* under the icon), 192 and 512 px icons and a maskable one drawn from the favicon, and an Apple touch icon. Added to the home screen, the app opens full screen. The hosted demo has none of this and stays a plain web page.
- **A page of its own when the computer can't be reached.** If the app itself can't load (the computer is asleep or off, the server isn't running and Tailscale Serve answers *502* with an empty page, or the phone isn't on Tailscale), the service worker shows a small *Can't reach your Market Screener* page with a *Retry* button, in the app's light or dark colours, instead of the browser's error page or a blank one. It works once the app has been opened in that browser. The page is the only thing the service worker caches, in a versioned cache; it never stores the app's files, prices, scores, lists or anything from `/api`, and requests other than page loads go straight to the network. When the page loads but the lists don't, the app's own *Can't reach* screen appears as before.
- **Full screen without overlap:** the header keeps clear of the status bar and notch, and the bottom of the page and the legend keep clear of the home indicator.
- **[docs/phone.md](docs/phone.md)** covers reaching the app from your phone over Tailscale Serve (on its own HTTPS port, never Funnel), what the phone shows when the computer can't be reached, and how phone and computer share one store. **[docs/market-screener.service.example](docs/market-screener.service.example)** is a systemd user unit that keeps the server running on one fixed port.

## 2026-12-20 – Lists that two devices can share safely

- **No save before a load.** If the app can't reach the server when it opens (computer asleep, network off), it says *Can't reach your Market Screener* with a *Retry* button and saves nothing. It used to fall back to the browser's own copy, or the default list, and save that over your real lists as soon as the server answered again. A retry that works shows the server's lists.
- **Revisions.** `data/store.json` now carries a revision number, `rev` (a file without one counts as 0). The server hands it out as an `ETag` and accepts a save only with the same revision in `If-Match`. A save based on an older revision gets *409* and the current lists; the app shows those and says *Updated on another device, reloaded*. When the app comes back into view with nothing waiting to be saved, it fetches the lists again.
- **Backups.** Before a save, the previous `store.json` is copied to `data/backups/` (at most one copy per ten minutes, the newest 20 kept). Writes go through a temporary file and a rename, as before. A `store.json` that can't be read is reported as an error and left alone, never treated as empty.
- **An import that wasn't saved says so.** Imported key figures are merged into the rows by the server, so the app saves them before it reloads the rows. If another device saved first, the import is dropped with the other device's lists and the app says *Another device saved first; your import was not saved. Import the file again.* If the save fails, the save error stays up and nothing is reloaded; the import is kept on screen and sent when the server answers. Before, both cases carried on as if the figures were saved.
- **This browser's copy** is kept for recovery only: *Restore this device's copy…* asks first and is never sent on its own.
- **Only this computer by default.** The server listens on `127.0.0.1` instead of every network interface (it has no login). `HOST` in `.env` changes that; `0.0.0.0` exposes it to your whole network. The start-up line shows the address. The launcher and the dev proxy talk to `127.0.0.1`, since `localhost` may resolve to `::1`. A busy port now stops the server with an error instead of leaving it half-started.

## 2026-12-20 – Design and accessibility round

- **Empty filter:** when the search field filters out every stock in the list, the table gives way to "No stock in this list matches …" with a *Clear* button, instead of an empty grid of headers.
- **"–" for no dividend:** dividend yield and payout ratio show "–" (titled *Pays no dividend*) for a company that pays none, instead of "0.0 %". "–" means there is nothing to measure; "0.0 %" would read as a measured value. These cells sort with the missing values.
- **Larger hit areas:** every button and toggle is at least 28×28 px with a mouse and 44×44 px on a touch screen, without making the icons bigger. Icon buttons (×, ✎, carets) have names for screen readers. On phones, rename and delete in the sidebar are spaced apart.
- **Contrast:** the green score badge is darker (4.9:1 against its white text). Inputs, selects and buttons get a stronger border (at least 3:1 against the background). The traffic-light dots also differ in shape (circle, diamond, square), so colour is not the only cue; the legend explains them and *Δ 3M* ("Score change, 3 months").
- **Phone toolbar:** the search field moves into the table toolbar on narrow screens, which now fits in two rows, and the table starts about 85 px higher at 390 px. Column headers stay on one line.
- **One range picker** for the price chart and the score history, with equal-sized buttons that say which one is chosen. Previous/next on the stock page name the stock they lead to and are the same width.
- **Market cap** reads "1.22 tn", "250.3 bn" and "12.5 m".
- **Demo:** about 40 known tickers with plausible prices and market caps, searchable by symbol or name. Text the demo does not know says "No match in the demo. Clone the repo for live search." instead of offering it as a ticker.
- **English names for the core scorecards:** *Health*, *Quality & valuation* and *Dividend*, which follow the EN/SV switch like the key figures. Ids and your own scorecards are unchanged.
- Sidebar lists and sortable column headers can be reached and used with the keyboard. New README screenshots.

## 2026-12-20 – One search field, keyboard, tips in the legend

- **One search field** replaces the two look-alike boxes ("Add ticker or search…" in the header and "Filter by symbol or name…" above the table). Typing filters the list at once; stocks that match but are not in the list are offered under *Add to this list*, and one already in the list is never offered again. Enter on its own adds nothing: pick a suggestion with a click, or ↓ and Enter. A ticker the search does not know can still be added when typed like one (`NOKIA`, `sand.st`). Esc clears the field, a second Esc leaves it. A stock just added is highlighted and scrolled into view.
- **Keyboard:** `/` goes to the search field, ↑/↓ move a highlight through the rows and Enter opens the highlighted stock, as a click does. The highlight stays on the same stock through a sort, and is read out by screen readers. None of the keys fire while typing or while a dialog, the legend, the column picker, a menu or the scorecard editor is open; `?` still opens and closes the legend.
- **Tips moved into the legend:** the footer line about clicking rows and dragging columns, which a phone never showed in full, is now the legend's *Working with the table*, next to a *Keyboard* section (left out on phones).

## 2026-12-02 – Clearer marks

- **Legend:** a "?" button (or the ? key) explains the treble marker, the score colours, the coverage bar, greyed-out scores and the new `no div.` badge. Until now these lived only in hover tooltips, which a phone never shows.
- **No dividend, no red score:** for a company that pays none, the dividend scorecards show a dashed `no div.` badge instead of a red score, matching how the treble already judged them. They sort last and don't count against the column's data coverage.
- **Own assessments no longer count as missing data** until you fill them in. *Sundhet*'s two trend assessments used to lower its coverage on every stock, so nearly every Sundhet score carried a coverage bar. Coverage can therefore rise, and a stock just under the 60 % limit may now get a score.
- The demo note is shorter, neutral in colour and can be closed.

## 2026-11-25 – Visit counting on the demo

- The hosted demo counts page loads anonymously with GoatCounter, to see whether anyone finds it and from where. One request per load, no cookies, no third-party script; list names and stock symbols are never sent. A local install or a fork sends nothing, and neither does a browser with Do Not Track or Global Privacy Control on.

## 2026-11-23 – Treble history and coverage bars

- **Treble history** on the stock page: when the stock became a treble (or was one before), worked out from the saved key figures, with the price change over the period. The table's treble marker says since when.
- **Coverage bars** replace the "19/21" next to each score: a thin bar shows how much of the scorecard had data, and the tooltip names what is missing. Hidden at full coverage.
- README: AI-assistance note, new screenshots and demo GIF.

## 2026-11-19 – Fewer default columns, a softer light theme, Swedish names

- Fixed: the treble filter froze the page (the table was handed a new array on every render).
- Fewer default columns: price, 3M, YTD, the core scores and their change, P/E, dividend yield and payout. The rest are a tick away under *Columns*.
- Light theme redrawn in a mid-light blue-green instead of near-white.
- Key figures can be shown under their Swedish names (Direktavkastning, Utdelningsandel …) with the EN/SV button; the rest of the interface stays in English.

## 2026-11-18 – Core scorecards, trebles and a tidier stock page

- **Core scorecards**: *Sundhet*, *Kvalitet & värdering* and *Utdelning* are the default score columns, head the *Rank by* menu and the stock page, and are listed in the sidebar. The other presets sit under *More scorecards*. Saved column choices are kept; *Columns → Reset to default* switches to the new set.
- **Trebles**: green on all three core scorecards, each with enough data; a company without a dividend is judged on the other two. Marked in the table and on the stock page, with a filter button.
- **List menu with shortcuts**: Import stays as a button; rename (R), copy (C), export (E), import (I) and delete (D) are in a ⋯ menu and on the keyboard.
- **Stock page**: key figures in folded groups, with the figures the score uses marked.
- **Demo data**: dividend, yield and payout agree; prices sit near realistic levels; key figures follow a quality factor, as in real markets.
- Yahoo is asked for 12 years of annual statements, so 5- and 10-year earnings growth fills in where Yahoo has the years.

## 2026-11-15 – One-step start

- `start.sh` (Linux, macOS) and `start.bat` (Windows) install dependencies, build the app when the sources changed, start the server and open the browser. A busy port moves to the next free one; a second start opens the instance that is already running.
- `./start.sh --shortcut` adds an application-menu entry on Linux.
- `npm start` now runs the same launcher; the bare server is `npm run serve`.
- Opening the server before the app is built explains what to do instead of failing with a missing-file error.

## 2026-11-14 – Score change column and a new look

- **Score change column** (Δ 1M / 3M / 6M / 1Y): how the list's scorecard (or Sundhet) has moved, from the stored key figures; the tooltip names the figures that moved it. The period is set under *Columns*. New endpoint `GET /api/snapshots?symbols=…`.
- A ranked list now leads with its lens score and the score change, right after the name.
- **New look**: a new theme. Barlow for text, Barlow Condensed for headings, column heads and the score badges (self-hosted via Fontsource); green tones with brass marking what the list is ranked by. Light and dark themes with a toggle (follows the system by default; the choice is kept per browser). The price chart follows the theme.
- Visible keyboard focus everywhere, reduced motion respected, no more all-caps labels.
- README: new demo GIF and screenshots.

## 2026-11-14 – Why this score, and score history

- **Why this score** on the stock page: the criteria that lift the stock above a typical stock in its list or pull it below, in score points with a bar, the list's median value next to the stock's, its place in the list and the gap to the list average. Pick any scorecard; the list's lens is shown first.
- **Score history**: the server saves the key figures behind the scores whenever a list loads (`data/snapshots.json`; daily for five weeks, then weekly, at most 300 per stock). The stock page draws the score over 1M / 3M / 1Y / all and lists the figures that moved it most. Because figures, not scores, are stored, an edited or brand-new scorecard gets a history straight away.
- The mini scores in the stock header start with the list's lens.
- **Demo**: every list now has a scorecard lens (Large caps → Sundhet, Dividend ideas → Utdelning, Big tech → Tillväxt, Europe → an example custom card, *Compounders*), and each stock gets a made-up year of history.

## 2026-11-13 – Scorecard editor

- **Build your own scorecards** on the new *Scorecards* page: duplicate a preset or start from a small template, then edit criteria, metrics, tier ranges, points, hard edges and weights. Built-in cards stay locked so they keep matching the spreadsheets.
- **Live preview**: the open list is ranked by the card you are editing, with arrows for how far each stock has moved since you opened it.
- **Export and import** scorecards as JSON (`market-screener-scorecard`, version 1). Files are validated; an import never overwrites an existing card.
- **A lens per list**: *Rank by* above the table picks the scorecard a list is sorted by. Its column is always shown and highlighted.
- Custom scorecards get their own score column in the column picker and appear on the stock page's *Scores* tab.
- Stored in `data/store.json` (`scorecards`, and `scorecardId` on each list). Deleting a card also removes its column and any list lens that used it.

## 2026-11-13 – English interface, sharper metrics

### Interface

- **English everywhere**: tabs (*Overview*, *Scores*, *My notes*), score breakdown, own assessments and their levels, the ticker fixer, the investment-type picker, metric descriptions and tooltips. Scorecard names stay Swedish (*Sundhet*, *Utdelning* …); the README has a glossary.
- Numbers use a decimal point (`1.5`, `12,345`) instead of a decimal comma.
- Metric tooltips show the Swedish name as a glossary, so Börsdata users recognise *Direktavkastning*, *Soliditet* and the rest.

### Metrics and scorecards

- **New: FCF yield** (free cash flow / market cap), a valuation column.
- **Yahoo now delivers ROIC and net debt/EBITDA** too (before, only Börsdata did). ROIC = EBIT after tax / (equity + debt − cash) from the latest annual report; ND/EBITDA from total debt, cash and EBITDA, empty when EBITDA is negative.
- **Sundhet** gets three rows, weight 2 in both profiles: FCF margin, ROIC and net debt/EBITDA. Yahoo can fill 95 % of it.
- **Sundhet, volatility**: <20 % gives the point and 20–30 % half (was <10 %, which practically never happened).
- **Sharpe ratio over three years** instead of one; the list fetches five years of prices for it (cached like before).
- **Utdelning, payout ratio**: sweet spot 30–60 % (was 5–30 %, which contradicted the reward for a high yield).
- Scorecard sources shortened to the spreadsheet name and a plain description.

**Effect on existing numbers:** Sundhet moves for every stock (new rows, new volatility tier, three-year Sharpe), and Utdelning moves for companies with a payout below 30 % or above 60 %.

## 2026-11-13 – Continuous integration

- **CI on every push and pull request** (`.github/workflows/ci.yml`): lint, typecheck, tests and a build of both the app and the demo. Badge in the README.
- **Lint with oxlint** (`npm run lint`, rules in `.oxlintrc.json`). ESLint's TypeScript plugin does not support TypeScript 7 yet; oxlint doesn't depend on the TypeScript version. Real errors fail the build; React style hints (state set in effects, refs read during render) are warnings to clean up later.
- A few one-line comma expressions in the CSV parser and import matching rewritten as plain blocks.

## 2026-11-13 – Investment type picker

- **Investment type is a dropdown** on *Mina anteckningar*: the six horses, then your own types already used on other stocks, then *Egen typ…* to type a new one (Enter saves, Esc cancels). A type containing "horse" gets the plain horse icon.
- Repository renamed to `market-screener` (package name and demo link updated). Saved data and import files keep the `market-dashboard` keys, so nothing needs migrating.

## 2026-11-13 – Mobile layout, new name

- **Renamed to Market Screener** (page title, header, README). The repository keeps its name for now.
- **Phones (≤ 760 px):**
  - The watchlist sidebar becomes a drawer behind a ☰ button; it closes on picking a list, tapping outside or Esc.
  - List actions (Rename, Duplicate, Delete, Export, Import) move into a ⋯ menu.
  - The table pins one column with the symbol, and the name and horse under it; swipe for the rest.
  - The column picker opens as a bottom sheet; the import dialog fills the screen.
  - Stock page: score badges scroll sideways, prev/next become arrow buttons, the score breakdown wraps metric names, and stats sit in two columns.
  - 16 px inputs (no zoom on focus in iOS Safari), 40 px touch targets, safe-area insets for notched phones.
  - The footer shows touch hints instead of mouse hints.
- Dragging lists and columns still needs a mouse; on touch screens columns are sorted by tapping.

## 2026-11-13 – Import key figures from a file

- **Import key figures from CSV or Excel**, for example a Börsdata screener export, through the existing *Import* button (the file type is read from the content). Bring your own data: no API key needed, nothing is redistributed.
- **Column mapping dialog.** Headers are matched to key figures with a Swedish/English synonym table (`shared/importSynonyms.ts`); change or remove any mapping and choose the identifier column (ticker, name or ISIN). A preview shows the first five rows after conversion.
- **Numbers and scales.** Decimal comma, spaces and non-breaking spaces as thousands separators, `%`, `-`/`n/a`/empty as missing. Percentages as fractions and market cap in MSEK are detected per column, with the same rule as the Börsdata API provider, and can be overridden.
- **Matching.** By ticker (`VOLV B` → `VOLV-B.ST`), exact name, then similar name (never across share classes). Unmatched rows can be skipped, searched for or added under the file's ticker, optionally into a new list.
- **Remembered mappings.** The mapping is saved per header set, so the next export from the same screener imports in one click.
- **Storage and precedence.** Imported figures are saved per stock with file name and date, apart from provider data. They override the API until they are older than a chosen limit (default 120 days); after that the API wins and imports only fill gaps.
- **Sources shown.** The score breakdown has a *Källa* column with each value's source, and imported values carry a small **i** in the table. Data coverage in the column picker includes imported values.
- **Demo.** Works on GitHub Pages with `localStorage`; *Try sample import* opens the made-up `docs/examples/borsdata-screener-sample.csv`.
- New key figure **ROIC**, from imports and from Börsdata's API.
- SheetJS (`xlsx` 0.20.3 from cdn.sheetjs.com) reads spreadsheets. It loads only when a spreadsheet is opened.
- `.gitignore` ignores `.csv`/`.xlsx` exports outside `docs/examples/`.

## 2026-11-13

- Round app icon: a score ring, in the same ring style as the other godvig.com sites.
- MIT `LICENSE` file and a License section in the README.

## 2026-11-12 – Honest scores, a table you can arrange, new horses

### Scoring

- **Smooth scores.** Points are now interpolated between tiers instead of jumping a whole tier at a threshold (P/E 14.9 vs 15.1 used to differ by a full point; now by 0.04). Anchors: the midpoint of each tier, and half a neighbouring step beyond the threshold for the best and worst tier. The middle of a tier still scores exactly what the spreadsheet gives, and averaged over a tier ladder smooth and stepped scores agree.
- **Hard edges kept where a blend would be wrong**: losses and negative equity, "no dividend" (Key Metrics), payout ratio under 5 %, and own assessments (levels 0–3). Tiers can be marked `cliff: true` in `shared/scoring.ts`.
- **Minimum coverage.** A score is only shown when at least 60 % of the scorecard's points have data. Coverage is weighted by points, so a weight-3 criterion counts three times a weight-1 criterion. Below the limit the badge is greyed out, the row sorts last and the tooltip says what the score would have been.
- **Settings** under *Columns ▾*: *Smooth scores* on/off and *Min. data for a score* (Off, 40, 50, 60, 75, 90 %). `EXCEL_SCORING` (stepped, no minimum) reproduces the spreadsheet and is what the parity tests use.
- The score breakdown shows points with one decimal and the share of points covered.
- Preset changes that do not alter stepped results: payout ratio has an explicit `<5` tier, and "no dividend" in Key Metrics is its own tier.

**Effect on existing numbers:** scores move by a few points because values near a threshold no longer round to a whole tier. Scorecards with too little data lose their number: on Yahoo data that is always the case for *Tillväxt* and *Tillväxt (graderad)* (see the coverage table in the README).

### Data coverage

- The column picker shows, per column, the percentage of the current list that has a value (amber under 90 %, red under 50 %).
- A table header is flagged ("45 % data") when under 60 % of the list has a value in that column.
- README: a table of how much of each scorecard Yahoo and Börsdata can fill.

### Table

- **Drag column headers** to reorder. Symbol and Name are locked; dropping a column on them puts it first. The order is saved with your columns, and hiding/showing a column keeps your order.
- **Symbol and Name stay in view** when the table scrolls sideways.
- **Long headers wrap** on word boundaries.
- **Mouse wheel scrolls sideways** (down = right, up = left) on the header row, and anywhere in the table when the page itself has nowhere left to scroll in that direction. Shift + wheel works as before.
- The divider before the extra key figures is hidden once the two groups have been mixed by dragging.

### Investment types

- *Nostalgi* is now **Nostalgic horse**. Saved data and old import files are converted when read.
- **Stupid horse** gallops the other way.
- **Lucky horse** is no longer green: its coat cycles through the rainbow with twinkling stars.

### Docs

- README: how smooth scoring and minimum coverage work, with a worked example; a *Data and terms of use* section.
