// Keeps the lists in step with the server when more than one device uses it.
//
// Rules, each guarding against a way the lists used to get lost:
// - Nothing is saved before a load has succeeded. If the first load fails the
//   app says it can't reach the server and shows nothing to edit, so a phone
//   that wakes up offline can't later save an empty or stale copy on top.
// - Every save names the revision it is based on. If another device saved in
//   between, the server refuses (409) and sends what it has; we take that and
//   say so, rather than erasing the other device's change.
// - This browser's copy (localStorage) is for recovery only. It is offered,
//   with a question first, and never sent on its own.
// Framework-free, so the rules can be tested without a browser.
import type { UserStore } from "../shared/types";

/** A store as loaded, with its revision (an ETag; null in the demo, which has no server). */
export interface Loaded {
  store: UserStore | null;
  rev: string | null;
}

export type SaveOutcome =
  | { status: "saved"; store: UserStore; rev: string | null }
  | { status: "conflict"; store: UserStore | null; rev: string | null };

export interface Remote {
  getStore(): Promise<Loaded>;
  /** `backupNow`: the server must copy what it has before it saves, or refuse. */
  saveStore(store: UserStore, rev: string | null, opts?: { backupNow?: boolean }): Promise<SaveOutcome>;
}

/** This browser's own copy, kept for recovery. */
export interface LocalCopy {
  read(): UserStore | null;
  write(store: UserStore): void;
}

export const RELOADED_NOTICE = "Updated on another device, reloaded";
export const RESTORED_NOTICE = "Restored this device's copy";
export const BACKUP_RESTORED_NOTICE = "Restored from the backup";
/** After a conflict while restoring a backup: the other device's lists are shown, untouched. */
export const NOT_RESTORED_NOTICE = "Another device saved first, so the backup was not restored. Look at the lists and try again.";
/** After a conflict while saving an import: the other device's lists are shown and the import is gone. */
export const IMPORT_NOT_SAVED_NOTICE = "Another device saved first; your import was not saved. Import the file again.";

export type RestoreOutcome = { status: "restored" | "conflict" } | { status: "failed"; error: string };

export interface SyncState {
  /** loading: the first load is running · unreachable: it failed, nothing is shown or saved · ready: working on the server's store */
  status: "loading" | "unreachable" | "ready";
  store: UserStore | null;
  loadError?: string;
  saveError?: string;
  /** A short message to show once, e.g. after taking another device's changes. */
  notice?: string;
  /** The server has nothing saved, but this browser has a copy that could be restored. */
  offerRestore: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class StoreSync {
  private state: SyncState = { status: "loading", store: null, offerRestore: false };
  private readonly listeners = new Set<() => void>();
  private rev: string | null = null;
  /** The store as last loaded or saved; a different `state.store` is waiting to be saved. */
  private confirmed: UserStore | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private saving?: Promise<boolean>;
  private loading?: Promise<void>;
  /** What to say if the save now running meets a conflict, when a caller of flush() asked for more than RELOADED_NOTICE. */
  private conflictNotice?: string;
  /** Bumped whenever the store changes here; a load that started before a change is stale. */
  private generation = 0;

  constructor(
    private readonly remote: Remote,
    private readonly local: LocalCopy,
    /** What to show when the server has nothing saved yet (not saved until the first change). */
    private readonly fallback: () => UserStore,
    private readonly delay = 300,
  ) {}

  getState = (): SyncState => this.state;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  /** True while a change is waiting to be saved or being saved. */
  get pending() {
    return this.state.store !== this.confirmed || this.timer !== undefined || this.saving !== undefined;
  }

  /** Lists in this browser's copy, for the restore offer; 0 when there is none. */
  localLists() {
    return this.local.read()?.lists?.length ?? 0;
  }

  /** First load, and Retry after a failed one. Takes the server's store as it is; saves nothing. */
  load(): Promise<void> {
    this.loading ??= (async () => {
      // A retry keeps the last error, so the "can't reach" screen stays up while it runs.
      if (this.state.status !== "ready") this.set({ status: "loading" });
      try {
        this.adopt(await this.remote.getStore());
      } catch (e) {
        if (this.state.status !== "ready") this.set({ status: "unreachable", loadError: message(e) });
      } finally {
        this.loading = undefined;
      }
    })();
    return this.loading;
  }

  /**
   * When the app comes back into view: retry a failed load or save, or pick
   * up changes made on another device. Never while something is waiting to be saved.
   */
  async refresh(): Promise<void> {
    if (this.state.status !== "ready") return this.load();
    if (this.pending) {
      if (this.state.saveError && !this.timer) await this.save();
      return;
    }
    const started = this.generation;
    let got: Loaded;
    try {
      got = await this.remote.getStore();
    } catch {
      return; // still away; the next save or refresh tries again
    }
    // Something changed here while the answer was on its way (an edit, a save): it is out of date.
    if (started !== this.generation || this.pending || (got.rev !== null && got.rev === this.rev)) return;
    this.adopt(got);
  }

  private adopt({ store, rev }: Loaded, notice?: string) {
    this.generation++;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.rev = rev;
    const saved = store?.lists?.length ? store : null;
    const shown = saved ?? this.fallback();
    this.confirmed = shown;
    // Keep the recovery copy in step with the server. (The demo has no server, rev null: its copy is the store itself.)
    if (saved && rev !== null) this.local.write(saved);
    this.set({
      status: "ready",
      store: shown,
      loadError: undefined,
      saveError: undefined,
      notice,
      offerRestore: !saved && this.localLists() > 0,
    });
  }

  /** Applies a change now and saves it shortly after. Ignored until a load has succeeded. */
  update(fn: (s: UserStore) => UserStore) {
    const cur = this.state.store;
    if (this.state.status !== "ready" || !cur) return;
    const next = fn(cur);
    if (next === cur) return;
    this.generation++;
    // While this browser's copy is offered for restore, leave it as it is.
    if (!this.state.offerRestore) this.local.write(next);
    this.set({ store: next, notice: undefined });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.save();
    }, this.delay);
  }

  /** Before the page is hidden (a phone switching apps may freeze or close it): send what is waiting now. */
  hide() {
    if (this.state.status === "ready" && this.state.store !== this.confirmed) void this.flush();
  }

  /**
   * Saves now instead of after the short delay. True when the server has the
   * latest store. False after a conflict (the other device's store is shown,
   * with `conflictNotice` or RELOADED_NOTICE) or an error (`saveError` says
   * why; the change is kept here and sent again later). A caller that needs
   * the server to have the change, like an import, must not carry on when false.
   */
  async flush(conflictNotice?: string): Promise<boolean> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (conflictNotice) this.conflictNotice = conflictNotice;
    try {
      return await this.save();
    } finally {
      if (conflictNotice && this.conflictNotice === conflictNotice) this.conflictNotice = undefined;
    }
  }

  /** Sends what is waiting, one request at a time, until the server has the latest. True if it got there. */
  private save(): Promise<boolean> {
    this.saving ??= (async () => {
      try {
        while (this.state.status === "ready" && this.state.store && this.state.store !== this.confirmed) {
          const sent = this.state.store;
          let out: SaveOutcome;
          try {
            out = await this.remote.saveStore(sent, this.rev);
          } catch (e) {
            this.set({ saveError: message(e) });
            return false;
          }
          if (out.status === "conflict") {
            this.adopt(out, this.conflictNotice ?? RELOADED_NOTICE);
            return false;
          }
          this.generation++;
          this.rev = out.rev;
          this.confirmed = sent;
          if (this.state.saveError) this.set({ saveError: undefined });
        }
        return this.state.status === "ready" && this.state.store === this.confirmed;
      } finally {
        this.saving = undefined;
      }
    })();
    return this.saving;
  }

  /**
   * Replaces the server's store with this browser's copy. Only on the user's
   * request, after they have confirmed, and only on top of the lists they were
   * looking at: if another device has saved since, its lists are shown instead.
   */
  async restoreLocal(): Promise<boolean> {
    const copy = this.local.read();
    if (this.state.status !== "ready" || !copy?.lists?.length) return false;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.saving;
    try {
      const out = await this.remote.saveStore(copy, this.rev);
      if (out.status === "conflict") {
        this.adopt(out, RELOADED_NOTICE);
        return false;
      }
      this.generation++;
      this.rev = out.rev;
      this.confirmed = copy;
      this.set({ store: copy, saveError: undefined, offerRestore: false, notice: RESTORED_NOTICE });
      return true;
    } catch (e) {
      this.set({ saveError: message(e) });
      return false;
    }
  }

  /**
   * Replaces everything with a backup file's store. Only after the user has
   * confirmed. What is waiting is saved first, so the copy the server makes
   * before a restore has it. An error is handed back rather than kept as
   * `saveError`: the backup is not sent again on its own.
   */
  async restoreBackup(store: UserStore): Promise<RestoreOutcome> {
    if (this.state.status !== "ready") return { status: "failed", error: "The lists have not loaded yet" };
    if (!(await this.flush(NOT_RESTORED_NOTICE))) {
      return this.state.saveError ? { status: "failed", error: this.state.saveError } : { status: "conflict" };
    }
    let out: SaveOutcome;
    try {
      out = await this.remote.saveStore(store, this.rev, { backupNow: true });
    } catch (e) {
      return { status: "failed", error: message(e) };
    }
    if (out.status === "conflict") {
      this.adopt(out, NOT_RESTORED_NOTICE);
      return { status: "conflict" };
    }
    this.generation++;
    this.rev = out.rev;
    this.confirmed = store;
    this.local.write(store); // in the demo this copy is the store
    this.set({ store, saveError: undefined, offerRestore: false, notice: BACKUP_RESTORED_NOTICE });
    return { status: "restored" };
  }

  dismissRestore() {
    this.set({ offerRestore: false });
  }

  clearNotice() {
    if (this.state.notice) this.set({ notice: undefined });
  }
}
