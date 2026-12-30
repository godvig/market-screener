import { describe, expect, it } from "vitest";
import { isDue, updatedLabel } from "./freshness";

const MIN = 60_000;
const now = 1_000 * MIN;

describe("when the quotes are fetched again", () => {
  it("is after 15 minutes with the page open", () => {
    expect(isDue("tick", { loadedAt: now - 14 * MIN }, now)).toBe(false);
    expect(isDue("tick", { loadedAt: now - 15 * MIN }, now)).toBe(true);
  });

  it("is when the page comes back into view, unless the server would only answer from its cache", () => {
    expect(isDue("back", { loadedAt: now - 2 * MIN }, now)).toBe(true);
    expect(isDue("back", { loadedAt: now - 20_000 }, now)).toBe(false);
  });

  it("does not hammer a server that is away: 15 minutes between tries, or when the page or the network is back", () => {
    const failed = { loadedAt: now - 60 * MIN, triedAt: now - 2 * MIN };
    expect(isDue("tick", failed, now)).toBe(false);
    expect(isDue("tick", { ...failed, triedAt: now - 15 * MIN }, now)).toBe(true);
    expect(isDue("back", { ...failed, triedAt: now - 1_000 }, now)).toBe(true);
    expect(isDue("back", { triedAt: now - 1_000 }, now)).toBe(true); // the first load failed
  });

  it("leaves a load that is running alone, but not one that a sleeping phone left hanging", () => {
    expect(isDue("back", { loadedAt: now - 60 * MIN, triedAt: now - 5_000, busy: true }, now)).toBe(false);
    expect(isDue("back", { loadedAt: now - 60 * MIN, triedAt: now - 30 * MIN, busy: true }, now)).toBe(true);
  });

  it("is never before anything has been asked for", () => {
    expect(isDue("tick", {}, now)).toBe(false);
    expect(isDue("back", {}, now)).toBe(false);
  });
});

describe("the update time in the footer", () => {
  const at = new Date(2026, 11, 29, 21, 56, 52);
  it("is a time today, and has a date on any other day", () => {
    expect(updatedLabel(at, new Date(2026, 11, 29, 23, 0))).toBe("Updated 21:56:52");
    expect(updatedLabel(at, new Date(2026, 11, 30, 7, 0))).toBe("Updated 29 Dec, 21:56:52");
    expect(updatedLabel(at, new Date(2027, 0, 1, 7, 0))).toBe("Updated 29 Dec 2026, 21:56:52");
  });
});
