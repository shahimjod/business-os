import { t } from "@orbit/core/i18n";
import { describe, expect, it } from "vitest";
import { addLine, emptyLine, focusTarget, lineErrors, moveLine, removeLine, updateLine } from "./line-editor-state";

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

  it("adds a line at the end", () => {
    expect(keys(addLine([line("a")], "b", { accountId: "acc", taxRateId: null }))).toEqual(["a", "b"]);
  });

  it.each(["0", "-1", "1.1234567", "abc", "1234567890123"])("refuses quantity %s", (quantity) => {
    expect(lineErrors({ ...line("a"), quantity }, "INR").quantity).toBeDefined();
  });

  it("accepts a price of 0", () => {
    expect(lineErrors({ ...line("a"), unitPrice: "0" }, "INR").unitPrice).toBeUndefined();
  });

  it("says when a required field is empty", () => {
    const errors = lineErrors({ ...line("a"), description: "", quantity: "", unitPrice: "" }, "INR");
    for (const error of [errors.description, errors.quantity, errors.unitPrice]) expect(error).toBe(t("errors.required"));
  });

  it("requires the Arabic description only when bilingual", () => {
    expect(lineErrors(line("a"), "SAR").descriptionAr).toBeUndefined();
    expect(lineErrors(line("a"), "SAR", true).descriptionAr).toBeDefined();
    expect(lineErrors({ ...line("a"), descriptionAr: "تفاح" }, "SAR", true).descriptionAr).toBeUndefined();
  });

  it("picks where the focus goes", () => {
    const lines = [line("a"), line("b"), line("c")];
    expect(focusTarget(lines, "b", "remove")).toBe("remove:c");
    expect(focusTarget(lines, "c", "remove")).toBe("remove:b");
    expect(focusTarget(lines.slice(0, 2), "a", "remove")).toBe("add");
    expect(focusTarget(lines, "b", "up")).toBe("down:b");
    expect(focusTarget(lines, "c", "up")).toBe("up:c");
    expect(focusTarget(lines, "b", "down")).toBe("up:b");
    expect(focusTarget(lines, "a", "down")).toBe("down:a");
  });
});