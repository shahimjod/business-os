import { describe, expect, it } from "vitest";
import { createTaskInput, dueDate, listTasksInput, noteText, subjectRef, taskCalendarInput, updateTaskInput } from "../src/activity-schemas";

describe("noteText", () => {
  it.each(["", "   ", "x".repeat(10_001)])("rejects %#", (raw) => expect(noteText.safeParse(raw).success).toBe(false));
  it("accepts 10,000 chars and trims", () => {
    expect(noteText.safeParse("x".repeat(10_000)).success).toBe(true);
    expect(noteText.parse("  hi  ")).toBe("hi");
  });
});

describe("control characters", () => {
  it("note and task text reject control characters other than tab, newline and carriage return", () => {
    const id = "0190a000-0000-7000-8000-000000000001";
    const base = { subjectType: "company", subjectId: id, title: "T", dueDate: "2026-12-23" };
    expect(noteText.safeParse("\u0001".repeat(10_000)).success).toBe(false);
    expect(noteText.safeParse("a\u0000b").success).toBe(false);
    expect(noteText.safeParse("a\u001fb").success).toBe(false);
    expect(noteText.parse("line 1\n\tline 2\r\nend")).toBe("line 1\n\tline 2\r\nend");
    expect(createTaskInput.safeParse({ ...base, text: "x\u0007" }).success).toBe(false);
    expect(createTaskInput.safeParse({ ...base, text: "a\n\tb" }).success).toBe(true);
    expect(updateTaskInput.safeParse({ id, text: "x\u000by" }).success).toBe(false); // mid-string: trim() would strip a trailing \v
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

describe("NUL in a task title or owner id", () => {
  it("is rejected", () => {
    const task = { subjectType: "company", subjectId: "0190f100-0000-7000-8000-00000000000a", title: "Call", dueDate: "2027-01-01" };
    expect(createTaskInput.safeParse({ ...task, title: "a\u0000b" }).success).toBe(false);
    expect(createTaskInput.safeParse({ ...task, ownerId: "a\u0000b" }).success).toBe(false);
    expect(createTaskInput.safeParse(task).success).toBe(true);
  });
});

it("refuses half a surrogate pair in note and task text, which jsonb cannot store", () => {
  expect(noteText.safeParse("a\ud800b").success).toBe(false);
  expect(noteText.safeParse("done 👍").success).toBe(true);
  const task = { subjectType: "company", subjectId: "0190f100-0000-7000-8000-00000000000a", title: "Call", dueDate: "2027-01-01" };
  expect(createTaskInput.safeParse({ ...task, text: "a\ud800b" }).success).toBe(false);
});
