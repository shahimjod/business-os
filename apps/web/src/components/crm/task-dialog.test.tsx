import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { canSaveTask, createdToast, linkedOption, linkedSubject, TaskDialog, taskFormErrors } from "./task-dialog";

// The real dialog renders in a portal, which static markup drops.
vi.mock("@orbit/ui", async (original) => {
  const Pass = ({ children }: { children: ReactNode }) => <>{children}</>;
  return { ...(await original<typeof import("@orbit/ui")>()), Dialog: Pass, DialogContent: Pass, DialogHeader: Pass, DialogTitle: Pass, DialogFooter: Pass };
});
vi.mock("@/app/(app)/crm/tasks/actions", () => ({ createTaskAction: vi.fn(), updateTaskAction: vi.fn() }));
vi.mock("@/components/shell/record-search-action", () => ({ searchRecordsAction: vi.fn() }));
vi.mock("@/components/shell/shown-org", () => ({ useOrgAction: (a: unknown) => a }));
vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));

const id = "0193b3f0-0000-7000-8000-000000000001";
const props = { open: true, onOpenChange() {}, canAssign: false, members: [], today: "2026-12-31", onSaved() {} };

describe("TaskDialog", () => {
  it("without a subject asks for the linked record", () => {
    const html = renderToStaticMarkup(<TaskDialog {...props} />);
    expect(html).toContain("Linked to");
    expect(html).toContain("Search companies, people and deals");
  });

  it("with a subject has no linked field", () => {
    expect(renderToStaticMarkup(<TaskDialog {...props} subject={{ subjectType: "deal", subjectId: id }} />)).not.toContain("Linked to");
  });

  it("cannot be saved without a record, a title and a date", () => {
    const subject = { subjectType: "deal" as const, subjectId: id };
    expect(canSaveTask("Call", "2026-12-31", subject)).toBe(true);
    expect(canSaveTask("Call", "2026-12-31", null)).toBe(false);
    expect(canSaveTask(" ", "2026-12-31", subject)).toBe(false);
    expect(canSaveTask("Call", "", subject)).toBe(false);
  });

  it("names the kind of each hit and reads the record back from the choice", () => {
    const option = linkedOption({ kind: "person", id, label: "Ada", detail: null, href: "/x" });
    expect(option).toEqual({ value: `person:${id}`, label: "Ada (Person)" });
    expect(linkedSubject(option)).toEqual({ subjectType: "person", subjectId: id });
    expect(linkedSubject(null)).toBeNull();
  });

  it("tells records with one name apart by what the record search shows", () => {
    expect(linkedOption({ kind: "person", id, label: "Ada", detail: "ada@example.com", href: "/x" }).label).toBe("Ada (Person) · ada@example.com");
  });

  it("shows record errors at the linked field, and toasts them when the form has none", () => {
    expect(taskFormErrors({ subjectId: "unknown record" }, true)).toEqual({ linked: "unknown record", unplaced: false });
    expect(taskFormErrors({ subjectType: "bad kind" }, true)).toEqual({ linked: "bad kind", unplaced: false });
    expect(taskFormErrors({ subjectId: "unknown record" }, false)).toEqual({ linked: undefined, unplaced: true });
    expect(taskFormErrors({ title: "too long" }, false).unplaced).toBe(false);
    expect(taskFormErrors(undefined, true)).toEqual({ linked: undefined, unplaced: true });
  });

  it("names the assignee in the toast only when it is somebody else", () => {
    const members = [{ id: "u2", name: "Bo" }];
    expect(createdToast(null, "u1", members)).toBe("Task created");
    expect(createdToast("u1", "u1", members)).toBe("Task created");
    expect(createdToast("u2", "u1", members)).toBe("Task created for Bo");
  });
});
