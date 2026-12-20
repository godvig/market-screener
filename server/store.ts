// Saves the user's categories, watchlists and column choices to
// data/store.json, so they survive browser resets and work in any browser
// on this machine. Older data/watchlists.json files are migrated.
//
// Two devices (say a phone and a computer) share this one file, so every
// write carries the revision it was based on. `rev` is a counter stored next
// to the lists in store.json (a file without it counts as 0); a write based
// on an older revision is refused instead of erasing the other device's
// changes. Before a write, the previous file is copied to data/backups/.
import { copyFile, mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { normaliseInvestmentType } from "../shared/investmentTypes";
import { parseScorecards } from "../shared/scorecardIO";
import {
  FUNDAMENTAL_KEYS,
  type FundamentalKey,
  type ImportedFigures,
  type ImportMapping,
  type ImportTarget,
  type ListGroup,
  type StockMeta,
  type UserSettings,
  type UserStore,
  type Watchlist,
} from "../shared/types";

/** What is on disk: the store (null when nothing has been saved yet) and its revision. */
export interface StoreFile {
  store: UserStore | null;
  rev: number;
}

export type SaveResult = { saved: true; store: UserStore; rev: number } | { saved: false; current: StoreFile };

/** At most one backup per this interval; edits in a burst share one. */
export const BACKUP_INTERVAL_MS = 10 * 60_000;
/** Backups kept; older ones are deleted. */
export const BACKUPS_KEPT = 20;

const revOf = (raw: unknown) => {
  const rev = (raw as { rev?: unknown } | null)?.rev;
  return typeof rev === "number" && Number.isSafeInteger(rev) && rev >= 0 ? rev : 0;
};

/** store-2026-12-20T21-05-00-000Z.json: sorts by name in time order and is a valid file name everywhere. */
const backupName = (d: Date) => `store-${d.toISOString().replace(/[:.]/g, "-")}.json`;
const BACKUP_RE = /^store-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/;
const backupTime = (name: string) =>
  Date.parse(name.slice(6, -5).replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, "T$1:$2:$3.$4Z"));

/**
 * The store in one data folder. Writes are queued one at a time, so the
 * revision check and the write that follows it can't interleave with
 * another request's.
 */
export function storeAt(dir: string, now: () => Date = () => new Date()) {
  const file = path.join(dir, "store.json");
  const legacyFile = path.join(dir, "watchlists.json");
  const backups = path.join(dir, "backups");
  let queue: Promise<unknown> = Promise.resolve();

  /**
   * A missing file means nothing has been saved yet. A file that exists but
   * can't be read or parsed is an error, never "empty": an empty answer
   * would invite a client to start over and save on top of it.
   */
  async function read(): Promise<StoreFile> {
    for (const f of [file, legacyFile]) {
      let text: string;
      try {
        text = await readFile(f, "utf8");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw err;
      }
      const raw = JSON.parse(text) as unknown;
      return { store: parseStore(raw), rev: f === file ? revOf(raw) : 0 };
    }
    return { store: null, rev: 0 };
  }

  /** Copies the current file to backups/ unless the newest backup is recent, then keeps the newest few. */
  async function backup() {
    let names: string[];
    try {
      names = (await readdir(backups)).filter((n) => BACKUP_RE.test(n)).sort();
    } catch {
      names = [];
    }
    const at = now();
    const newest = names.at(-1);
    const age = newest ? at.getTime() - backupTime(newest) : Infinity;
    if (age >= 0 && age < BACKUP_INTERVAL_MS) return; // (a backup from the future, after a clock change, doesn't count)
    try {
      await stat(file);
    } catch {
      return; // nothing saved yet, nothing to keep
    }
    await mkdir(backups, { recursive: true });
    await copyFile(file, path.join(backups, backupName(at)));
    names.push(backupName(at));
    for (const old of names.slice(0, Math.max(0, names.length - BACKUPS_KEPT))) {
      await unlink(path.join(backups, old)).catch(() => {});
    }
  }

  /** Saves `store` if `baseRev` is still the current revision; otherwise returns what is there now. */
  function save(store: UserStore, baseRev: number): Promise<SaveResult> {
    const run = async (): Promise<SaveResult> => {
      const current = await read();
      if (current.rev !== baseRev) return { saved: false, current };
      const rev = current.rev + 1;
      await mkdir(dir, { recursive: true });
      // Best effort: a backup that can't be made (disk full, permissions) must not block the save itself.
      await backup().catch((err) => console.error(`No backup of store.json: ${(err as Error).message}`));
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        await writeFile(tmp, JSON.stringify({ ...store, rev }, null, 2));
        await rename(tmp, file); // atomic replace: never a half-written file
      } catch (err) {
        await unlink(tmp).catch(() => {});
        throw err;
      }
      return { saved: true, store, rev };
    };
    const result = queue.then(run, run);
    queue = result.catch(() => {});
    return result;
  }

  return { read, save, file, backups };
}

/** The revision as an HTTP entity tag. */
export const etag = (rev: number) => `"${rev}"`;
/** `"3"` → 3 (also `W/"3"`, in case a proxy weakened the tag); anything else (missing, a list, *) → undefined. */
export const parseIfMatch = (header: string | undefined) => {
  const m = /^\s*(?:W\/)?"(\d{1,15})"\s*$/.exec(header ?? "");
  return m ? Number(m[1]) : undefined;
};

const defaultStore = storeAt(path.resolve(process.env.DATA_DIR ?? "data"));

/** The saved store and its revision. Throws when the file exists but can't be read. */
export const readStoreFile = () => defaultStore.read();
/** Saves when `baseRev` matches what is on disk. */
export const saveStore = (store: UserStore, baseRev: number) => defaultStore.save(store, baseRev);

/** The saved store for reading figures; null when nothing is saved or it can't be read. */
export async function readStore(): Promise<UserStore | null> {
  try {
    return (await defaultStore.read()).store;
  } catch {
    return null;
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Validates and normalises input; accepts the v1 format (array of lists). Throws on bad shape. */
export function parseStore(input: unknown): UserStore {
  const raw = Array.isArray(input) ? { lists: input, groups: [] } : (input as Record<string, unknown>);
  if (!raw || typeof raw !== "object") throw new Error("Expected an object");

  const groupsIn = Array.isArray(raw.groups) ? raw.groups : [];
  const groups: ListGroup[] = groupsIn.slice(0, 50).map((g, i) => {
    const o = (g ?? {}) as Record<string, unknown>;
    const id = str(o.id, 40);
    const name = str(o.name, 60);
    if (!id || !name) throw new Error(`Category ${i} needs id and name`);
    return { id, name, ...(o.collapsed ? { collapsed: true } : {}) };
  });
  const groupIds = new Set(groups.map((g) => g.id));

  const listsIn = raw.lists;
  if (!Array.isArray(listsIn) || listsIn.length === 0 || listsIn.length > 200) {
    throw new Error("Expected 1–200 watchlists");
  }
  const lists: Watchlist[] = listsIn.map((l, i) => {
    const o = (l ?? {}) as Record<string, unknown>;
    const id = str(o.id, 40);
    const name = str(o.name, 60);
    if (!id) throw new Error(`Watchlist ${i} has no id`);
    if (!name) throw new Error(`Watchlist ${i} has no name`);
    if (!Array.isArray(o.symbols)) throw new Error(`Watchlist ${i} has no symbols array`);
    const symbols = [
      ...new Set(o.symbols.filter((s): s is string => typeof s === "string").map((s) => s.trim().toUpperCase())),
    ]
      .filter(Boolean)
      .slice(0, 300);
    const groupId = typeof o.groupId === "string" && groupIds.has(o.groupId) ? o.groupId : undefined;
    const scorecardId = str(o.scorecardId, 40) || undefined;
    return { id, name, symbols, ...(groupId ? { groupId } : {}), ...(scorecardId ? { scorecardId } : {}) };
  });

  const columns = Array.isArray(raw.columns)
    ? raw.columns.filter((c): c is string => typeof c === "string").slice(0, 60)
    : undefined;

  const stocks = parseStocks(raw.stocks);
  const settings = parseSettings(raw.settings);
  const imported = parseImported(raw.imported);
  const importMappings = parseMappings(raw.importMappings);
  const scorecards = parseScorecards(raw.scorecards);

  return {
    version: 2,
    groups,
    lists,
    ...(columns ? { columns } : {}),
    ...(stocks ? { stocks } : {}),
    ...(settings ? { settings } : {}),
    ...(imported ? { imported } : {}),
    ...(importMappings ? { importMappings } : {}),
    ...(scorecards ? { scorecards } : {}),
  };
}

const KEYS = new Set<string>(FUNDAMENTAL_KEYS);
const TARGETS = new Set<string>([...FUNDAMENTAL_KEYS, "id.ticker", "id.name", "id.isin"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Imported key figures: known keys only, finite numbers, a source and a date. */
function parseImported(input: unknown): Record<string, ImportedFigures> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: Record<string, ImportedFigures> = {};
  for (const [sym, figs] of Object.entries(input as Record<string, unknown>).slice(0, 10_000)) {
    if (!figs || typeof figs !== "object") continue;
    const f: ImportedFigures = {};
    for (const [k, v] of Object.entries(figs as Record<string, unknown>)) {
      const o = (v ?? {}) as Record<string, unknown>;
      if (!KEYS.has(k) || typeof o.v !== "number" || !Number.isFinite(o.v) || typeof o.at !== "string" || !DATE.test(o.at)) continue;
      f[k as FundamentalKey] = { v: o.v, src: str(o.src, 160) || "import", at: o.at };
    }
    const key = sym.trim().toUpperCase().slice(0, 40);
    if (key && Object.keys(f).length) out[key] = f;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Saved column mappings, keyed by header hash. */
function parseMappings(input: unknown): Record<string, ImportMapping> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: Record<string, ImportMapping> = {};
  for (const [hash, v] of Object.entries(input as Record<string, unknown>).slice(0, 50)) {
    const o = (v ?? {}) as Record<string, unknown>;
    if (!/^[0-9a-f]{1,16}$/.test(hash) || !Array.isArray(o.headers) || !Array.isArray(o.columns)) continue;
    const headers = o.headers.slice(0, 300).map((h) => str(h, 120));
    const columns = headers.map((_, i) => {
      const c = (o.columns as unknown[])[i];
      return typeof c === "string" && TARGETS.has(c) ? (c as ImportTarget) : null;
    });
    const scales: Record<number, number> = {};
    for (const [i, f] of Object.entries((o.scales ?? {}) as Record<string, unknown>)) {
      if (/^\d+$/.test(i) && typeof f === "number" && f > 0 && Number.isFinite(f)) scales[Number(i)] = f;
    }
    const suffix = typeof o.suffix === "string" && /^(\.[A-Z]{1,3})?$/.test(o.suffix) ? o.suffix : undefined;
    out[hash] = { headers, columns, ...(Object.keys(scales).length ? { scales } : {}), ...(suffix != null ? { suffix } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}

function parseSettings(input: unknown): UserSettings | undefined {
  if (!input || typeof input !== "object") return undefined;
  const o = input as Record<string, unknown>;
  const out: UserSettings = {};
  if (typeof o.trafficLights === "boolean") out.trafficLights = o.trafficLights;
  if (typeof o.smoothScoring === "boolean") out.smoothScoring = o.smoothScoring;
  if (typeof o.minCoverage === "number" && Number.isFinite(o.minCoverage)) out.minCoverage = Math.min(100, Math.max(0, Math.round(o.minCoverage)));
  if (typeof o.importMaxAgeDays === "number" && Number.isFinite(o.importMaxAgeDays)) {
    out.importMaxAgeDays = Math.min(3650, Math.max(1, Math.round(o.importMaxAgeDays)));
  }
  if (typeof o.trendDays === "number" && [30, 91, 182, 365].includes(o.trendDays)) out.trendDays = o.trendDays;
  return Object.keys(out).length ? out : undefined;
}

/** Per-ticker notes and assessments; unknown fields are dropped, text is length-limited. */
function parseStocks(input: unknown): Record<string, StockMeta> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: Record<string, StockMeta> = {};
  for (const [sym, v] of Object.entries(input as Record<string, unknown>).slice(0, 5000)) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const m: StockMeta = {};
    for (const k of ["name", "sector", "niche", "country", "investmentType"] as const) {
      const t = str(o[k], 120);
      if (t) m[k] = k === "investmentType" ? normaliseInvestmentType(t) : t;
    }
    const note = typeof o.note === "string" ? o.note.slice(0, 20_000) : "";
    if (note.trim()) m.note = note;
    if (o.assessments && typeof o.assessments === "object") {
      const a: Record<string, number> = {};
      for (const [k, n] of Object.entries(o.assessments as Record<string, unknown>)) {
        if (typeof n === "number" && n >= 0 && n <= 3 && /^[a-zA-Z]{1,40}$/.test(k)) a[k] = Math.round(n);
      }
      if (Object.keys(a).length) m.assessments = a;
    }
    const key = sym.trim().toUpperCase().slice(0, 40);
    if (key && Object.keys(m).length) out[key] = m;
  }
  return Object.keys(out).length ? out : undefined;
}
