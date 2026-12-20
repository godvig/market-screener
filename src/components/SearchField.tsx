import { forwardRef, useEffect, useId, useMemo, useState } from "react";
import type { SearchResult } from "../../shared/types";
import { api } from "../api";
import { addSuggestions, fieldKey } from "../search";

interface Props {
  /** The text, which also filters the list as it is typed. */
  value: string;
  onChange: (text: string) => void;
  /** Symbols already in the list: never offered again. */
  listed: string[];
  onAdd: (symbol: string) => void;
}

/**
 * The one search field. Typing filters the list at once; stocks that match
 * but are not in the list are offered under "Add to this list". Adding is
 * always an explicit choice: a click, or arrow down and Enter.
 */
export const SearchField = forwardRef<HTMLInputElement, Props>(function SearchField({ value, onChange, listed, onAdd }, ref) {
  const [hits, setHits] = useState<SearchResult[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const listId = useId();

  useEffect(() => {
    const q = value.trim();
    setActive(-1);
    if (q.length < 2) return setHits([]);
    let alive = true;
    const t = setTimeout(
      () =>
        api
          .search(q)
          .then((h) => alive && setHits(h))
          .catch(() => alive && setHits([])),
      300,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [value]);

  const suggestions = useMemo(() => (value.trim().length < 2 ? [] : addSuggestions(hits, listed, value)), [hits, listed, value]);
  const shown = open && suggestions.length > 0;

  const add = (symbol: string) => {
    onAdd(symbol);
    onChange("");
    setHits([]);
    setActive(-1);
  };

  return (
    <div className="add search-field">
      <input
        ref={ref}
        type="search"
        placeholder="Filter or add (e.g. SAND.ST, Tesla)…"
        aria-label="Filter the list, or find a stock to add"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          const a = fieldKey(e.key, { text: value, active: shown ? active : -1, count: shown ? suggestions.length : 0 });
          if (e.key === "Enter" || a.type !== "none") e.preventDefault();
          if (a.type === "move") setActive(a.active);
          else if (a.type === "add") add(suggestions[a.index].symbol);
          else if (a.type === "clear") onChange("");
          else if (a.type === "leave") e.currentTarget.blur();
        }}
      />
      {shown && (
        <div className="hits">
          <div className="hits-head" id={`${listId}-head`}>
            Add to this list
          </div>
          <ul id={listId} role="listbox" aria-labelledby={`${listId}-head`}>
            {suggestions.map((h, i) => (
              <li
                key={h.symbol}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? "active" : undefined}
                // mousedown, not click: the field's blur would close the list first.
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(h.symbol);
                }}
                onMouseEnter={() => setActive(i)}
              >
                {h.asTyped ? (
                  <>
                    Add <strong>{h.symbol}</strong> <span className="muted">as typed</span>
                  </>
                ) : (
                  <>
                    <strong>{h.symbol}</strong> {h.name} <span className="muted">{h.exchange}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
});
