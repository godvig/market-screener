import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreNotices, Unreachable, restoreQuestion } from "./components/StoreStatus";

const noop = () => {};

describe("the can't-reach screen", () => {
  it("says what happened, that nothing was saved, and offers Retry", () => {
    const html = renderToStaticMarkup(<Unreachable error="Failed to fetch" busy={false} localLists={0} onRetry={noop} />);
    expect(html).toContain("Can&#x27;t reach your Market Screener");
    expect(html).toContain("Nothing has been changed or saved.");
    expect(html).toContain("Failed to fetch");
    expect(html).toMatch(/<button[^>]*>Retry<\/button>/);
    expect(html).not.toContain("Restore");
    expect(html).toContain('role="alert"');
  });

  it("mentions this browser's copy without offering to send it, and asks before any restore", () => {
    const html = renderToStaticMarkup(<Unreachable busy localLists={3} onRetry={noop} />);
    expect(html).toContain("(3 lists)");
    expect(html).not.toContain("Restore");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Trying…<\/button>/);
    expect(restoreQuestion(1)).toMatch(/^Replace the lists on your Market Screener with the copy saved in this browser \(1 list\)\?/);
  });
});

describe("notices under the header", () => {
  it("shows the reload notice as a status line", () => {
    const html = renderToStaticMarkup(
      <StoreNotices notice="Updated on another device, reloaded" offerRestore={false} localLists={0} onDismissNotice={noop} onRestore={noop} onKeep={noop} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Updated on another device, reloaded");
  });

  it("offers this browser's copy when the server has nothing saved", () => {
    const html = renderToStaticMarkup(<StoreNotices offerRestore localLists={2} onDismissNotice={noop} onRestore={noop} onKeep={noop} />);
    expect(html).toContain("Restore this device&#x27;s copy…");
    expect(html).toContain("(2 lists)");
  });

  it("shows nothing when all is well", () => {
    expect(renderToStaticMarkup(<StoreNotices offerRestore={false} localLists={0} onDismissNotice={noop} onRestore={noop} onKeep={noop} />)).toBe("");
  });
});
