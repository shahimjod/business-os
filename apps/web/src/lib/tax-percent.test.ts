import { describe, expect, it } from "vitest";
import { bpsToPercent, percentToBps } from "./tax-percent";

describe("percentToBps", () => {
  it.each([
    ["20", 2000],
    ["7.25", 725],
    ["7.5", 750],
    ["0", 0],
    ["0.01", 1],
    [" 19.6 ", 1960],
    ["1000", 100000],
    ["8.1", 810],
  ])("%s -> %i", (input, bps) => expect(percentToBps(input)).toBe(bps));

  it.each(["", "abc", "-1", "7.255", "1000.01", "1e2", "7,25", "1001", ".5", "5."])("rejects %j", (input) =>
    expect(percentToBps(input)).toBeNull(),
  );
});

describe("bpsToPercent", () => {
  it.each([
    [2000, "20"],
    [725, "7.25"],
    [750, "7.5"],
    [1, "0.01"],
    [0, "0"],
    [100000, "1000"],
  ])("%i -> %s", (bps, out) => expect(bpsToPercent(bps)).toBe(out));
});
