import { describe, expect, it } from "vitest";
import { moveId, stagePercentToBps } from "./helpers";

describe("moveId", () => {
  const ids = ["a", "b", "c"];

  it("moves an item up or down by one", () => {
    expect(moveId(ids, "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveId(ids, "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveId(ids, "c", -1)).toEqual(["a", "c", "b"]);
  });

  it("returns null at the edges or for an unknown id, and never mutates the input", () => {
    expect(moveId(ids, "a", -1)).toBeNull();
    expect(moveId(ids, "c", 1)).toBeNull();
    expect(moveId(ids, "x", 1)).toBeNull();
    expect(ids).toEqual(["a", "b", "c"]);
  });
});

describe("stagePercentToBps", () => {
  it.each([
    ["0", 0],
    ["25", 2500],
    ["12.5", 1250],
    ["100", 10000],
  ])("%s -> %i", (input, bps) => expect(stagePercentToBps(input)).toBe(bps));

  it.each(["", "abc", "-5", "100.01", "101", "12.345"])("rejects %j", (input) => expect(stagePercentToBps(input)).toBeNull());
});

