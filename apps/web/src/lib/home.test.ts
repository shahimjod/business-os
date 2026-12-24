import { describe, expect, it } from "vitest";
import { formatDelta } from "./home";

describe("formatDelta", () => {
  it("up, down (absolute n), same", () => {
    expect(formatDelta(5, 2)).toEqual({ key: "home.figures.up", n: 3 });
    expect(formatDelta(2, 5)).toEqual({ key: "home.figures.down", n: 3 });
    expect(formatDelta(4, 4)).toEqual({ key: "home.figures.same" });
  });
  it("handles large numbers", () => {
    expect(formatDelta(1_234_567, 1_000_000)).toEqual({ key: "home.figures.up", n: 234_567 });
    expect(formatDelta(0, 9_999_999)).toEqual({ key: "home.figures.down", n: 9_999_999 });
  });
});
