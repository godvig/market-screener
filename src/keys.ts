/**
 * One guard for the page-wide shortcuts (/, the arrows, Enter on a row, ?).
 * They never fire with a modifier key, while typing, or while something sits
 * on top of the table: a dialog, the legend, the column picker, a menu, the
 * list's delete question, the scorecard editor or the phone drawer.
 */

/** Elements where a key belongs to what is being typed. */
const TYPING = "input, textarea, select, [contenteditable]";
/** Elements whose own Enter must not also open a row. */
const CONTROL = "button, a[href], summary, [role=button], [role=link], [role=menuitem], [role=tab], th[tabindex]";
/** Open things that take the keyboard while they are shown, apart from the legend. */
const OVERLAYS = ['[role="dialog"]:not(.legend)', '[aria-modal="true"]:not(.legend)', '[role="menu"]', ".modal", ".delete-confirm", ".sc-editor", ".layout.menu-open"].join(", ");

interface ElementLike {
  closest(selector: string): unknown;
}
interface DocLike {
  querySelector(selector: string): unknown;
}
interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: unknown;
}

/**
 * True when a shortcut must not fire. With `allowLegend`, an open legend does
 * not block: that is how "?" closes the legend it opened.
 */
export function shortcutBlocked(e: KeyLike, doc: DocLike, allowLegend = false): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const target = e.target as ElementLike | null;
  if (target && typeof target.closest === "function") {
    if (target.closest(TYPING)) return true;
    if (e.key === "Enter" && target.closest(CONTROL)) return true;
  }
  return !!doc.querySelector(allowLegend ? OVERLAYS : `${OVERLAYS}, .legend`);
}
