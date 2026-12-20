import { describe, expect, it } from "vitest";
import { fmtBig } from "./format";

describe("fmtBig", () => {
  it("writes trillions as tn and billions as bn", () => {
    expect(fmtBig(1.22e12)).toBe("1.22 tn");
    expect(fmtBig(250.3e9)).toBe("250.3 bn");
    expect(`${fmtBig(1.22e12)} SEK`).toBe("1.22 tn SEK");
  });

  it("writes millions as m and keeps smaller amounts whole", () => {
    expect(fmtBig(12.5e6)).toBe("12.5 m");
    expect(fmtBig(950_000)).toBe("950,000");
  });

  it("keeps the sign and shows a dash for no value", () => {
    expect(fmtBig(-3.4e9)).toBe("-3.4 bn");
    expect(fmtBig(null)).toBe("–");
    expect(fmtBig(Number.NaN)).toBe("–");
  });

  it("switches unit at the boundary", () => {
    expect(fmtBig(999.9e9)).toBe("999.9 bn");
    expect(fmtBig(1e12)).toBe("1.00 tn");
  });
});
