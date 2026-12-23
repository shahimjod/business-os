import { describe, expect, it } from "vitest";
import { parseMoreInput, parseTaskView, toTaskSearchParams } from "./task-view";

describe("task view", () => {
  it("defaults to my open tasks, any due date", () => {
    expect(parseTaskView({})).toEqual({ owner: "me", status: "open", due: "any" });
  });

  it("falls back to defaults for unknown values and takes the first array value", () => {
    expect(parseTaskView({ owner: "bogus", status: "x", due: ["overdue", "today"] })).toEqual({ owner: "me", status: "open", due: "overdue" });
  });

  it("round-trips and omits defaults", () => {
    expect(toTaskSearchParams(parseTaskView({}))).toBe("");
    const sp = toTaskSearchParams({ owner: "any", status: "done", due: "next7" });
    expect(sp).toBe("owner=any&status=done&due=next7");
    const back = Object.fromEntries(new URLSearchParams(sp));
    expect(toTaskSearchParams(parseTaskView(back))).toBe(sp);
  });

  it("rejects bad load-more input", () => {
    expect(parseMoreInput(null, "abc")).toEqual({ view: { owner: "me", status: "open", due: "any" }, cursor: "abc" });
    expect(parseMoreInput({ owner: 5 }, "abc")?.view.owner).toBe("me");
    expect(parseMoreInput({}, 42)).toBeNull();
    expect(parseMoreInput({}, "")).toBeNull();
    expect(parseMoreInput({}, "x".repeat(257))).toBeNull();
  });
});
