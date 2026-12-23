import { describe, expect, it } from "vitest";
import { dueDate, listTasksInput, noteText, subjectRef, taskCalendarInput, updateTaskInput } from "../src/activity-schemas";

describe("noteText", () => {
  it.each(["", "   ", "x".repeat(10_001)])("rejects %#", (raw) => expect(noteText.safeParse(raw).success).toBe(false));
  it("accepts 10,000 chars and trims", () => {
    expect(noteText.safeParse("x".repeat(10_000)).success).toBe(true);
    expect(noteText.parse("  hi  ")).toBe("hi");
  });
});

describe("dueDate", () => {
  it.each(["2026-02-30", "1999-12-31", "2101-01-01", "2026-12-23T00:00:00Z", "26-12-23"])("rejects %s", (raw) =>
    expect(dueDate.safeParse(raw).success).toBe(false),
  );
  it.each(["2000-01-01", "2026-12-23", "2100-12-31"])("accepts %s", (raw) => expect(dueDate.parse(raw)).toBe(raw));
});

describe("taskCalendarInput", () => {
  it("rejects to < from and a 43-day span; accepts 42 days", () => {
    expect(taskCalendarInput.safeParse({ from: "2026-12-10", to: "2026-12-09" }).success).toBe(false);
    expect(taskCalendarInput.safeParse({ from: "2026-12-01", to: "2027-01-12" }).success).toBe(false); // 43 days inclusive
    expect(taskCalendarInput.parse({ from: "2026-12-01", to: "2027-01-11" })).toEqual({ from: "2026-12-01", to: "2027-01-11", owner: "me" });
    expect(taskCalendarInput.safeParse({ from: "2026-12-01", to: "2026-12-01" }).success).toBe(true);
  });
});

describe("other inputs", () => {
  it("subjectRef rejects unknown subject types and non-uuids", () => {
    expect(subjectRef.safeParse({ subjectType: "invoice", subjectId: "0190a000-0000-7000-8000-000000000001" }).success).toBe(false);
    expect(subjectRef.safeParse({ subjectType: "company", subjectId: "nope" }).success).toBe(false);
  });
  it("listTasksInput defaults", () => {
    expect(listTasksInput.parse({})).toEqual({ owner: "me", status: "open", due: "any", limit: 50 });
    expect(listTasksInput.safeParse({ limit: 101 }).success).toBe(false);
  });
  it("updateTaskInput strips unknown keys and allows clearing text", () => {
    const id = "0190a000-0000-7000-8000-000000000001";
    expect(updateTaskInput.parse({ id, kind: "note", subjectId: id, text: null })).toEqual({ id, text: null });
  });
});
