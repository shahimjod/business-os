import { describe, expect, it } from "vitest";
import { emptyLine, updateLine, removeLine, moveLine, lineErrors, addLine } from "./line-editor-state";

const line = (key: string) => ({
  ...emptyLine(key, { accountId: "acc", taxRateId: null }),
  description: "Item",
  unitPrice: "10",
});
const keys = (lines: { key: string }[]) => lines.map((l) => l.key);

describe("line editor state", () => {
  it("changes only the matching line", () => {
    const out = updateLine([line("a"), line("b")], "b", { description: "New" });
    expect(out.map((l) => l.description)).toEqual(["Item", "New"]);
  });

  it("removes a line but keeps the last one", () => {
    expect(keys(removeLine([line("a"), line("b")], "a"))).toEqual(["b"]);
    expect(keys(removeLine([line("a")], "a"))).toEqual(["a"]);
  });

  it("moves lines and stops at both ends", () => {
    const lines = [line("a"), line("b")];
    expect(keys(moveLine(lines, "b", -1))).toEqual(["b", "a"]);
    expect(keys(moveLine(lines, "a", -1))).toEqual(["a", "b"]);
    expect(keys(moveLine(lines, "b", 1))).toEqual(["a", "b"]);
  });

  it.each(["0", "-1", "1.1234567", "abc"])("refuses quantity %s", (quantity) => {
    expect(lineErrors({ ...line("a"), quantity }, "INR").quantity).toBeDefined();
  });

  it("accepts a price of 0", () => {
    expect(lineErrors({ ...line("a"), unitPrice: "0" }, "INR").unitPrice).toBeUndefined();
  });
    it("adds a line at the end", () => {
    expect(keys(addLine([line("a")], "b", { accountId: "acc", taxRateId: null }))).toEqual(["a", "b"]);
  });
});