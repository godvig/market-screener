/** Number format for the whole app: English, decimal point, comma for thousands. */
export const LOCALE = "en-US";

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export const fmtNum = (v: number | null | undefined, digits = 2) =>
  isNum(v) ? v.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "–";

export const fmtPct = (v: number | null | undefined, digits = 1) =>
  isNum(v) ? `${v > 0 ? "+" : ""}${fmtNum(v, digits)} %` : "–";

/**
 * Large amounts in the financial press's short scale: "1.22 tn", "250.3 bn",
 * "12.5 m". A bare "T" or "B" reads as a unit or a typo next to "SEK".
 */
export const fmtBig = (v: number | null | undefined) => {
  if (!isNum(v)) return "–";
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${fmtNum(v / 1e12, 2)} tn`;
  if (abs >= 1e9) return `${fmtNum(v / 1e9, 1)} bn`;
  if (abs >= 1e6) return `${fmtNum(v / 1e6, 1)} m`;
  return v.toLocaleString(LOCALE);
};

/** Converts an amount with the row's exchange rate; null if not possible. */
export const toBase = (v: number | null | undefined, fx: number | null | undefined) =>
  isNum(v) && isNum(fx) ? v * fx : null;

/** True when the original currency already is the base currency. */
export const sameCurrency = (currency: string, base: string) => currency.toUpperCase() === base.toUpperCase();

export const tone = (v: number | null | undefined) => (!isNum(v) || v === 0 ? "" : v > 0 ? "pos" : "neg");
