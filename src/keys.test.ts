import { describe, expect, it } from "vitest";
import { shortcutBlocked } from "./keys";

/** A stand-in for an element: `closest` matches when the selector names one of its kinds. */
const el = (...kinds: string[]) => ({ closest: (sel: string) => (kinds.some((k) => sel.split(/,\s*/).includes(k)) ? {} : null) });
/** A stand-in for the document: `querySelector` finds an overlay when the selector names it. */
const doc = (...open: string[]) => ({ querySelector: (sel: string) => (open.some((o) => sel.split(/,\s*/).includes(o)) ? {} : null) });
const key = (k: string, target: unknown, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target,
  ...mods,
});

describe("shortcut guard", () => {
  it("lets a shortcut through on the page itself", () => {
    for (const k of ["/", "ArrowDown", "ArrowUp", "Enter", "?"]) expect(shortcutBlocked(key(k, el("tr")), doc())).toBe(false);
  });
  it("blocks every shortcut while typing in an input, textarea or select", () => {
    for (const target of [el("input"), el("textarea"), el("select"), el("[contenteditable]")])
      for (const k of ["/", "ArrowDown", "Enter", "?"]) expect(shortcutBlocked(key(k, target), doc())).toBe(true);
  });
  it("blocks while a dialog, the legend, the column picker, a menu or the scorecard editor is open", () => {
    for (const open of ['[role="dialog"]:not(.legend)', ".legend", '[role="menu"]', ".modal", ".sc-editor", ".delete-confirm", ".layout.menu-open"])
      expect(shortcutBlocked(key("ArrowDown", el("tr")), doc(open))).toBe(true);
  });
  it("lets '?' close the legend it opened, but not past another dialog", () => {
    expect(shortcutBlocked(key("?", el("tr")), doc(".legend"), true)).toBe(false);
    expect(shortcutBlocked(key("?", el("tr")), doc('[aria-modal="true"]:not(.legend)'), true)).toBe(true);
  });
  it("ignores keys with Ctrl, Cmd or Alt, so browser shortcuts keep working", () => {
    expect(shortcutBlocked(key("/", el("tr"), { ctrlKey: true }), doc())).toBe(true);
    expect(shortcutBlocked(key("ArrowDown", el("tr"), { altKey: true }), doc())).toBe(true);
    expect(shortcutBlocked(key("Enter", el("tr"), { metaKey: true }), doc())).toBe(true);
  });
  it("leaves Enter to a focused button or link instead of also opening a row", () => {
    expect(shortcutBlocked(key("Enter", el("button")), doc())).toBe(true);
    expect(shortcutBlocked(key("Enter", el("a[href]")), doc())).toBe(true);
    expect(shortcutBlocked(key("ArrowDown", el("button")), doc())).toBe(false);
  });
});
