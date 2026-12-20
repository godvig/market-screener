// Deterministic fake data for offline development, demos and tests.
// Every symbol gets its own reproducible random walk.
import type { Candle, Fundamentals, HistoryRange, Quote, SearchResult } from "../../shared/types";
import { rangeToDays, type MarketProvider } from "./types";

/**
 * The demo's catalogue: well-known tickers with their real names and
 * exchanges, so a search for "Tesla" or "Volvo" finds what a visitor expects.
 * Prices and every figure are still made up; `price` and `cap` (market cap in
 * the listing currency) only set the order of magnitude, so a made-up H&M is
 * not worth a trillion. Any other ticker still gets data, on a generic scale.
 */
interface DemoStock {
  name: string;
  currency: string;
  exchange: string;
  price: number;
  cap: number;
}
const bn = 1e9;
const tn = 1e12;
const stock = (name: string, currency: string, exchange: string, price: number, cap: number): DemoStock => ({ name, currency, exchange, price, cap });
const STO = "Nasdaq Stockholm";
export const DEMO_CATALOGUE: Record<string, DemoStock> = {
  "VOLV-B.ST": stock("Volvo B", "SEK", STO, 280, 570 * bn),
  "ERIC-B.ST": stock("Ericsson B", "SEK", STO, 85, 280 * bn),
  "INVE-B.ST": stock("Investor B", "SEK", STO, 290, 890 * bn),
  "ATCO-A.ST": stock("Atlas Copco A", "SEK", STO, 170, 820 * bn),
  "SAND.ST": stock("Sandvik", "SEK", STO, 230, 290 * bn),
  "HM-B.ST": stock("H&M B", "SEK", STO, 160, 250 * bn),
  "SHB-A.ST": stock("Handelsbanken A", "SEK", STO, 120, 240 * bn),
  "SEB-A.ST": stock("SEB A", "SEK", STO, 160, 330 * bn),
  "SWED-A.ST": stock("Swedbank A", "SEK", STO, 250, 280 * bn),
  "TELIA.ST": stock("Telia Company", "SEK", STO, 32, 125 * bn),
  "AZN.ST": stock("AstraZeneca", "SEK", STO, 1450, 2.3 * tn),
  "ABB.ST": stock("ABB Ltd", "SEK", STO, 560, 1.05 * tn),
  "ASSA-B.ST": stock("Assa Abloy B", "SEK", STO, 320, 355 * bn),
  "ESSITY-B.ST": stock("Essity B", "SEK", STO, 290, 205 * bn),
  "EVO.ST": stock("Evolution", "SEK", STO, 1000, 210 * bn),
  "SKF-B.ST": stock("SKF B", "SEK", STO, 210, 95 * bn),
  AAPL: stock("Apple Inc.", "USD", "NASDAQ", 230, 3.4 * tn),
  MSFT: stock("Microsoft Corporation", "USD", "NASDAQ", 450, 3.3 * tn),
  NVDA: stock("NVIDIA Corporation", "USD", "NASDAQ", 140, 3.4 * tn),
  GOOGL: stock("Alphabet Inc. A", "USD", "NASDAQ", 180, 2.2 * tn),
  AMZN: stock("Amazon.com Inc.", "USD", "NASDAQ", 210, 2.2 * tn),
  META: stock("Meta Platforms", "USD", "NASDAQ", 600, 1.5 * tn),
  TSLA: stock("Tesla, Inc.", "USD", "NASDAQ", 350, 1.1 * tn),
  NFLX: stock("Netflix, Inc.", "USD", "NASDAQ", 900, 390 * bn),
  SPOT: stock("Spotify Technology", "USD", "NYSE", 550, 110 * bn),
  JPM: stock("JPMorgan Chase & Co.", "USD", "NYSE", 240, 680 * bn),
  V: stock("Visa Inc.", "USD", "NYSE", 310, 600 * bn),
  KO: stock("The Coca-Cola Company", "USD", "NYSE", 70, 300 * bn),
  DIS: stock("The Walt Disney Company", "USD", "NYSE", 110, 200 * bn),
  // For an ETF the "market cap" is the assets in the fund.
  SPY: stock("SPDR S&P 500 ETF Trust", "USD", "NYSE Arca", 600, 600 * bn),
  QQQ: stock("Invesco QQQ Trust", "USD", "NASDAQ", 520, 320 * bn),
  VT: stock("Vanguard Total World Stock ETF", "USD", "NYSE Arca", 125, 45 * bn),
  "ASML.AS": stock("ASML Holding N.V.", "EUR", "Euronext Amsterdam", 700, 275 * bn),
  "SAP.DE": stock("SAP SE", "EUR", "XETRA", 250, 290 * bn),
  "SIE.DE": stock("Siemens AG", "EUR", "XETRA", 200, 160 * bn),
  "MC.PA": stock("LVMH Moët Hennessy Louis Vuitton", "EUR", "Euronext Paris", 660, 330 * bn),
  "NOKIA.HE": stock("Nokia Oyj", "EUR", "Nasdaq Helsinki", 4.5, 25 * bn),
  "NOVO-B.CO": stock("Novo Nordisk B", "DKK", "Nasdaq Copenhagen", 500, 2.2 * tn),
  "NESN.SW": stock("Nestlé S.A.", "CHF", "SIX Swiss Exchange", 85, 220 * bn),
  "EQNR.OL": stock("Equinor ASA", "NOK", "Oslo Børs", 250, 650 * bn),
  "SHEL.L": stock("Shell plc", "GBP", "London Stock Exchange", 26, 160 * bn),
  "ULVR.L": stock("Unilever PLC", "GBP", "London Stock Exchange", 48, 120 * bn),
};

/**
 * Catalogue entries matching a search, best first: a ticker that starts with
 * the text, then a name with a word that does, then any other match.
 */
export function searchCatalogue(query: string, max = 8): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rank = ([symbol, s]: [string, DemoStock]) => {
    const sym = symbol.toLowerCase();
    const name = s.name.toLowerCase();
    if (sym === q || sym.split(/[.-]/)[0] === q) return 0;
    if (sym.startsWith(q)) return 1;
    if (name.split(/[\s,.&-]+/).some((w) => w.startsWith(q))) return 2;
    if (sym.includes(q) || name.includes(q)) return 3;
    return -1;
  };
  return Object.entries(DEMO_CATALOGUE)
    .map((e) => [e, rank(e)] as const)
    .filter(([, r]) => r >= 0)
    .sort((a, b) => a[1] - b[1])
    .slice(0, max)
    .map(([[symbol, s]]) => ({ symbol, name: s.name, exchange: s.exchange }));
}

function seeded(seedText: string) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function walk(symbol: string): Candle[] {
  const rand = seeded(symbol);
  const drift = (rand() - 0.4) * 0.002;
  const vol = 0.01 + rand() * 0.02;
  let price = 20 + rand() * 400;
  const out: Candle[] = [];
  const end = new Date();
  const d = new Date(end.getTime() - rangeToDays["5y"] * 86_400_000);
  for (; d <= end; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const open = price;
    // Box-Muller normal shock
    const z = Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
    price = Math.max(1, price * Math.exp(drift + vol * z));
    const hi = Math.max(open, price) * (1 + rand() * vol * 0.5);
    const lo = Math.min(open, price) * (1 - rand() * vol * 0.5);
    out.push({ time: d.toISOString().slice(0, 10), open, high: hi, low: lo, close: price, volume: Math.round(1e6 * (0.5 + rand())) });
  }
  const level = DEMO_CATALOGUE[symbol]?.price;
  if (level == null || !out.length) return out;
  const k = (level * (0.85 + rand() * 0.3)) / out[out.length - 1].close;
  return out.map((c) => ({ ...c, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k }));
}

/**
 * Valuation and dividend for a symbol, shared by the quote and the key
 * figures so they agree: payout is picked first and yield follows from it
 * (yield = payout / P/E), and a company either pays a dividend or doesn't.
 */
function profile(symbol: string) {
  const r = seeded(symbol + "profile");
  const pe = 8 + r() * 32;
  const paysDividend = r() > 0.25;
  const payoutRatio = paysDividend ? 20 + r() * 55 : 0;
  return { pe, paysDividend, payoutRatio, dividendYield: payoutRatio / pe };
}

export const mockProvider: MarketProvider = {
  name: "mock",
  batchQuotes: true,

  async getQuotes(symbols) {
    // Tickers ending in ".XX" act as unknown, to exercise error handling.
    return symbols.filter((s) => !s.endsWith(".XX")).map((symbol): Quote => {
      const h = walk(symbol);
      const last = h[h.length - 1];
      const prev = h[h.length - 2];
      const year = h.slice(-252).map((c) => c.close);
      const rand = seeded(symbol + "fundamentals");
      const known = DEMO_CATALOGUE[symbol];
      const [name, currency] = known ? [known.name, known.currency] : [`${symbol} (demo)`, "USD"];
      const { pe, dividendYield, payoutRatio } = profile(symbol);
      return {
        symbol,
        name,
        currency,
        exchange: known?.exchange ?? "DEMO",
        price: last.close,
        change: last.close - prev.close,
        changePct: (last.close / prev.close - 1) * 100,
        volume: last.volume,
        // Scaled with the made-up price, so cap and price move together; unknown tickers get a mid-cap.
        marketCap: Math.round(known ? (known.cap * last.close) / known.price : 1e9 * (2 + rand() * 60)),
        pe,
        dividendYield,
        dividendPerShare: (last.close * dividendYield) / 100,
        payoutRatio,
        fiftyTwoWeekHigh: Math.max(...year),
        fiftyTwoWeekLow: Math.min(...year),
      };
    });
  },

  async getHistory(symbol: string, range: HistoryRange) {
    if (symbol.endsWith(".XX")) throw new Error(`${symbol} not found`);
    const cutoff = new Date(Date.now() - rangeToDays[range] * 86_400_000).toISOString().slice(0, 10);
    return walk(symbol).filter((c) => c.time >= cutoff);
  },

  async getFundamentals(symbol: string): Promise<Fundamentals> {
    const r = seeded(symbol + "keyfigures");
    const pick = (lo: number, hi: number, d = 1) => Number((lo + r() * (hi - lo)).toFixed(d));
    // A "quality" factor makes some companies consistently better, as in real
    // markets: strong margins tend to come with returns on capital and low debt.
    const q = r();
    const blend = (lo: number, hi: number, toward: number, d = 1) => Number((lo + (hi - lo) * (0.45 * r() + 0.55 * toward)).toFixed(d));
    const good = (lo: number, hi: number, d = 1) => blend(lo, hi, q, d);
    const low = (lo: number, hi: number, d = 1) => blend(lo, hi, 1 - q, d);
    const g = (lo: number, hi: number) => pick(lo + q * 6, hi + q * 6);
    const { pe, paysDividend } = profile(symbol);
    const price = walk(symbol).at(-1)?.close ?? 100;
    return {
      forwardPe: Number((pe * (0.75 + r() * 0.3)).toFixed(1)),
      peg: low(0.5, 3.5, 2),
      ps: pick(0.5, 12),
      pb: low(0.8, 15),
      evEbit: pick(6, 40),
      evEbitda: pick(4, 25),
      // Positive P/E means positive earnings, so EPS and margins follow from it.
      eps: Number((price / pe).toFixed(2)),
      roe: good(-5, 40),
      roa: good(-2, 20),
      profitMargin: good(2, 30),
      operatingMargin: good(4, 34),
      ebitdaMargin: good(0, 40),
      fcfMargin: good(-8, 28),
      fcfYield: pick(-2, 9, 2),
      roic: good(-3, 34),
      quickRatio: good(0.4, 2.5, 2),
      debtToEquity: low(0.1, 2.8, 2),
      equityRatio: good(15, 70),
      netDebtEbitda: low(-1, 4, 2),
      beta: pick(0.4, 1.9, 2),
      revenueGrowth: g(-10, 20),
      revenueCagr3y: g(-5, 15),
      revenueCagr5y: g(-3, 13),
      revenueCagr10y: g(-2, 12),
      earningsGrowth: g(-25, 30),
      earningsCagr3y: g(-10, 20),
      earningsCagr5y: g(-8, 18),
      earningsCagr10y: g(-5, 15),
      epsGrowth: g(-25, 30),
      epsCagr3y: g(-10, 20),
      epsCagr5y: g(-8, 18),
      epsCagr10y: g(-5, 15),
      ebitdaGrowth: g(-15, 25),
      ebitdaCagr3y: g(-8, 18),
      ebitdaCagr5y: g(-6, 16),
      ebitdaCagr10y: g(-4, 14),
      operatingIncomeGrowth: g(-20, 30),
      ...(paysDividend
        ? {
            dividendGrowth: g(-10, 15),
            dividendCagr3y: g(-5, 12),
            dividendCagr5y: g(-3, 11),
            dividendCagr10y: g(-2, 10),
            dividendYearsPaid: Math.round(pick(1, 30, 0)),
            dividendYearsNoCut: Math.round(pick(0, 15, 0)),
            dividendYearsRaised: Math.round(pick(0, 12, 0)),
          }
        : { dividendYield: 0, payoutRatio: 0 }),
    };
  },

  async search(query): Promise<SearchResult[]> {
    return searchCatalogue(query);
  },
};
