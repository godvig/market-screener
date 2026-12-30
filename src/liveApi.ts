import type { Snapshot } from "../shared/scoreHistory";
import type { Candle, Health, HistoryRange, SearchResult, UserStore, WatchlistRow } from "../shared/types";
import type { Loaded, SaveOutcome } from "./storeSync";

async function get<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error ?? res.statusText);
  return body as T;
}

/** The JSON body, or null when there is none (e.g. a proxy's error page while the server is down). */
const jsonOf = (res: Response) => res.json().catch(() => null);

export const liveApi = {
  health: () => get<Health>("/api/health"),
  watchlist: (symbols: string[]) =>
    get<WatchlistRow[]>(`/api/watchlist?symbols=${encodeURIComponent(symbols.join(","))}`),
  history: (symbol: string, range: HistoryRange) =>
    get<Candle[]>(`/api/history/${encodeURIComponent(symbol)}?range=${range}`),
  snapshots: (symbol: string) => get<Snapshot[]>(`/api/snapshots/${encodeURIComponent(symbol)}`),
  snapshotsMany: (symbols: string[]) =>
    get<Record<string, Snapshot[]>>(`/api/snapshots?symbols=${symbols.map(encodeURIComponent).join(",")}`),
  search: (q: string) => get<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`),
  getStore: async (): Promise<Loaded> => {
    const res = await fetch("/api/store", { cache: "no-store" });
    const body = await jsonOf(res);
    if (!res.ok) throw new Error(body?.error ?? `The server answered ${res.status}`);
    const rev = res.headers.get("ETag");
    // Without it every save would be refused; better to say so now than after an edit.
    if (!rev) throw new Error("The server sent no revision (ETag). Is something between this device and the server removing it?");
    return { store: body as UserStore | null, rev };
  },
  /**
   * Saves on top of revision `rev`; a 409 means another device saved first and returns what it saved.
   * With `backupNow` the server first copies what it has, or refuses.
   */
  saveStore: async (store: UserStore, rev: string | null, { backupNow = false } = {}): Promise<SaveOutcome> => {
    const res = await fetch(backupNow ? "/api/store?backup=now" : "/api/store", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(rev ? { "If-Match": rev } : {}) },
      body: JSON.stringify(store),
    });
    const body = await jsonOf(res);
    if (res.status === 409) return { status: "conflict", store: body as UserStore | null, rev: res.headers.get("ETag") };
    if (!res.ok) throw new Error(body?.error ?? `The server answered ${res.status}`);
    return { status: "saved", store: body as UserStore, rev: res.headers.get("ETag") };
  },
};
