import { describe, expect, it } from "vitest";
import { groupByDay, inBounds, taskHref } from "./task-calendar-data";

describe("task calendar data", () => {
  it("links to the subject record tasks section", () => {
    expect(taskHref({ subjectType: "company", subjectId: "a" })).toBe("/directory/companies/a#tasks");
    expect(taskHref({ subjectType: "person", subjectId: "b" })).toBe("/directory/people/b#tasks");
    expect(taskHref({ subjectType: "deal", subjectId: "c" })).toBe("/crm/deals/c#tasks");
  });
  it("groups tasks by due date keeping order", () => {
    const m = groupByDay([{ dueDate: "2026-12-01", id: "1" }, { dueDate: "2026-12-02", id: "2" }, { dueDate: "2026-12-01", id: "3" }]);
    expect(m.get("2026-12-01")?.map((x) => x.id)).toEqual(["1", "3"]);
    expect(m.get("2026-12-02")).toHaveLength(1);
  });
});

describe("inBounds", () => {
  it("rejects ranges outside the service limits", () => {
    expect(inBounds("2026-11-30", "2027-01-10")).toBe(true);
    expect(inBounds("1999-11-29", "2000-01-09")).toBe(false);
    expect(inBounds("2100-11-30", "2101-01-09")).toBe(false);
    expect(inBounds("2000-01-01", "2100-12-31")).toBe(true);
    expect(inBounds("1999-12-31", "2000-01-01")).toBe(false);
    expect(inBounds("2100-12-31", "2101-01-01")).toBe(false);
    expect(inBounds("9999-12-27", "+010000-01-06")).toBe(false);
  });
});
