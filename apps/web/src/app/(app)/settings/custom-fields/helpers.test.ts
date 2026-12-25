import { describe, expect, it } from "vitest";
import { boundText, parseBound } from "./helpers";

describe("parseBound", () => {
  it("reads blank as no bound", () => {
    expect(parseBound("")).toBeUndefined();
    expect(parseBound("  ")).toBeUndefined();
  });
  it("reads plain decimals", () => {
    expect(parseBound(" -2.5 ")).toBe(-2.5);
    expect(parseBound("100")).toBe(100);
  });
  it("rejects anything else instead of dropping it", () => {
    for (const bad of ["abc", "1,5", "0x10", "1e3", "9".repeat(400)]) expect(parseBound(bad)).toBeNull();
  });
});

describe("boundText", () => {
  it("writes a stored bound so that parseBound reads it back", () => {
    for (const n of [0, -2.5, 1e-7, -0.000000123, 0.1, 1234567.891, 1e21]) expect(parseBound(boundText(n))).toBe(n);
    expect(boundText(undefined)).toBe("");
  });
});
