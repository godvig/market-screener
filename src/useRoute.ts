import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Tiny hash router so the browser's back button works:
 *   #/list/<listId>                 → watchlist table
 *   #/list/<listId>/stock/<SYMBOL>  → stock view
 *   #/list/<listId>/scorecards/<id> → scorecard editor, previewed on that list
 */
export interface Route {
  listId?: string;
  symbol?: string;
  /** Set on the scorecard editor; "" = editor without a card picked. */
  scorecard?: string;
}

function parse(hash: string): Route {
  const m = hash.match(/^#\/list\/([^/]+)(?:\/stock\/(.+)|\/scorecards(?:\/(.+))?)?$/);
  if (!m) return {};
  const listId = decodeURIComponent(m[1]);
  if (m[2]) return { listId, symbol: decodeURIComponent(m[2]) };
  if (m[0].includes("/scorecards")) return { listId, scorecard: m[3] ? decodeURIComponent(m[3]) : "" };
  return { listId };
}

export function routeHash(listId: string, symbol?: string, scorecard?: string) {
  const base = `#/list/${encodeURIComponent(listId)}`;
  if (symbol) return `${base}/stock/${encodeURIComponent(symbol)}`;
  if (scorecard != null) return `${base}/scorecards` + (scorecard ? `/${encodeURIComponent(scorecard)}` : "");
  return base;
}

const viewOf = (r: Route) => (r.symbol ? "stock" : r.scorecard != null ? "editor" : "list");

/**
 * Where to scroll when one view replaces another; null leaves the page where it is.
 * `saved` is where the list was when it was left.
 */
export function scrollAfter(from: Route, to: Route, saved: number | undefined): number | null {
  if (!from.listId) return null; // first load
  if (from.listId !== to.listId) return 0;
  // Previous/next keeps the place on the page, so the same figures can be compared from stock to stock.
  if (viewOf(from) === viewOf(to)) return null;
  return viewOf(to) === "list" ? (saved ?? 0) : 0;
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  /** The route on screen, which is the previous one until a new one has rendered. */
  const onScreen = useRef(route);
  /** How far down each list was when it was left. */
  const positions = useRef(new Map<string, number>());

  /** Shows a route, noting the scroll position while the old view is still on screen. */
  const show = useCallback((next: Route) => {
    const from = onScreen.current;
    if (from.listId && viewOf(from) === "list") positions.current.set(from.listId, window.scrollY);
    setRoute(next);
  }, []);

  // The browser would restore the scroll on back/forward before the other view has rendered,
  // when the page still has the wrong height.
  useEffect(() => {
    history.scrollRestoration = "manual";
  }, []);
  // Before paint, so the page is never seen at the wrong place.
  useLayoutEffect(() => {
    const y = scrollAfter(onScreen.current, route, route.listId ? positions.current.get(route.listId) : undefined);
    onScreen.current = route;
    if (y != null) window.scrollTo(0, y);
  }, [route]);

  useEffect(() => {
    const onChange = () => show(parse(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, [show]);

  /** Navigate; `replace` avoids adding a history entry (used for redirects). */
  const go = useCallback((listId: string, symbol?: string, replace = false, scorecard?: string) => {
    const hash = routeHash(listId, symbol, scorecard);
    if (window.location.hash === hash) return;
    if (replace) {
      history.replaceState(null, "", hash);
      show(parse(hash));
    } else {
      window.location.hash = hash;
    }
  }, [show]);

  return { route, go };
}
