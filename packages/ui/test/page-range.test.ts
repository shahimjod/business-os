import { describe, expect, it } from "vitest";
import { pageRange } from "../src/lib/page-range";

describe("pageRange", () => {
  it("first page", () => expect(pageRange(1, 20, 25)).toEqual({ from: 1, to: 20, lastPage: 2, outOfRange: false }));
  it("last partial page", () => expect(pageRange(2, 20, 25)).toEqual({ from: 21, to: 25, lastPage: 2, outOfRange: false }));
  it("empty", () => expect(pageRange(1, 20, 0)).toEqual({ from: 0, to: 0, lastPage: 1, outOfRange: false }));
  it("page beyond range clamps and flags", () => expect(pageRange(5, 20, 25)).toEqual({ from: 21, to: 25, lastPage: 2, outOfRange: true }));
  it("exact multiple", () => expect(pageRange(2, 10, 20)).toEqual({ from: 11, to: 20, lastPage: 2, outOfRange: false }));
});
