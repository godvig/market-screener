import { describe, expect, it } from "vitest";
import { DEMO_NO_MATCH, addSuggestions, fieldKey, keepHighlight, matchesFilter, searchNote, stepHighlight } from "./search";

const hit = (symbol: string, name = symbol) => ({ symbol, name, exchange: "STO" });

describe("one search field: filtering", () => {
  it("keeps rows whose symbol or name contains the text, ignoring case", () => {
    expect(matchesFilter("SAND.ST", "Sandvik AB", "sand")).toBe(true);
    expect(matchesFilter("VOLV-B.ST", "Volvo", "VOLVO")).toBe(true);
    expect(matchesFilter("SAND.ST", "Sandvik AB", "tesla")).toBe(false);
  });
  it("shows everything when the field is empty or blank", () => {
    expect(matchesFilter("SAND.ST", "Sandvik AB", "")).toBe(true);
    expect(matchesFilter("SAND.ST", "Sandvik AB", "   ")).toBe(true);
  });
});

describe("one search field: what it offers to add", () => {
  it("offers search hits that are not in the list", () => {
    const out = addSuggestions([hit("TSLA", "Tesla"), hit("TL0.DE", "Tesla (Xetra)")], ["SAND.ST"], "Tesla");
    expect(out.map((s) => s.symbol)).toEqual(["TSLA", "TL0.DE"]);
  });
  it("never offers a stock already in the list, whatever its case", () => {
    const out = addSuggestions([hit("SAND.ST", "Sandvik"), hit("SAND.OL")], ["sand.st"], "Sandvik");
    expect(out.map((s) => s.symbol)).not.toContain("SAND.ST");
    expect(out.map((s) => s.symbol)).toContain("SAND.OL");
  });
  it("offers nothing when every match is already listed", () => {
    expect(addSuggestions([hit("SAND.ST")], ["SAND.ST"], "SAND.ST")).toEqual([]);
  });
  it("offers a typed ticker the search did not find, last and marked as typed", () => {
    const out = addSuggestions([hit("TSLA")], [], "brk-b");
    expect(out.at(-1)).toMatchObject({ symbol: "BRK-B", asTyped: true });
  });
  it("does not offer the typed text again when the search returned it or the list has it", () => {
    expect(addSuggestions([hit("TSLA")], [], "tsla").filter((s) => s.asTyped)).toEqual([]);
    expect(addSuggestions([], ["TSLA"], "tsla")).toEqual([]);
  });
  it("does not treat a phrase or a plain lower-case word as a ticker", () => {
    expect(addSuggestions([], [], "atlas copco").filter((s) => s.asTyped)).toEqual([]);
    expect(addSuggestions([], [], "tesla").filter((s) => s.asTyped)).toEqual([]);
  });
  it("treats capitals or an exchange suffix as a ticker", () => {
    expect(addSuggestions([], [], "NOKIA").at(-1)).toMatchObject({ symbol: "NOKIA", asTyped: true });
    expect(addSuggestions([], [], "sand.st").at(-1)).toMatchObject({ symbol: "SAND.ST", asTyped: true });
  });
});

describe("one search field: keys", () => {
  it("Enter with nothing highlighted adds nothing, even with text and suggestions", () => {
    expect(fieldKey("Enter", { text: "Tesla", active: -1, count: 3 })).toEqual({ type: "none" });
    expect(fieldKey("Enter", { text: "TSLA", active: -1, count: 0 })).toEqual({ type: "none" });
  });
  it("arrow down then Enter adds the highlighted suggestion", () => {
    const down = fieldKey("ArrowDown", { text: "Tesla", active: -1, count: 2 });
    expect(down).toEqual({ type: "move", active: 0 });
    expect(fieldKey("Enter", { text: "Tesla", active: 0, count: 2 })).toEqual({ type: "add", index: 0 });
  });
  it("arrows stay within the suggestions, and up from the first goes back to the text", () => {
    expect(fieldKey("ArrowDown", { text: "x", active: 1, count: 2 })).toEqual({ type: "move", active: 1 });
    expect(fieldKey("ArrowUp", { text: "x", active: 0, count: 2 })).toEqual({ type: "move", active: -1 });
    expect(fieldKey("ArrowUp", { text: "x", active: -1, count: 2 })).toEqual({ type: "none" });
  });
  it("Esc clears the text, a second Esc leaves the field", () => {
    expect(fieldKey("Escape", { text: "Tesla", active: 0, count: 2 })).toEqual({ type: "clear" });
    expect(fieldKey("Escape", { text: "", active: -1, count: 0 })).toEqual({ type: "leave" });
  });
});

describe("row highlight", () => {
  const rows = ["A", "B", "C"];
  it("down starts at the first row, up at the last, and both stop at the ends", () => {
    expect(stepHighlight(null, rows, 1)).toBe("A");
    expect(stepHighlight(null, rows, -1)).toBe("C");
    expect(stepHighlight("C", rows, 1)).toBe("C");
    expect(stepHighlight("A", rows, -1)).toBe("A");
    expect(stepHighlight("B", rows, 1)).toBe("C");
  });
  it("survives a sort: the same stock stays highlighted at its new place", () => {
    expect(keepHighlight("B", ["C", "B", "A"])).toBe("B");
  });
  it("moves to the first row when a filter hides the stock, and stays empty with no rows", () => {
    expect(keepHighlight("B", ["A", "C"])).toBe("A");
    expect(keepHighlight("B", [])).toBe(null);
  });
  it("no highlight stays none until a key is pressed", () => {
    expect(keepHighlight(null, rows)).toBe(null);
    expect(stepHighlight("A", [], 1)).toBe(null);
  });
});

describe("the demo search", () => {
  it("offers no typed ticker, only catalogue hits", () => {
    expect(addSuggestions([], [], "TES", { asTyped: false })).toEqual([]);
    expect(addSuggestions([], [], "TES").map((h) => h.symbol)).toEqual(["TES"]);
  });

  it("says there is no match once the empty answer is back, in the demo only", () => {
    expect(searchNote("qqqzz", "qqqzz", 0, true)).toBe(DEMO_NO_MATCH);
    expect(searchNote("qqqzz", "qqqz", 0, true)).toBeNull(); // still searching
    expect(searchNote("qqqzz", "qqqzz", 0, false)).toBeNull(); // a live install offers the text instead
    expect(searchNote("tes", "tes", 1, true)).toBeNull();
    expect(searchNote("t", "t", 0, true)).toBeNull();
  });
});
