import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { UserStore } from "../shared/types";
import { BACKUPS_KEPT, parseIfMatch, parseStore, storeAt } from "./store";

describe("parseStore", () => {
  it("normalises symbols and trims names", () => {
    const s = parseStore({
      version: 2,
      groups: [{ id: "g1", name: " Utdelning " }],
      lists: [{ id: "a", name: "  Utdelare ", symbols: ["volv-b.st", "VOLV-B.ST", " aapl ", 3, ""], groupId: "g1" }],
    });
    expect(s.groups).toEqual([{ id: "g1", name: "Utdelning" }]);
    expect(s.lists[0]).toEqual({ id: "a", name: "Utdelare", symbols: ["VOLV-B.ST", "AAPL"], groupId: "g1" });
  });

  it("migrates the old array format", () => {
    const s = parseStore([{ id: "a", name: "My watchlist", symbols: ["AAPL"] }]);
    expect(s).toEqual({ version: 2, groups: [], lists: [{ id: "a", name: "My watchlist", symbols: ["AAPL"] }] });
  });

  it("drops references to categories that don't exist", () => {
    const s = parseStore({ groups: [], lists: [{ id: "a", name: "x", symbols: [], groupId: "gone" }] });
    expect(s.lists[0].groupId).toBeUndefined();
  });

  it("keeps column choices", () => {
    expect(parseStore({ lists: [{ id: "a", name: "x", symbols: [] }], columns: ["price", "pe", 7] }).columns).toEqual(["price", "pe"]);
  });

  it("keeps stock notes and assessments, drops junk", () => {
    const s = parseStore({
      lists: [{ id: "a", name: "x", symbols: [] }],
      stocks: {
        "volv-b.st": { sector: "Industri", niche: "Lantbruk & Tunga Byggmaskiner", investmentType: "Bronze horse", note: "Bra bolag", assessments: { trendSector: 3, outlook: 9, "bad key!": 1 }, evil: "x" },
        EMPTY: {},
      },
      settings: { trafficLights: false },
    });
    expect(s.stocks).toEqual({
      "VOLV-B.ST": { sector: "Industri", niche: "Lantbruk & Tunga Byggmaskiner", investmentType: "Bronze horse", note: "Bra bolag", assessments: { trendSector: 3 } },
    });
    expect(s.settings).toEqual({ trafficLights: false });
  });

  it("rejects bad input", () => {
    expect(() => parseStore({ lists: [] })).toThrow();
    expect(() => parseStore({ lists: [{ id: "a", name: "", symbols: [] }] })).toThrow();
    expect(() => parseStore("nope")).toThrow();
  });
  it("keeps imported figures and mappings, dropping anything malformed", () => {
    const s = parseStore({
      version: 2,
      groups: [],
      lists: [{ id: "a", name: "L", symbols: ["GNUG-B.ST"] }],
      settings: { importMaxAgeDays: 90.4 },
      imported: {
        "gnug-b.st": {
          pe: { v: 14.2, src: "import: s.csv", at: "2026-11-13" },
          roe: { v: "21", src: "import: s.csv", at: "2026-11-13" }, // not a number
          bogus: { v: 1, src: "x", at: "2026-11-13" }, // unknown key
          pb: { v: 3.1, src: "import: s.csv", at: "yesterday" }, // bad date
        },
      },
      importMappings: {
        "1a2b3c4d": { headers: ["Bolag", "P/E", "X"], columns: ["id.name", "pe", "drop table"], scales: { 1: 100, x: 2 }, suffix: ".ST" },
        "not-a-hash!": { headers: [], columns: [] },
      },
    });
    expect(s.settings).toEqual({ importMaxAgeDays: 90 });
    expect(s.imported).toEqual({ "GNUG-B.ST": { pe: { v: 14.2, src: "import: s.csv", at: "2026-11-13" } } });
    expect(s.importMappings).toEqual({ "1a2b3c4d": { headers: ["Bolag", "P/E", "X"], columns: ["id.name", "pe", null], scales: { 1: 100 }, suffix: ".ST" } });
  });
  it("keeps custom scorecards and list lenses", () => {
    const card = { id: "custom-x", name: "Mine", description: "", criteria: [{ metric: "pe", tiers: [{ lt: 15, points: 1 }, { points: 0 }] }] };
    const s = parseStore({
      version: 2,
      groups: [],
      lists: [{ id: "a", name: "A", symbols: ["AAPL"], scorecardId: "custom-x" }],
      scorecards: [card, { name: "broken" }],
    });
    expect(s.lists[0].scorecardId).toBe("custom-x");
    expect(s.scorecards?.map((c) => c.id)).toEqual(["custom-x"]);
  });
});

// --- revision check, migration and backups (synthetic data in a temp folder) ---

const list = (name: string, symbols: string[] = ["AAA"]) => ({ version: 2 as const, groups: [], lists: [{ id: name, name, symbols }] });

describe("the store file", () => {
  let dir: string;
  let clock: number;
  const at = () => new Date(clock);
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "ms-store-"));
    clock = Date.UTC(2026, 11, 20, 12, 0, 0);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("is empty at revision 0 before anything is saved", async () => {
    expect(await storeAt(dir).read()).toEqual({ store: null, rev: 0 });
  });

  it("reads a store.json written before revisions as revision 0, and the first save makes it 1", async () => {
    const old: UserStore = { version: 2, groups: [{ id: "g", name: "Sweden" }], lists: [{ id: "a", name: "Mine", symbols: ["AAA", "BBB"], groupId: "g" }] };
    await writeFile(path.join(dir, "store.json"), JSON.stringify(old, null, 2));
    const s = storeAt(dir, at);
    const before = await s.read();
    expect(before).toEqual({ store: old, rev: 0 });

    const r = await s.save({ ...old, lists: [...old.lists, { id: "b", name: "More", symbols: [] }] }, 0);
    expect(r.saved && r.rev).toBe(1);
    const onDisk = JSON.parse(await readFile(path.join(dir, "store.json"), "utf8"));
    expect(onDisk.rev).toBe(1);
    expect(onDisk.lists.map((l: { name: string }) => l.name)).toEqual(["Mine", "More"]);
    expect((await s.read()).rev).toBe(1);
  });

  it("still migrates the old watchlists.json", async () => {
    await writeFile(path.join(dir, "watchlists.json"), JSON.stringify([{ id: "a", name: "Old", symbols: ["AAA"] }]));
    const { store, rev } = await storeAt(dir).read();
    expect(rev).toBe(0);
    expect(store?.lists[0].name).toBe("Old");
  });

  it("refuses a save based on an older revision and hands back what is there", async () => {
    const s = storeAt(dir, at);
    await s.save(list("phone"), 0); // rev 1
    const late = await s.save(list("computer"), 0);
    expect(late).toMatchObject({ saved: false, current: { rev: 1, store: { lists: [{ name: "phone" }] } } });
    expect((await s.read()).store?.lists[0].name).toBe("phone");
  });

  it("lets only one of two saves on the same revision through", async () => {
    const s = storeAt(dir, at);
    const [a, b] = await Promise.all([s.save(list("one"), 0), s.save(list("two"), 0)]);
    expect([a.saved, b.saved].sort()).toEqual([false, true]);
    expect((await s.read()).rev).toBe(1);
  });

  it("treats an unreadable file as an error, never as empty, and leaves it alone", async () => {
    await writeFile(path.join(dir, "store.json"), "{ half a file");
    const s = storeAt(dir, at);
    await expect(s.read()).rejects.toThrow();
    await expect(s.save(list("x"), 0)).rejects.toThrow();
    expect(await readFile(path.join(dir, "store.json"), "utf8")).toBe("{ half a file");
  });

  it("writes through a temporary file and leaves none behind", async () => {
    const s = storeAt(dir, at);
    await s.save(list("a"), 0);
    await s.save(list("b"), 1);
    expect((await readdir(dir)).filter((n) => n.includes("tmp"))).toEqual([]);
  });

  it("keeps a backup of the previous file, at most one per ten minutes, the newest 20", async () => {
    const s = storeAt(dir, at);
    await s.save(list("v1"), 0); // nothing to back up yet
    expect(await readdir(dir)).not.toContain("backups");

    await s.save(list("v2"), 1); // backs up v1
    let names = await readdir(s.backups);
    expect(names).toEqual(["store-2026-12-20T12-00-00-000Z.json"]);
    expect(JSON.parse(await readFile(path.join(s.backups, names[0]), "utf8")).lists[0].name).toBe("v1");

    clock += 9 * 60_000;
    await s.save(list("v3"), 2); // too soon for another
    expect(await readdir(s.backups)).toHaveLength(1);

    let rev = 3;
    for (let i = 0; i < 25; i++) {
      clock += 11 * 60_000;
      await s.save(list(`w${i}`), rev++);
    }
    names = (await readdir(s.backups)).sort();
    expect(names).toHaveLength(BACKUPS_KEPT);
    // The newest backup holds the store as it was before the last save.
    expect(JSON.parse(await readFile(path.join(s.backups, names.at(-1)!), "utf8")).lists[0].name).toBe("w23");
  });
});

describe("backups that can't be made", () => {
  it("don't block the save", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ms-store-"));
    try {
      const s = storeAt(dir);
      await s.save(list("v1"), 0);
      await writeFile(s.backups, "a file where the folder should be");
      const r = await s.save(list("v2"), 1);
      expect(r.saved).toBe(true);
      expect((await s.read()).store?.lists[0].name).toBe("v2");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("a save that must have a backup, as a restore does", () => {
  it("copies the file however recent the last backup is, and refuses to save without a copy", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ms-store-"));
    let clock = Date.UTC(2026, 11, 30, 12);
    const newest = async (s: ReturnType<typeof storeAt>) => JSON.parse(await readFile(path.join(s.backups, (await readdir(s.backups)).sort().at(-1)!), "utf8")).lists[0].name;
    try {
      const s = storeAt(dir, () => new Date(clock));
      expect((await s.save(list("v1"), 0, { backupNow: true })).saved).toBe(true); // nothing there to copy
      await s.save(list("v2"), 1);
      clock += 60_000;
      await s.save(list("v3"), 2); // too soon for the usual backup
      expect(await newest(s)).toBe("v1");
      clock += 60_000;
      // A refused save makes no copy.
      expect((await s.save(list("late"), 1, { backupNow: true })).saved).toBe(false);
      expect(await newest(s)).toBe("v1");
      expect((await s.save(list("restored"), 3, { backupNow: true })).saved).toBe(true);
      expect(await newest(s)).toBe("v3");

      await rm(s.backups, { recursive: true });
      await writeFile(s.backups, "a file where the folder should be");
      await expect(s.save(list("again"), 4, { backupNow: true })).rejects.toThrow("no backup copy");
      expect(await s.read()).toMatchObject({ rev: 4, store: { lists: [{ name: "restored" }] } });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("If-Match", () => {
  it("reads a strong revision tag and nothing else", () => {
    expect(parseIfMatch('"0"')).toBe(0);
    expect(parseIfMatch(' "12" ')).toBe(12);
    expect(parseIfMatch('W/"3"')).toBe(3); // a proxy may weaken the tag
    expect(parseIfMatch(undefined)).toBeUndefined();
    expect(parseIfMatch("*")).toBeUndefined();
    expect(parseIfMatch('"1", "2"')).toBeUndefined();
    expect(parseIfMatch("3")).toBeUndefined();
  });
});
