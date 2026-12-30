import { describe, expect, it } from "vitest";
import { backupHint, countStore, parseBackup, toBackup } from "./backup";
import type { UserStore } from "./types";

const at = "2026-12-01";
const full: UserStore = {
  version: 2,
  groups: [{ id: "g", name: "Sweden", collapsed: true }, { id: "h", name: "Empty" }],
  lists: [
    { id: "a", name: "Dividend", symbols: ["VOLV-B.ST", "AAPL"], groupId: "g", scorecardId: "custom-x" },
    { id: "b", name: "Growth", symbols: [] },
  ],
  columns: ["price", "score.custom-x"],
  stocks: { AAPL: { note: "  mine\n", assessments: { outlook: 3 } }, "VOLV-B.ST": { sector: "Industry" } },
  settings: { trafficLights: false, smoothScoring: true, minCoverage: 50, importMaxAgeDays: 90, trendDays: 30 },
  imported: { AAPL: { pe: { v: 14.2, src: "import: made-up.csv", at } } },
  importMappings: { "1a2b": { headers: ["Name", "P/E", "X"], columns: ["id.name", "pe", null], scales: { 1: 100 }, suffix: ".ST" } },
  scorecards: [{ id: "custom-x", name: "Mine", description: "", origin: "Your own scorecard", criteria: [{ id: "c1", label: "P/E", metric: "pe", tiers: [{ lt: 15, points: 1 }, { points: 0 }], weight: 2 }] }],
};
const now = new Date("2026-12-30T14:20:00.000Z");
const text = (v: unknown) => JSON.stringify(v);
const file = (patch: object = {}) => ({ ...toBackup(full, now), ...patch });
const withStore = (patch: object) => text(file({ store: { ...full, ...patch } }));

describe("a full backup", () => {
  it("holds the whole store, and comes back as it was", () => {
    const b = toBackup(full, now);
    expect(b).toMatchObject({ format: "market-screener-backup", version: 1, exportedAt: "2026-12-30T14:20:00.000Z" });
    expect(parseBackup(text(b), "x.json")).toEqual({ store: full, savedAt: "2026-12-30T14:20:00.000Z" });
  });

  it("can be restored even when the store held things the server would have cleaned", () => {
    const messy = { ...full, rev: 7, lists: [{ id: "a", name: `${"x".repeat(59)} y`, symbols: ["aapl", "AAPL", ""], groupId: "gone" }], stocks: { AAPL: {} } } as UserStore;
    const b = toBackup(messy, now);
    expect(b.store).not.toHaveProperty("rev");
    expect(parseBackup(text(b), "x.json").store.lists[0].symbols).toEqual(["AAPL"]);
  });

  it("accepts the server's own copies, dated by their name", () => {
    const copy = text({ ...full, rev: 12 });
    expect(parseBackup(copy, "store-2026-12-20T21-05-00-000Z.json")).toEqual({ store: full, savedAt: "2026-12-20T21:05:00.000Z" });
    expect(parseBackup(copy, "store.json")).toEqual({ store: full, savedAt: undefined });
  });

  it("refuses other files and says what they are", () => {
    expect(() => parseBackup("{ half a file", "x.json")).toThrow("not a Market Screener backup");
    expect(() => parseBackup(text(null), "x.json")).toThrow("not a Market Screener backup");
    expect(() => parseBackup(text({ hello: 1 }), "x.json")).toThrow("not a Market Screener backup");
    expect(() => parseBackup(text(full.lists), "x.json")).toThrow("exported lists");
    expect(() => parseBackup(text({ format: "market-dashboard-import", version: 1, lists: [] }), "x.json")).toThrow("Use Import");
    expect(() => parseBackup(text({ format: "market-screener-scorecard", version: 1 }), "x.json")).toThrow("a scorecard");
  });

  it("refuses a newer format, whichever version number is the newer one", () => {
    expect(() => parseBackup(text(file({ version: 2 })), "x.json")).toThrow("newer version of Market Screener");
    expect(() => parseBackup(withStore({ version: 3 }), "x.json")).toThrow("newer version of Market Screener");
    expect(() => parseBackup(text({ ...full, version: 3, rev: 1 }), "store.json")).toThrow("newer version of Market Screener");
    expect(() => parseBackup(text(file({ version: "1" })), "x.json")).toThrow("damaged");
  });

  it("refuses a damaged file instead of restoring part of it", () => {
    expect(() => parseBackup(text(file({ store: undefined })), "x.json")).toThrow("damaged");
    expect(() => parseBackup(withStore({ lists: [] }), "x.json")).toThrow("damaged");
    expect(() => parseBackup(withStore({ scorecards: [...full.scorecards!, { id: "custom-y", name: "Broken", criteria: [{ metric: "gone", tiers: [{ points: 1 }] }] }] }), "x.json")).toThrow("scorecards");
    expect(() => parseBackup(withStore({ stocks: "oops" }), "x.json")).toThrow("stocks");
    expect(() => parseBackup(withStore({ imported: { AAPL: { pe: { v: "14", src: "x", at } } } }), "x.json")).toThrow("imported");
    expect(() => parseBackup(withStore({ somethingNew: { a: 1 } }), "x.json")).toThrow("somethingNew");
  });

  it("counts what would be replaced", () => {
    expect(countStore(full)).toEqual({ lists: 2, groups: 2, notes: 1, assessed: 1, scorecards: 1, imported: 1 });
  });

  it("is recognised by Import, which would otherwise duplicate its lists", () => {
    expect(backupHint(toBackup(full, now))).toContain("Restore from backup");
    expect(backupHint({ ...full, rev: 3 })).toContain("Restore from backup");
    expect(backupHint(full.lists)).toBeUndefined();
    expect(backupHint({ lists: full.lists })).toBeUndefined();
  });
});
