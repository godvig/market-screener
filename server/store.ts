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
import { parseStore } from "../shared/parseStore";
import type { UserStore } from "../shared/types";

export { parseStore };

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

  /** Copies the current file to backups/, unless the newest backup is recent (`always` skips that check), then keeps the newest few. */
  async function backup(always = false) {
    let names: string[];
    try {
      names = (await readdir(backups)).filter((n) => BACKUP_RE.test(n)).sort();
    } catch {
      names = [];
    }
    const at = now();
    const newest = names.at(-1);
    const age = newest ? at.getTime() - backupTime(newest) : Infinity;
    if (!always && age >= 0 && age < BACKUP_INTERVAL_MS) return; // (a backup from the future, after a clock change, doesn't count)
    try {
      await stat(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      return; // nothing saved yet, nothing to keep
    }
    await mkdir(backups, { recursive: true });
    await copyFile(file, path.join(backups, backupName(at)));
    names.push(backupName(at));
    for (const old of names.slice(0, Math.max(0, names.length - BACKUPS_KEPT))) {
      await unlink(path.join(backups, old)).catch(() => {});
    }
  }

  /**
   * Saves `store` if `baseRev` is still the current revision; otherwise returns what is there now.
   * `backupNow` is for a save that replaces everything (a restore): it always
   * copies the file first, and saves nothing if that fails.
   */
  function save(store: UserStore, baseRev: number, { backupNow = false } = {}): Promise<SaveResult> {
    const run = async (): Promise<SaveResult> => {
      const current = await read();
      if (current.rev !== baseRev) return { saved: false, current };
      const rev = current.rev + 1;
      await mkdir(dir, { recursive: true });
      if (backupNow) {
        await backup(true).catch((err) => {
          throw new Error(`no backup copy of the current lists could be made (${(err as Error).message}), so nothing was changed`);
        });
      } else {
        // Best effort: a backup that can't be made (disk full, permissions) must not block an ordinary save.
        await backup().catch((err) => console.error(`No backup of store.json: ${(err as Error).message}`));
      }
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
export const saveStore = (store: UserStore, baseRev: number, opts?: { backupNow?: boolean }) => defaultStore.save(store, baseRev, opts);

/** The saved store for reading figures; null when nothing is saved or it can't be read. */
export async function readStore(): Promise<UserStore | null> {
  try {
    return (await defaultStore.read()).store;
  } catch {
    return null;
  }
}
