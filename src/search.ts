import type { SearchResult } from "../shared/types";

/**
 * The single search field: what it filters and what it offers to add.
 * Kept free of React so the rules can be tested on their own.
 */

/** A row stays visible when its symbol or name contains the text (case-insensitive). */
export function matchesFilter(symbol: string, name: string, text: string): boolean {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  return symbol.toLowerCase().includes(q) || name.toLowerCase().includes(q);
}

export interface Suggestion extends SearchResult {
  /** The text itself, offered when the search did not find it: a ticker the provider's search does not know. */
  asTyped?: boolean;
}

/** Something that could be a ticker: one word of letters, digits and . - ^ = (e.g. SAND.ST, BRK-B, ^OMX). */
const TICKER = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;

/**
 * What the field offers under "Add to this list": the search hits that are not
 * in the list yet, then the typed text as a ticker if the search did not
 * return it. A stock already in the list is never offered.
 */
export function addSuggestions(hits: SearchResult[], listed: Iterable<string>, text: string, opts: { asTyped?: boolean } = {}): Suggestion[] {
  const have = new Set([...listed].map((s) => s.toUpperCase()));
  const out: Suggestion[] = [];
  for (const h of hits) {
    const sym = h.symbol.toUpperCase();
    if (have.has(sym)) continue;
    have.add(sym);
    out.push(h);
  }
  // The demo turns this off: it has no live search to fall back on, only its catalogue.
  if (opts.asTyped === false) return out;
  const raw = text.trim();
  const typed = raw.toUpperCase();
  // Typed like a ticker: in capitals, or with an exchange suffix or other ticker sign
  // ("TSLA", "sand.st", "brk-b"). A plain word such as "tesla" is a name to search for.
  const tickerLike = raw === typed || /[.\-^=0-9]/.test(raw);
  if (tickerLike && TICKER.test(typed) && !have.has(typed)) out.push({ symbol: typed, name: "", asTyped: true });
  return out;
}

/** Said under the field in the demo when its catalogue has nothing for the text. */
export const DEMO_NO_MATCH = "No match in the demo. Clone the repo for live search.";

/**
 * The line under the field when the search came back empty, or null. Only the
 * demo says anything: a live install still offers the text as a ticker.
 */
export function searchNote(text: string, hitsFor: string | null, hitCount: number, demo: boolean): string | null {
  const q = text.trim();
  if (!demo || q.length < 2 || hitsFor !== q || hitCount > 0) return null;
  return DEMO_NO_MATCH;
}

/**
 * The empty state of a filtered table: a sentence naming the text, or null
 * when rows are shown or nothing is typed (an empty list has its own message).
 */
export function emptyFilterText(text: string, shown: number, total: number): string | null {
  const q = text.trim();
  if (!q || shown > 0 || total === 0) return null;
  return `No stock in this list matches “${q}”.`;
}

export type FieldAction =
  | { type: "move"; active: number }
  | { type: "add"; index: number }
  | { type: "clear" }
  | { type: "leave" }
  | { type: "none" };

/**
 * A key pressed in the field. Arrows move through the suggestions (-1 is the
 * text itself); Enter adds only a highlighted suggestion, never the bare text;
 * Esc clears the text, and a second Esc leaves the field.
 */
export function fieldKey(key: string, state: { text: string; active: number; count: number }): FieldAction {
  const { text, active, count } = state;
  switch (key) {
    case "ArrowDown":
      return count ? { type: "move", active: Math.min(active + 1, count - 1) } : { type: "none" };
    case "ArrowUp":
      return count && active >= 0 ? { type: "move", active: active - 1 } : { type: "none" };
    case "Enter":
      return active >= 0 && active < count ? { type: "add", index: active } : { type: "none" };
    case "Escape":
      return text ? { type: "clear" } : { type: "leave" };
    default:
      return { type: "none" };
  }
}

/** One step up or down the visible rows; from nothing, down starts at the first row and up at the last. */
export function stepHighlight(current: string | null, visible: string[], delta: 1 | -1): string | null {
  if (!visible.length) return null;
  const i = current == null ? -1 : visible.indexOf(current);
  if (i < 0) return delta > 0 ? visible[0] : visible[visible.length - 1];
  return visible[Math.min(visible.length - 1, Math.max(0, i + delta))];
}

/** After a sort or filter: the same stock if it is still shown, else the first row. No highlight stays none. */
export function keepHighlight(current: string | null, visible: string[]): string | null {
  if (current == null) return null;
  return visible.includes(current) ? current : (visible[0] ?? null);
}
