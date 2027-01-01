import { describe, expect, it } from "vitest";
import { addDays, gridRange, monthGrid, parseDay, parseMonth, shiftMonth, weekDays, weekRangeLabel } from "./calendar";

describe("calendar helper", () => {
  it("builds a 6x7 Monday-first grid", () => {
    const g = monthGrid("2026-12");
    expect(g).toHaveLength(6);
    expect(g.every((r) => r.length === 7)).toBe(true);
    expect(g[0]![0]).toBe("2026-11-30");
    expect(g[5]![6]).toBe("2027-01-10");
  });

  it("handles February and leap years", () => {
    const feb = monthGrid("2027-02").flat();
    expect(monthGrid("2027-02")).toHaveLength(6);
    expect(feb).toContain("2027-02-28");
    expect(feb).not.toContain("2027-02-29");
    expect(monthGrid("2028-02").flat()).toContain("2028-02-29");
  });

  it("returns Monday to Sunday for a week", () => {
    expect(weekDays("2026-12-23")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(weekDays("2026-12-21")[0]).toBe("2026-12-21");
    expect(weekDays("2026-12-27")[0]).toBe("2026-12-21");
  });

  it("shifts months across year ends", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 0)).toBe("2026-12");
  });

  it("adds days across a DST change", () => {
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("falls back to today for invalid input", () => {
    expect(parseMonth("2026-13", "2026-12-23")).toBe("2026-12");
    expect(parseMonth("x", "2026-12-23")).toBe("2026-12");
    expect(parseMonth(undefined, "2026-12-23")).toBe("2026-12");
    expect(parseMonth("2027-03", "2026-12-23")).toBe("2027-03");
    expect(parseDay("2026-02-30", "2026-12-23")).toBe("2026-12-23");
    expect(parseDay(undefined, "2026-12-23")).toBe("2026-12-23");
    expect(parseDay("2026-02-28", "2026-12-23")).toBe("2026-02-28");
  });

  it("gives the first and last grid cell", () => {
    expect(gridRange("2026-12")).toEqual({ from: "2026-11-30", to: "2027-01-10" });
  });

  it("formats a week range as readable dates", () => {
    expect(weekRangeLabel("2026-12-21", "2026-12-27")).toBe("Dec 21\u2009–\u200927, 2026");
    expect(weekRangeLabel("2026-12-28", "2027-01-03")).toBe("Dec 28, 2026\u2009–\u2009Jan 3, 2027");
  });
});
