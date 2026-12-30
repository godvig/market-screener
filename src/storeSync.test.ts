// How the client keeps the lists safe with two devices and a server that may
// be asleep. A fake server with revisions stands in for /api/store.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserStore } from "../shared/types";
import { BACKUP_RESTORED_NOTICE, IMPORT_NOT_SAVED_NOTICE, NOT_RESTORED_NOTICE, RELOADED_NOTICE, StoreSync, type LocalCopy, type Remote, type SaveOutcome } from "./storeSync";

const store = (...names: string[]): UserStore => ({
  version: 2,
  groups: [],
  lists: names.map((name) => ({ id: name, name, symbols: ["AAA"] })),
});
const names = (s: UserStore | null) => s?.lists.map((l) => l.name);
const addList = (name: string) => (s: UserStore): UserStore => ({ ...s, lists: [...s.lists, { id: name, name, symbols: [] }] });

/** A server holding one store and a revision, like server/store.ts behind /api/store. */
function fakeServer(initial: UserStore | null) {
  const state = { store: initial, rev: 0, down: false, saves: [] as { store: UserStore; rev: string | null; backupNow?: boolean }[] };
  const getStore = vi.fn<Remote["getStore"]>(async () => {
    if (state.down) throw new Error("Failed to fetch");
    return { store: state.store, rev: `"${state.rev}"` };
  });
  const saveStore = vi.fn<Remote["saveStore"]>(async (s, rev, opts): Promise<SaveOutcome> => {
    if (state.down) throw new Error("Failed to fetch");
    state.saves.push({ store: s, rev, ...opts });
    if (rev !== `"${state.rev}"`) return { status: "conflict", store: state.store, rev: `"${state.rev}"` };
    state.store = s;
    state.rev++;
    return { status: "saved", store: s, rev: `"${state.rev}"` };
  });
  return Object.assign(state, {
    remote: { getStore, saveStore } satisfies Remote,
    /** Another device saves. */
    elsewhere(s: UserStore) {
      state.store = s;
      state.rev++;
    },
  });
}

function fakeLocal(initial: UserStore | null = null) {
  const local = { copy: initial, writes: 0 } as { copy: UserStore | null; writes: number } & LocalCopy;
  local.read = () => local.copy;
  local.write = (s) => {
    local.copy = s;
    local.writes++;
  };
  return local;
}

const starter = () => store("My watchlist");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a failed first load", () => {
  it("shows that the server can't be reached and saves nothing, not even this browser's copy", async () => {
    const server = fakeServer(store("Real"));
    server.down = true;
    const local = fakeLocal(store("Stale copy on the phone"));
    const sync = new StoreSync(server.remote, local, starter);

    await sync.load();
    expect(sync.getState().status).toBe("unreachable");
    expect(sync.getState().store).toBeNull();
    expect(sync.getState().loadError).toBe("Failed to fetch");

    sync.update(addList("ignored")); // nothing to edit: ignored
    server.down = false; // the computer wakes up
    await vi.runAllTimersAsync();
    expect(server.remote.saveStore).not.toHaveBeenCalled();
    expect(names(server.store)).toEqual(["Real"]);
  });

  it("adopts the server's lists when a retry succeeds, still without saving", async () => {
    const server = fakeServer(store("Real"));
    server.down = true;
    const sync = new StoreSync(server.remote, fakeLocal(store("Stale copy")), starter);
    await sync.load();

    server.down = false;
    const retry = sync.load();
    expect(sync.getState()).toMatchObject({ status: "loading", loadError: "Failed to fetch" }); // the screen stays while it tries
    await retry;
    expect(sync.getState().status).toBe("ready");
    expect(names(sync.getState().store)).toEqual(["Real"]);
    await vi.runAllTimersAsync();
    expect(server.remote.saveStore).not.toHaveBeenCalled();
  });

  it("doesn't restore this browser's copy while the server can't be reached", async () => {
    const server = fakeServer(store("Real"));
    server.down = true;
    const sync = new StoreSync(server.remote, fakeLocal(store("Copy")), starter);
    await sync.load();
    expect(sync.localLists()).toBe(1);
    server.down = false;
    expect(await sync.restoreLocal()).toBe(false);
    expect(server.saves).toEqual([]);
  });
});

describe("saving with a revision", () => {
  it("sends the revision it loaded, then the one the server gave back", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();

    sync.update(addList("B"));
    await vi.advanceTimersByTimeAsync(300);
    sync.update(addList("C"));
    await sync.flush();
    expect(server.saves.map((s) => s.rev)).toEqual(['"0"', '"1"']);
    expect(names(server.store)).toEqual(["A", "B", "C"]);
    expect(sync.pending).toBe(false);
  });

  it("waits for the short delay and sends a burst of changes once", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    sync.update(addList("B"));
    sync.update(addList("C"));
    expect(server.saves).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(server.saves).toHaveLength(1);
  });

  it("takes the other device's lists on a conflict and says so, instead of overwriting them", async () => {
    const server = fakeServer(store("A"));
    const computer = new StoreSync(server.remote, fakeLocal(), starter);
    await computer.load();

    server.elsewhere(store("A", "Added on the phone"));
    computer.update(addList("Added on the computer"));
    await computer.flush();

    expect(names(server.store)).toEqual(["A", "Added on the phone"]); // nothing lost on the server
    expect(names(computer.getState().store)).toEqual(["A", "Added on the phone"]);
    expect(computer.getState().notice).toBe(RELOADED_NOTICE);

    computer.update(addList("Again")); // the next change is based on the new revision and goes through
    await computer.flush();
    expect(names(server.store)).toEqual(["A", "Added on the phone", "Again"]);
  });

  it("keeps a change that could not be sent and sends it when the app comes back", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    server.down = true;
    sync.update(addList("B"));
    await sync.flush();
    expect(sync.getState().saveError).toBe("Failed to fetch");
    expect(names(sync.getState().store)).toEqual(["A", "B"]);

    server.down = false;
    await sync.refresh();
    expect(names(server.store)).toEqual(["A", "B"]);
    expect(sync.getState().saveError).toBeUndefined();
  });
});

describe("saving now, as an import does before it reloads the rows", () => {
  // The import flow in App.tsx carries on (reloads the rows) only when flush() says the server has the change.
  it("says the server has the latest after a save", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    sync.update(addList("Imported"));
    expect(await sync.flush(IMPORT_NOT_SAVED_NOTICE)).toBe(true);
    expect(names(server.store)).toEqual(["A", "Imported"]);
    expect(sync.getState()).toMatchObject({ notice: undefined, saveError: undefined });
    expect(await sync.flush()).toBe(true); // nothing waiting: the server already has it
  });

  it("says it doesn't after a conflict, shows the other device's lists and says the import was not saved", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    server.elsewhere(store("A", "From the phone"));
    sync.update(addList("Imported"));
    expect(await sync.flush(IMPORT_NOT_SAVED_NOTICE)).toBe(false);
    expect(names(server.store)).toEqual(["A", "From the phone"]);
    expect(names(sync.getState().store)).toEqual(["A", "From the phone"]);
    expect(sync.getState().notice).toBe(IMPORT_NOT_SAVED_NOTICE);

    // A later conflict without a special message gets the usual one again.
    server.elsewhere(store("A", "From the phone", "Again"));
    sync.update(addList("Mine"));
    expect(await sync.flush()).toBe(false);
    expect(sync.getState().notice).toBe(RELOADED_NOTICE);
  });

  it("uses the import's message for a conflict met by a save that was already running", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    server.elsewhere(store("Theirs"));
    sync.update(addList("Imported"));
    sync.hide(); // the save starts before the import flow asks to save now
    expect(await sync.flush(IMPORT_NOT_SAVED_NOTICE)).toBe(false);
    expect(sync.getState().notice).toBe(IMPORT_NOT_SAVED_NOTICE);
  });

  it("says it doesn't after a network error, keeps the import here and shows the error", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    server.down = true;
    sync.update(addList("Imported"));
    expect(await sync.flush(IMPORT_NOT_SAVED_NOTICE)).toBe(false);
    expect(sync.getState()).toMatchObject({ saveError: "Failed to fetch", notice: undefined });
    expect(names(sync.getState().store)).toEqual(["A", "Imported"]);
    expect(sync.pending).toBe(true);
    expect(names(server.store)).toEqual(["A"]);

    server.down = false; // sent when the app comes back, like any other change
    await sync.refresh();
    expect(names(server.store)).toEqual(["A", "Imported"]);
  });
});

describe("coming back to the app", () => {
  it("picks up another device's changes when nothing is waiting to be saved", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    const before = sync.getState().store;

    await sync.refresh(); // same revision: the same object, no re-render
    expect(sync.getState().store).toBe(before);

    server.elsewhere(store("A", "From the phone"));
    await sync.refresh();
    expect(names(sync.getState().store)).toEqual(["A", "From the phone"]);
    expect(server.saves).toEqual([]);
  });

  it("doesn't replace a change that is still waiting to be saved", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    sync.update(addList("Mine"));
    server.elsewhere(store("Theirs"));
    await sync.refresh();
    expect(names(sync.getState().store)).toEqual(["A", "Mine"]);
  });

  it("ignores an answer that left before this device's own save landed", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    // The refresh's GET sees revision 0, but its answer arrives after our save made revision 1.
    let answer!: (v: { store: UserStore | null; rev: string | null }) => void;
    server.remote.getStore.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    const refreshing = sync.refresh();
    sync.update(addList("Mine"));
    await sync.flush();
    answer({ store: store("A"), rev: '"0"' });
    await refreshing;
    expect(names(sync.getState().store)).toEqual(["A", "Mine"]);
    sync.update(addList("Next")); // still on the right revision: no false conflict
    await sync.flush();
    expect(sync.getState().notice).toBeUndefined();
    expect(names(server.store)).toEqual(["A", "Mine", "Next"]);
  });

  it("sends a waiting change at once when the page is hidden", async () => {
    const server = fakeServer(store("A"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    sync.update(addList("B"));
    sync.hide();
    await Promise.resolve();
    await Promise.resolve();
    expect(server.saves).toHaveLength(1); // without waiting for the 300 ms delay
  });

  it("retries a failed first load", async () => {
    const server = fakeServer(store("A"));
    server.down = true;
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    await sync.load();
    server.down = false;
    await sync.refresh();
    expect(names(sync.getState().store)).toEqual(["A"]);
  });
});

describe("a server with nothing saved", () => {
  it("shows a starter list without saving it, and offers this browser's copy instead of sending it", async () => {
    const server = fakeServer(null);
    const local = fakeLocal(store("Copy"));
    const sync = new StoreSync(server.remote, local, starter);
    await sync.load();
    expect(names(sync.getState().store)).toEqual(["My watchlist"]);
    expect(sync.getState().offerRestore).toBe(true);
    await vi.runAllTimersAsync();
    expect(server.saves).toEqual([]);

    sync.update(addList("B")); // edits go to the server but leave the offered copy alone
    await sync.flush();
    expect(names(server.store)).toEqual(["My watchlist", "B"]);
    expect(names(local.copy)).toEqual(["Copy"]);

    sync.dismissRestore();
    sync.update(addList("C"));
    expect(names(local.copy)).toEqual(["My watchlist", "B", "C"]);
  });
  it("restores this browser's copy when asked, on top of what the user was looking at", async () => {
    const server = fakeServer(null);
    const sync = new StoreSync(server.remote, fakeLocal(store("Copy")), starter);
    await sync.load();
    expect(await sync.restoreLocal()).toBe(true);
    expect(server.saves).toEqual([{ store: store("Copy"), rev: '"0"' }]);
    expect(names(server.store)).toEqual(["Copy"]);
    expect(sync.getState()).toMatchObject({ offerRestore: false, notice: "Restored this device's copy" });
  });

  it("doesn't restore over lists another device saved after the offer appeared", async () => {
    const server = fakeServer(null);
    const sync = new StoreSync(server.remote, fakeLocal(store("Copy")), starter);
    await sync.load();
    server.elsewhere(store("Saved on the computer"));
    expect(await sync.restoreLocal()).toBe(false);
    expect(names(server.store)).toEqual(["Saved on the computer"]);
    expect(names(sync.getState().store)).toEqual(["Saved on the computer"]);
    expect(sync.getState().notice).toBe(RELOADED_NOTICE);
  });
});

describe("this browser's copy", () => {
  it("follows the server, so it is there to restore", async () => {
    const server = fakeServer(store("A"));
    const local = fakeLocal();
    const sync = new StoreSync(server.remote, local, starter);
    await sync.load();
    expect(names(local.copy)).toEqual(["A"]);
    sync.update(addList("B"));
    expect(names(local.copy)).toEqual(["A", "B"]);
  });

  it("is not rewritten on load in the demo, which has no server (no revision)", async () => {
    const demo: Remote = {
      getStore: async () => ({ store: store("Demo"), rev: null }),
      saveStore: async (s) => ({ status: "saved", store: s, rev: null }),
    };
    const local = fakeLocal();
    const sync = new StoreSync(demo, local, starter);
    await sync.load();
    expect(local.writes).toBe(0);
    sync.update(addList("Mine"));
    expect(names(local.copy)).toEqual(["Demo", "Mine"]);
  });
});

describe("restoring from a backup file", () => {
  it("saves what is waiting first, so the server's copy has it, then replaces everything", async () => {
    const server = fakeServer(store("Now"));
    const local = fakeLocal();
    const sync = new StoreSync(server.remote, local, starter);
    await sync.load();
    sync.update(addList("Just added"));
    expect(await sync.restoreBackup(store("Backup"))).toEqual({ status: "restored" });
    expect(server.saves.map((x) => [names(x.store), x.backupNow])).toEqual([[["Now", "Just added"], undefined], [["Backup"], true]]);
    expect(sync.getState()).toMatchObject({ notice: BACKUP_RESTORED_NOTICE, offerRestore: false });
    expect(names(sync.getState().store)).toEqual(["Backup"]);
    expect(names(local.copy)).toEqual(["Backup"]); // in the demo this copy is the store
    await vi.advanceTimersByTimeAsync(5_000);
    expect(server.saves).toHaveLength(2);
    // The next change is based on the restored revision.
    sync.update(addList("More"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(names(server.store)).toEqual(["Backup", "More"]);
  });

  it("restores nothing when another device has saved, and says so", async () => {
    for (const waiting of [false, true]) {
      const server = fakeServer(store("Now"));
      const sync = new StoreSync(server.remote, fakeLocal(), starter);
      await sync.load();
      server.elsewhere(store("Phone"));
      if (waiting) sync.update(addList("Just added"));
      expect(await sync.restoreBackup(store("Backup"))).toEqual({ status: "conflict" });
      expect(names(server.store)).toEqual(["Phone"]);
      expect(names(sync.getState().store)).toEqual(["Phone"]);
      expect(sync.getState().notice).toBe(NOT_RESTORED_NOTICE);
    }
  });

  it("keeps what is shown when the server can't be reached, and hands back the reason", async () => {
    const server = fakeServer(store("Now"));
    const sync = new StoreSync(server.remote, fakeLocal(), starter);
    expect((await sync.restoreBackup(store("Backup"))).status).toBe("failed"); // nothing loaded yet
    await sync.load();
    server.down = true;
    expect(await sync.restoreBackup(store("Backup"))).toEqual({ status: "failed", error: "Failed to fetch" });
    expect(names(sync.getState().store)).toEqual(["Now"]);
    server.down = false;
    await sync.refresh();
    expect(names(server.store)).toEqual(["Now"]); // not sent later on its own
  });
});
