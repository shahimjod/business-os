import { describe, expect, it } from "vitest";
import { uniqueRows } from "./unique-rows";

const id = (r: { id: string }) => r.id;

describe("uniqueRows", () => {
  it("keeps the first row of an id that appears twice", () => {
    const rows = [{ id: "a", n: 1 }, { id: "b", n: 2 }, { id: "a", n: 3 }];
    expect(uniqueRows(rows, id)).toEqual([{ id: "a", n: 1 }, { id: "b", n: 2 }]);
  });

  it("returns the same array when no id repeats", () => {
    const rows = [{ id: "a" }, { id: "b" }];
    expect(uniqueRows(rows, id)).toBe(rows);
  });
});
