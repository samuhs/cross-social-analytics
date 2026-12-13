import { describe, expect, it } from "vitest";

import {
  formatCompact,
  formatInt,
  formatMultiplier,
  formatPer1k,
  formatPercent,
  formatZScore,
  NULL_DISPLAY,
} from "../lib/format";

describe("strict null-preserving formatters", () => {
  it("renders null and undefined strictly as — (never 0)", () => {
    expect(formatInt(null)).toBe(NULL_DISPLAY);
    expect(formatInt(undefined)).toBe(NULL_DISPLAY);
    expect(formatCompact(null)).toBe(NULL_DISPLAY);
    expect(formatPercent(null)).toBe(NULL_DISPLAY);
    expect(formatPer1k(null)).toBe(NULL_DISPLAY);
    expect(formatMultiplier(null)).toBe(NULL_DISPLAY);
    expect(formatZScore(null)).toBe(NULL_DISPLAY);
  });

  it("preserves explicit zero distinct from null", () => {
    expect(formatInt(0)).toBe("0");
    expect(formatCompact(0)).toBe("0");
    expect(formatPercent(0, 1)).toBe("0.0%");
  });

  it("never clamps retention percentages above 100%", () => {
    expect(formatPercent(135.4, 1)).toBe("135.4%");
    expect(formatPercent(118.42, 2)).toBe("118.42%");
  });
});
