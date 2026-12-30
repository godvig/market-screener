import { describe, expect, it } from "vitest";
import { scrollAfter } from "./useRoute";

const list = { listId: "a" };
const stock = { listId: "a", symbol: "AAPL" };
const editor = { listId: "a", scorecard: "quality" };

describe("where the page is scrolled to after a change of view", () => {
  it("opens a stock and the scorecard editor at the top", () => {
    expect(scrollAfter(list, stock, 900)).toBe(0);
    expect(scrollAfter(list, editor, 900)).toBe(0);
  });

  it("goes back to where the list was", () => {
    expect(scrollAfter(stock, list, 900)).toBe(900);
    expect(scrollAfter(editor, list, 900)).toBe(900);
    expect(scrollAfter(stock, list, undefined)).toBe(0); // the stock was opened by link: no position to go back to
  });

  it("opens another list at the top", () => {
    expect(scrollAfter(list, { listId: "b" }, 900)).toBe(0);
    expect(scrollAfter(stock, { listId: "b" }, 900)).toBe(0);
  });

  it("leaves the page alone between two stocks or two scorecards, and on the first load", () => {
    expect(scrollAfter(stock, { listId: "a", symbol: "MSFT" }, 900)).toBeNull();
    expect(scrollAfter(editor, { listId: "a", scorecard: "sundhet" }, 900)).toBeNull();
    expect(scrollAfter({}, list, undefined)).toBeNull();
  });
});
