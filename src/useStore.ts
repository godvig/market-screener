import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Scorecard } from "../shared/scoring";
import type { Fundamentals, FundamentalKey, ImportedFigures, ImportMapping, ListGroup, StockMeta, UserStore, Watchlist } from "../shared/types";
import { normaliseInvestmentType } from "../shared/investmentTypes";
import { api, IS_DEMO } from "./api";
import { StoreSync, type LocalCopy } from "./storeSync";

const BACKUP_KEY = "market-dashboard.store";
const OLD_KEYS = ["market-dashboard.lists", "market-dashboard.watchlist"]; // v0.2 / v0.1

export const DEFAULT_WATCHLIST = ["VOLV-B.ST", "ERIC-B.ST", "INVE-B.ST", "ASML.AS", "AAPL", "MSFT", "NVDA", "SPY"];

export const newId = () => Math.random().toString(36).slice(2, 10);

/**
 * File format for importing lists with categories and per-stock info
 * (e.g. generated from a spreadsheet). Groups and lists are matched by name.
 */
export interface ImportBundle {
  format: "market-dashboard-import";
  version: 1;
  lists: { name: string; group?: string; symbols: string[] }[];
  stocks?: Record<string, StockMeta>;
}

/** Key figures from one file, ready to save: matched rows and the mapping that produced them. */
export interface FigureImport {
  fileName: string;
  /** `name` is the company name in the file, kept for stocks that are new to your lists. */
  rows: { symbol: string; name?: string; values: Fundamentals }[];
  hash: string;
  mapping: ImportMapping;
  /** Also create a list with these stocks. */
  newList?: string;
}

export const isImportBundle = (x: unknown): x is ImportBundle =>
  !!x && typeof x === "object" && (x as ImportBundle).format === "market-dashboard-import" && Array.isArray((x as ImportBundle).lists);

function readLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** This browser's copy of the lists, including ones saved by older versions. For recovery only. */
export const localCopy: LocalCopy = {
  read() {
    const backup = readLocal<UserStore>(BACKUP_KEY);
    if (backup?.lists?.length) return backup;
    const v2 = readLocal<Watchlist[]>(OLD_KEYS[0]);
    if (Array.isArray(v2) && v2.length) return { version: 2, groups: [], lists: v2 };
    const v1 = readLocal<string[]>(OLD_KEYS[1]);
    if (Array.isArray(v1) && v1.length) return { version: 2, groups: [], lists: [{ id: newId(), name: "My watchlist", symbols: v1 }] };
    return null;
  },
  write(store) {
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(store));
    } catch {
      /* storage unavailable */
    }
  },
};

/** What a server with nothing saved yet shows; saved with the first change. */
const starterStore = (): UserStore => ({ version: 2, groups: [], lists: [{ id: newId(), name: "My watchlist", symbols: DEFAULT_WATCHLIST }] });

/** Without the category; its lists become uncategorised and keep everything else (stocks, "Rank by"). */
export const withoutGroup = (s: UserStore, id: string): UserStore => ({
  ...s,
  groups: s.groups.filter((g) => g.id !== id),
  lists: s.lists.map((l) => {
    if (l.groupId !== id) return l;
    const rest = { ...l };
    delete rest.groupId;
    return rest;
  }),
});

/** With a ticker swapped in every list. Its info and imported key figures come along; what the new ticker already has wins. */
export function withSymbolReplaced(s: UserStore, from: string, to: string): UserStore {
  const lists = s.lists.map((l) => (l.symbols.includes(from) ? { ...l, symbols: [...new Set(l.symbols.map((x) => (x === from ? to : x)))] } : l));
  const move = <T extends object>(all: Record<string, T> | undefined) => {
    if (!all?.[from]) return all;
    const next = { ...all, [to]: { ...all[from], ...all[to] } };
    delete next[from];
    return next;
  };
  const next: UserStore = { ...s, lists, stocks: move(s.stocks) ?? {} };
  const imported = move(s.imported);
  if (imported) next.imported = imported;
  return next;
}

/**
 * Categories, watchlists (in sidebar order) and column choices, saved on the
 * server (data/store.json). See storeSync.ts for how a phone and a computer
 * share them without overwriting each other.
 */
export function useStore() {
  const [sync] = useState(() => new StoreSync(api, localCopy, starterStore));
  const state = useSyncExternalStore(sync.subscribe, sync.getState);
  const { store } = state;

  useEffect(() => {
    void sync.load();
    if (IS_DEMO) return; // no server, nothing changes behind our back
    // A phone freezes or closes a page it hides: save first. On waking, catch up with the other device.
    const visibility = () => (document.visibilityState === "visible" ? void sync.refresh() : sync.hide());
    const online = () => void sync.refresh();
    const pagehide = () => sync.hide();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", online);
    window.addEventListener("pagehide", pagehide);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", pagehide);
    };
  }, [sync]);

  const update = useCallback((fn: (s: UserStore) => UserStore) => sync.update(fn), [sync]);
  /** Saves now. True when the server has the latest store; see StoreSync.flush for what false means. */
  const flush = useCallback((conflictNotice?: string) => sync.flush(conflictNotice), [sync]);

  const mapList = (id: string, fn: (l: Watchlist) => Watchlist) =>
    update((s) => ({ ...s, lists: s.lists.map((l) => (l.id === id ? fn(l) : l)) }));
  const mapGroup = (id: string, fn: (g: ListGroup) => ListGroup) =>
    update((s) => ({ ...s, groups: s.groups.map((g) => (g.id === id ? fn(g) : g)) }));

  return {
    store,
    status: state.status,
    loadError: state.loadError,
    saveError: state.saveError,
    notice: state.notice,
    offerRestore: state.offerRestore,
    retry: useCallback(() => sync.load(), [sync]),
    clearNotice: useCallback(() => sync.clearNotice(), [sync]),
    dismissRestore: useCallback(() => sync.dismissRestore(), [sync]),
    /** Lists in this browser's copy; 0 when there is none to restore. */
    localLists: () => sync.localLists(),
    /** Replaces the server's lists with this browser's copy. Ask the user first. */
    restoreLocal: () => sync.restoreLocal(),

    /** Replaces everything with a backup's store (see shared/backup.ts). Ask the user first. */
    restoreBackup: (backup: UserStore) => sync.restoreBackup(backup),

    // --- lists ---
    createList(name: string, groupId?: string, symbols: string[] = []): string {
      const list: Watchlist = { id: newId(), name: name.trim() || "New list", symbols, ...(groupId ? { groupId } : {}) };
      update((s) => ({ ...s, lists: [...s.lists, list] }));
      return list.id;
    },
    renameList: (id: string, name: string) => name.trim() && mapList(id, (l) => ({ ...l, name: name.trim().slice(0, 60) })),
    deleteList: (id: string) => update((s) => (s.lists.length <= 1 ? s : { ...s, lists: s.lists.filter((l) => l.id !== id) })),
    duplicateList(id: string): string | undefined {
      const src = sync.getState().store?.lists.find((l) => l.id === id);
      if (!src) return undefined;
      const copy: Watchlist = { ...src, id: newId(), name: `${src.name} (copy)`, symbols: [...src.symbols] };
      update((s) => {
        const i = s.lists.findIndex((l) => l.id === id);
        const lists = [...s.lists];
        lists.splice(i + 1, 0, copy);
        return { ...s, lists };
      });
      return copy.id;
    },
    addSymbol: (id: string, symbol: string) => {
      const sym = symbol.trim().toUpperCase();
      if (sym) mapList(id, (l) => (l.symbols.includes(sym) ? l : { ...l, symbols: [...l.symbols, sym] }));
    },
    removeSymbol: (id: string, symbol: string) => mapList(id, (l) => ({ ...l, symbols: l.symbols.filter((x) => x !== symbol) })),
    importLists(lists: Watchlist[]): string | undefined {
      const fresh = lists.map((l) => ({ id: newId(), name: l.name, symbols: l.symbols }));
      update((s) => ({ ...s, lists: [...s.lists, ...fresh] }));
      return fresh[0]?.id;
    },

    /**
     * Moves a list into a category (undefined = uncategorised), placed
     * before `beforeId` or last in that category.
     */
    moveList(id: string, groupId: string | undefined, beforeId?: string) {
      if (id === beforeId) return;
      update((s) => {
        const moving = s.lists.find((l) => l.id === id);
        if (!moving) return s;
        const rest = s.lists.filter((l) => l.id !== id);
        const placed: Watchlist = { ...moving };
        if (groupId) placed.groupId = groupId;
        else delete placed.groupId;
        let at = beforeId ? rest.findIndex((l) => l.id === beforeId) : -1;
        if (at < 0) {
          // after the last list of the target category, or at the end
          const lastInGroup = rest.map((l) => l.groupId).lastIndexOf(groupId);
          at = lastInGroup >= 0 ? lastInGroup + 1 : rest.length;
        }
        rest.splice(at, 0, placed);
        return { ...s, lists: rest };
      });
    },

    // --- categories ---
    createGroup(name: string): string {
      const g: ListGroup = { id: newId(), name: name.trim() || "New category" };
      update((s) => ({ ...s, groups: [...s.groups, g] }));
      return g.id;
    },
    renameGroup: (id: string, name: string) => name.trim() && mapGroup(id, (g) => ({ ...g, name: name.trim().slice(0, 60) })),
    toggleGroup: (id: string) => mapGroup(id, (g) => ({ ...g, collapsed: !g.collapsed })),
    /** Deletes a category; its lists become uncategorised (nothing is lost). */
    deleteGroup: (id: string) => update((s) => withoutGroup(s, id)),
    moveGroup(id: string, beforeId?: string) {
      if (id === beforeId) return;
      update((s) => {
        const moving = s.groups.find((g) => g.id === id);
        if (!moving) return s;
        const rest = s.groups.filter((g) => g.id !== id);
        const at = beforeId ? rest.findIndex((g) => g.id === beforeId) : -1;
        rest.splice(at < 0 ? rest.length : at, 0, moving);
        return { ...s, groups: rest };
      });
    },

    // --- per-stock info ---
    /** Merges fields into a stock's info; empty strings remove a field. */
    setMeta(symbol: string, patch: Partial<StockMeta>) {
      const sym = symbol.toUpperCase();
      update((s) => {
        const cur: StockMeta = { ...(s.stocks?.[sym] ?? {}) };
        for (const [k, v] of Object.entries(patch) as [keyof StockMeta, unknown][]) {
          if (v === "" || v == null) delete cur[k];
          else (cur as Record<string, unknown>)[k] = v;
        }
        const stocks = { ...(s.stocks ?? {}) };
        if (Object.keys(cur).length) stocks[sym] = cur;
        else delete stocks[sym];
        return { ...s, stocks };
      });
    },
    /** Sets an own assessment (0–3), or clears it with null. */
    setAssessment(symbol: string, key: string, value: number | null) {
      const sym = symbol.toUpperCase();
      update((s) => {
        const cur = { ...(s.stocks?.[sym] ?? {}) };
        const a = { ...(cur.assessments ?? {}) };
        if (value == null) delete a[key];
        else a[key] = value;
        if (Object.keys(a).length) cur.assessments = a;
        else delete cur.assessments;
        return { ...s, stocks: { ...(s.stocks ?? {}), [sym]: cur } };
      });
    },
    /** Swaps a ticker everywhere (all lists) and moves its info and imported key figures along. */
    replaceSymbol(oldSym: string, newSym: string) {
      const from = oldSym.toUpperCase();
      const to = newSym.trim().toUpperCase();
      if (!to || from === to) return;
      update((s) => withSymbolReplaced(s, from, to));
    },
    /** Adds lists (creating categories by name) and fills in stock info without overwriting your own. */
    importBundle(b: ImportBundle): string | undefined {
      let firstId: string | undefined;
      update((s) => {
        const groups = [...s.groups];
        const groupId = (name?: string) => {
          if (!name) return undefined;
          let g = groups.find((x) => x.name === name);
          if (!g) {
            g = { id: newId(), name: name.slice(0, 60) };
            groups.push(g);
          }
          return g.id;
        };
        const lists = [...s.lists];
        for (const l of b.lists) {
          const symbols = [...new Set(l.symbols.map((x) => String(x).trim().toUpperCase()).filter(Boolean))].slice(0, 300);
          const gid = groupId(l.group);
          const list: Watchlist = { id: newId(), name: String(l.name).slice(0, 60) || "Imported", symbols, ...(gid ? { groupId: gid } : {}) };
          firstId ??= list.id;
          lists.push(list);
        }
        const stocks = { ...(s.stocks ?? {}) };
        for (const [sym, meta] of Object.entries(b.stocks ?? {})) {
          const key = sym.toUpperCase();
          const cur = stocks[key] ?? {};
          const merged: StockMeta = { ...meta, ...cur }; // your existing info wins…
          if (merged.investmentType) merged.investmentType = normaliseInvestmentType(merged.investmentType);
          // …but imported notes are added below yours rather than dropped.
          if (meta.note && cur.note && !cur.note.includes(meta.note)) merged.note = `${cur.note}\n\n${meta.note}`;
          stocks[key] = merged;
        }
        return { ...s, groups, lists, stocks };
      });
      return firstId;
    },
    // --- key figures imported from files ---
    /**
     * Saves imported figures per symbol (a newer import replaces the same
     * figures from an older one, others are kept), remembers the column
     * mapping, and optionally creates a list. Returns the new list's id.
     */
    importFigures(imp: FigureImport): string | undefined {
      const at = new Date().toISOString().slice(0, 10);
      const src = `import: ${imp.fileName}`.slice(0, 160);
      let listId: string | undefined;
      update((s) => {
        const imported = { ...(s.imported ?? {}) };
        for (const { symbol, values } of imp.rows) {
          const sym = symbol.toUpperCase();
          const figs: ImportedFigures = { ...(imported[sym] ?? {}) };
          for (const [k, v] of Object.entries(values) as [FundamentalKey, number][]) figs[k] = { v, src, at };
          imported[sym] = figs;
        }
        const listed = new Set(s.lists.flatMap((l) => l.symbols));
        const stocks = { ...(s.stocks ?? {}) };
        for (const { symbol, name } of imp.rows) {
          const sym = symbol.toUpperCase();
          if (name && !listed.has(sym) && !stocks[sym]?.name) stocks[sym] = { ...(stocks[sym] ?? {}), name: name.slice(0, 120) };
        }
        const next: UserStore = { ...s, stocks, imported, importMappings: { ...(s.importMappings ?? {}), [imp.hash]: imp.mapping } };
        if (imp.newList) {
          const symbols = [...new Set(imp.rows.map((r) => r.symbol.toUpperCase()))].slice(0, 300);
          const list: Watchlist = { id: newId(), name: imp.newList.slice(0, 60) || "Imported", symbols };
          listId = list.id;
          next.lists = [...s.lists, list];
        }
        return next;
      });
      return listId;
    },
    /** Forgets every imported figure (the saved column mappings stay). */
    clearImported: () =>
      update((s) => {
        const next = { ...s };
        delete next.imported;
        return next;
      }),
    setImportMaxAge: (days: number) => update((s) => ({ ...s, settings: { ...(s.settings ?? {}), importMaxAgeDays: days } })),
    flush,

    setTrafficLights: (on: boolean) => update((s) => ({ ...s, settings: { ...(s.settings ?? {}), trafficLights: on } })),
    setSmoothScoring: (on: boolean) => update((s) => ({ ...s, settings: { ...(s.settings ?? {}), smoothScoring: on } })),
    setMinCoverage: (pct: number) => update((s) => ({ ...s, settings: { ...(s.settings ?? {}), minCoverage: pct } })),
    setTrendDays: (days: number) => update((s) => ({ ...s, settings: { ...(s.settings ?? {}), trendDays: days } })),

    // --- table columns ---
    setColumns: (columns: string[] | undefined) =>
      update((s) => {
        const next = { ...s };
        if (columns) next.columns = columns;
        else delete next.columns;
        return next;
      }),

    // --- scorecards ---
    /** Adds or replaces a custom scorecard (presets are never stored). */
    saveScorecard: (card: Scorecard) =>
      update((s) => {
        const cards = s.scorecards ?? [];
        const i = cards.findIndex((c) => c.id === card.id);
        const next = i < 0 ? [...cards, card] : cards.map((c, j) => (j === i ? card : c));
        return { ...s, scorecards: next.slice(0, 50) };
      }),
    /** Removes a custom scorecard, its column and any list that was ranked by it. */
    deleteScorecard: (id: string) =>
      update((s) => {
        const next: UserStore = {
          ...s,
          scorecards: (s.scorecards ?? []).filter((c) => c.id !== id),
          lists: s.lists.map((l) => {
            if (l.scorecardId !== id) return l;
            const rest = { ...l };
            delete rest.scorecardId;
            return rest;
          }),
        };
        if (s.columns) next.columns = s.columns.filter((c) => c !== `score.${id}`);
        if (!next.scorecards?.length) delete next.scorecards;
        return next;
      }),
    /** Sets which scorecard a list is ranked by; undefined turns the lens off. */
    setListLens: (listId: string, scorecardId: string | undefined) =>
      mapList(listId, (l) => {
        const rest = { ...l };
        delete rest.scorecardId;
        return scorecardId ? { ...rest, scorecardId } : rest;
      }),
  };
}

export type StoreApi = ReturnType<typeof useStore>;
