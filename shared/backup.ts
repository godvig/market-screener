// "Back up everything": one JSON file with the whole store, and the checks
// before one is restored. A restore replaces everything, so a file is taken
// whole or not at all.
import { SCORECARD_FILE_FORMAT } from "./scorecardIO";
import { parseStore } from "./parseStore";
import type { UserStore } from "./types";

export const BACKUP_FORMAT = "market-screener-backup";
/** Raise it when an older app would lose something by reading the file. */
export const BACKUP_VERSION = 1;
const STORE_VERSION = 2;

/**
 * The store sits in a field of its own, not at the top level: Import takes any
 * object with `lists` for exported lists and would add them all again.
 */
export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  store: UserStore;
}

/** A checked backup, ready to restore. */
export interface Backup {
  store: UserStore;
  /** When it was made (ISO time), if the file says. */
  savedAt?: string;
}

/** Cleaned the way the server cleans a save, so that the file passes its own check later. */
export const toBackup = (store: UserStore, now = new Date()): BackupFile => ({
  format: BACKUP_FORMAT,
  version: BACKUP_VERSION,
  exportedAt: now.toISOString(),
  store: parseStore(store),
});

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** One of the server's own copies (data/backups/): a bare store, with the server's revision in it. */
const isServerCopy = (o: Obj) =>
  o.format === undefined && typeof o.version === "number" && o.version >= STORE_VERSION && Array.isArray(o.groups) && Array.isArray(o.lists);

/** What Import says about a backup, or undefined when the file isn't one. */
export const backupHint = (data: unknown): string | undefined =>
  isObj(data) && (data.format === BACKUP_FORMAT || isServerCopy(data))
    ? "This is a backup of everything. Use “Restore from backup…” in the ⋯ menu."
    : undefined;

/** store-2026-12-20T21-05-00-000Z.json → the time in it. */
function timeInName(fileName: string): string | undefined {
  const m = /^store-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(fileName);
  return m ? isoTime(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : undefined;
}
const isoTime = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : undefined);

const isEmpty = (v: unknown) => v == null || v === "" || v === false || (typeof v === "object" && Object.keys(v as object).length === 0);

/** The first thing in `raw` that the check left out of `clean`, as a path like "scorecards[2]". The check drops what it can't use. */
function dropped(raw: unknown, clean: unknown, path = ""): string | undefined {
  if (raw == null || isEmpty(raw)) return undefined;
  if (typeof raw !== "object") return clean === undefined ? path : undefined;
  if (typeof clean !== "object" || clean === null || Array.isArray(raw) !== Array.isArray(clean)) return path;
  if (Array.isArray(raw) && raw.length !== (clean as unknown[]).length) return path;
  for (const [k, v] of Object.entries(raw)) {
    const c = clean as Obj;
    // Tickers are stored in upper case.
    const found = dropped(v, Object.hasOwn(c, k) ? c[k] : c[k.trim().toUpperCase()], Array.isArray(raw) ? `${path}[${Number(k) + 1}]` : path ? `${path}.${k}` : k);
    if (found) return found;
  }
  return undefined;
}

const NOT_A_BACKUP = "This is not a Market Screener backup.";
const NEWER = "This backup was made by a newer version of Market Screener. Update the app first.";
const damaged = (why: string) => new Error(`This backup is damaged (${why}), so nothing was restored.`);

/** Reads a backup file, or one of the server's own copies. Throws with a message for the user when it can't be restored whole. */
export function parseBackup(text: string, fileName: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${NOT_A_BACKUP} It can't be read as JSON; it may be cut short.`);
  }
  if (Array.isArray(data)) throw new Error(`${NOT_A_BACKUP} It looks like exported lists. Use Import for those.`);
  if (!isObj(data)) throw new Error(NOT_A_BACKUP);
  if (data.format === "market-dashboard-import") throw new Error(`${NOT_A_BACKUP} It holds lists to add. Use Import for those.`);
  if (data.format === SCORECARD_FILE_FORMAT) throw new Error(`${NOT_A_BACKUP} It is a scorecard. Import it under Scorecards.`);

  const own = data.format === BACKUP_FORMAT;
  if (!own && !isServerCopy(data)) throw new Error(NOT_A_BACKUP);
  if (own) {
    if (typeof data.version !== "number") throw damaged("it has no version number");
    if (data.version > BACKUP_VERSION) throw new Error(NEWER);
    if (data.version !== BACKUP_VERSION) throw damaged(`unknown version ${data.version}`);
  }
  const raw = own ? data.store : data;
  if (!isObj(raw)) throw damaged("it holds no lists");
  if (typeof raw.version === "number" && raw.version > STORE_VERSION) throw new Error(NEWER);

  let store: UserStore;
  try {
    store = parseStore(raw);
  } catch (e) {
    throw damaged((e as Error).message);
  }
  const lost = dropped({ ...raw, rev: undefined }, store);
  if (lost) throw damaged(`“${lost}” can't be read`);
  return { store, savedAt: own ? isoTime(data.exportedAt) : timeInName(fileName) };
}

/** How much a store holds, to show what a restore replaces. */
export function countStore(s: UserStore) {
  const stocks = Object.values(s.stocks ?? {});
  return {
    lists: s.lists.length,
    groups: s.groups.length,
    notes: stocks.filter((m) => m.note?.trim()).length,
    assessed: stocks.filter((m) => Object.keys(m.assessments ?? {}).length).length,
    scorecards: s.scorecards?.length ?? 0,
    imported: Object.keys(s.imported ?? {}).length,
  };
}
