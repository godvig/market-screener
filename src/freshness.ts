import { useEffect } from "react";

/** With the page open, quotes are never older than this for long. */
export const MAX_AGE = 15 * 60_000;
/** The server keeps a quote this long, so asking again sooner brings nothing new. A load running longer than this is taken for dead. */
const SERVER_CACHE = 60_000;

/** When the open list's quotes were last asked for and last arrived, in ms. */
export interface LoadClock {
  loadedAt?: number;
  triedAt?: number;
  busy?: boolean;
}

/**
 * Whether to fetch the quotes again: on a "tick" once they are 15 minutes old,
 * and when the page or the network is "back" after having been away. A failed
 * try waits its 15 minutes too, unless something is back.
 */
export function isDue(why: "tick" | "back", { loadedAt, triedAt, busy }: LoadClock, now: number): boolean {
  if (triedAt == null && loadedAt == null) return false;
  const sinceTry = now - (triedAt ?? 0);
  const age = now - (loadedAt ?? 0);
  // A phone that sleeps in the middle of a load can leave it hanging for good.
  if (busy && sinceTry < SERVER_CACHE) return false;
  return why === "back" ? age >= SERVER_CACHE : Math.min(age, sinceTry) >= MAX_AGE;
}

/** Keeps the quotes fresh while the page is in view. `clock` is read when needed, so it can change without a render. */
export function useFreshQuotes(clock: { readonly current: LoadClock }, refresh: () => void) {
  useEffect(() => {
    const check = (why: "tick" | "back") => {
      if (document.visibilityState === "visible" && isDue(why, clock.current, Date.now())) refresh();
    };
    const back = () => check("back");
    // Every minute rather than one long timer: a sleeping computer stops timers.
    const timer = setInterval(() => check("tick"), 60_000);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [clock, refresh]);
}

/** "Updated 21:56:52", with the date when that was not today. */
export function updatedLabel(at: Date, now = new Date()): string {
  const time = at.toLocaleTimeString("en-GB");
  if (at.toDateString() === now.toDateString()) return `Updated ${time}`;
  const year = at.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return `Updated ${at.toLocaleDateString("en-GB", { day: "numeric", month: "short", year })}, ${time}`;
}
