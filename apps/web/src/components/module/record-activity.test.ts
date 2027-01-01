import { t } from "@orbit/core/i18n";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { describeAction, describeHomeActivity, fieldLabel, RecordActivity, type ActivityEntity, type ActivityItem } from "./record-activity";

const now = new Date("2026-12-23T12:00:00Z");
const render = (items: ActivityItem[], entity: ActivityEntity = "company") => renderToStaticMarkup(createElement(RecordActivity, { items, entity, now }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const activity = (over: Partial<NonNullable<ActivityItem["activity"]>> & { kind: "note" | "task" }): ActivityItem => ({
  id: "a1",
  source: "activity",
  action: `${over.kind}.created`,
  actorName: "Ada Lovelace",
  createdAt: new Date("2026-12-23T11:00:00Z"),
  changedFields: [],
  activity: { text: null, title: null, dueDate: null, completedAt: null, ownerId: "u1", ownerName: "Ada Lovelace", ...over },
});

it("renders a note item's text as plain text", () => {
  for (const entity of ["company", "person", "deal"] as const) {
    const html = render([activity({ kind: "note", text: "<b>x</b>" })], entity);
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
    expect(text(html)).toContain("Ada Lovelace added a note");
    expect(html).toContain("line-clamp-4");
  }
});
it("wraps long task titles inside the timeline", () => {
  const title =
    "https://example.com/a-very-long-pasted-link-without-any-spaces";

  const html = render([activity({ kind: "task", title })], "deal");

  expect(text(html)).toContain(title);
  expect(html).toContain("min-w-0");
  expect(html).toContain("break-words");
});
it("renders a task item with due date and done state", () => {
  const open = text(render([activity({ kind: "task", title: "Call back", dueDate: "2026-12-24" })], "deal"));
  expect(open).toContain("Ada Lovelace added a task");
  expect(open).toContain("Call back");
  expect(open).toContain("Due Dec 24, 2026");
  expect(open).not.toContain("Done");
  const closed = text(render([activity({ kind: "task", title: "Call back", dueDate: "2026-12-24", completedAt: now })], "deal"));
  expect(closed).toContain("Done");
});

it("audit items render unchanged", () => {
  const html = text(
    render([{ id: "x1", source: "audit", action: "company.updated", actorName: "Ada Lovelace", createdAt: now, changedFields: ["name"] }]),
  );
  expect(html).toContain("Ada Lovelace updated this record");
  expect(html).toContain("Changed: Name");
  expect(html).not.toContain("added a note");
});

it("describes company actions and falls back for unknown ones", () => {
  expect(describeAction("company", "company.updated")).toBe("updated this record");
  expect(describeAction("company", "company.owner_changed")).toBe("changed the owner");
  expect(describeAction("company", "company.something_new")).toBe("made a change");
  expect(describeAction("company", "nodot")).toBe("made a change");
});

it("audit actions of another entity type (note.*, task.*) fall back, never the record's own sentence", () => {
  for (const entity of ["company", "person", "deal"] as const) {
    for (const action of ["note.created", "task.created"]) expect(describeAction(entity, action)).toBe("made a change");
  }
  expect(describeAction("company", "note.created")).not.toBe("created this record");
});

it("describes person actions and falls back for unknown ones without raw codes", () => {
  expect(describeAction("person", "person.archived")).toBe("archived this person");
  expect(describeAction("person", "person.something_new")).toBe("made a change");
});

it("labels known fields and falls back for unknown fields without raw keys", () => {
  expect(fieldLabel("ownerId")).toBe("Owner");
  expect(fieldLabel("createdAt")).toBe("Created");
  expect(fieldLabel("archivedAt")).toBe("Archived");
  expect(fieldLabel("not_a_real_field")).toBe("Unknown field");
});

it("describes Home feed actions using existing sentences and generic fallbacks", () => {
  expect(describeHomeActivity("Olivia Owner", "team.created")).toBe("Olivia Owner created a team");
  expect(describeHomeActivity("Olivia Owner", "person.something_new")).toBe("Olivia Owner made a change");
  expect(describeHomeActivity("Olivia Owner", "weird.action")).toBe("Olivia Owner made a change");
  expect(describeHomeActivity("Olivia Owner", "nodot")).toBe("Olivia Owner made a change");
});

it("describes deal actions and falls back for unknown ones without raw codes", () => {
  expect(describeAction("deal", "deal.created")).toBe("created this deal");
  expect(describeAction("deal", "deal.stage_changed")).toBe("moved this deal to another stage");
  expect(describeAction("deal", "deal.owner_changed")).toBe("changed the owner");
  expect(describeAction("deal", "deal.something_new")).toBe("made a change");
  expect(describeAction("deal", "nodot")).toBe("made a change");
});

it("labels deal fields and falls back to a readable generic label", () => {
  expect(fieldLabel("ownerId", "deal")).toBe("Owner");
  expect(fieldLabel("pipelineId", "deal")).toBe("Pipeline");
  expect(fieldLabel("stageId", "deal")).toBe("Stage");
  expect(fieldLabel("companyId", "deal")).toBe("Company");
  expect(fieldLabel("personId", "deal")).toBe("Contact");
  expect(fieldLabel("expectedCloseDate", "deal")).toBe("Expected close date");
  expect(fieldLabel("createdAt", "deal")).toBe("Created");
  expect(fieldLabel("archivedAt", "deal")).toBe("Archived");
  expect(fieldLabel("not_a_real_field", "deal")).toBe("Unknown field");
});

it("every audited deal field maps to a label that is not 'Unknown field'", () => {
  const dealFields: Record<string, unknown> = {
    ownerId: "owner",
    pipelineId: "pipeline",
    stageId: "stage",
    companyId: "company",
    personId: "person",
    createdAt: "created",
    archivedAt: "archived",
    closedAt: "closedAt",
    amount: "amount",
    currency: "currency",
    name: "name",
    expectedCloseDate: "expected close date",
    lostReason: "lost reason",
    status: "status",
  };
  for (const [fieldKey] of Object.entries(dealFields)) {
    expect(fieldLabel(fieldKey, "deal")).not.toBe("Unknown field");
  }
});

it("create rows list no changed fields; update rows still do", () => {
  const row = (action: string): ActivityItem => ({ id: "x", action, actorName: "Ada", createdAt: new Date("2026-12-23T11:00:00Z"), changedFields: ["name", "domain"] });
  for (const [entity, created, updated] of [["company", "company.created", "company.updated"], ["person", "person.created", "person.updated"], ["deal", "deal.created", "deal.updated"]] as const) {
    expect(text(render([row(created)], entity))).not.toContain("Changed");
    expect(text(render([row(updated)], entity))).toContain("Changed");
  }
});

it("names the kind of record for every CRM and directory action on Home", () => {
  const expected: Record<string, string> = {
    "company.created": "created a company",
    "company.updated": "updated a company",
    "company.archived": "archived a company",
    "company.restored": "restored a company",
    "company.owner_changed": "changed a company's owner",
    "person.created": "added a person",
    "person.updated": "updated a person",
    "person.archived": "archived a person",
    "person.restored": "restored a person",
    "person.owner_changed": "changed a person's owner",
    "deal.created": "created a deal",
    "deal.updated": "updated a deal",
    "deal.stage_changed": "moved a deal to another stage",
    "deal.won": "marked a deal as won",
    "deal.lost": "marked a deal as lost",
    "deal.archived": "archived a deal",
    "deal.restored": "restored a deal",
    "deal.owner_changed": "changed a deal's owner",
    "note.created": "added a note",
    "note.updated": "edited a note",
    "note.archived": "archived a note",
    "task.created": "added a task",
    "task.updated": "updated a task",
    "task.completed": "completed a task",
    "task.reopened": "reopened a task",
    "task.archived": "archived a task",
    "task.owner_changed": "reassigned a task",
    "pipeline.seeded": "set up the default pipeline",
    "pipeline.created": "created a pipeline",
    "pipeline.renamed": "renamed a pipeline",
    "pipeline.default_set": "changed the default pipeline",
    "pipeline.archived": "archived a pipeline",
    "stage.added": "added a pipeline stage",
    "stage.updated": "updated a pipeline stage",
    "stage.reordered": "reordered pipeline stages",
    "stage.archived": "archived a pipeline stage",
  };
  for (const [action, sentence] of Object.entries(expected)) {
    expect(describeHomeActivity("Ada", action), action).toBe(`Ada ${sentence}`);
  }
});

it("says the record's Tasks panel is only about open tasks", () => {
  expect(t("crm.tasks.sectionEmpty")).toBe("No open tasks for this record");
});

it("names the kind of thing for saved views and custom fields", () => {
  const sentences = {
    "view.created": "created a saved view",
    "view.renamed": "renamed a saved view",
    "view.shared": "changed the sharing of a saved view",
    "view.deleted": "deleted a saved view",
    "field.created": "created a custom field",
    "field.updated": "updated a custom field",
    "field.archived": "archived a custom field",
    "field.restored": "restored a custom field",
    "field.reordered": "reordered custom fields",
  };
  for (const [action, sentence] of Object.entries(sentences)) {
    expect(describeHomeActivity("Ada", action), action).toBe(`Ada ${sentence}`);
  }
});

it("shows the reason on a lost deal's entry, as plain text", () => {
  const html = render(
    [{ id: "l1", action: "deal.lost", actorName: "Ada", createdAt: new Date("2026-12-23T11:00:00Z"), changedFields: ["status"], lostReason: "<b>Price</b>" }],
    "deal",
  );
  expect(text(html)).toContain("Lost reason: &lt;b&gt;Price&lt;/b&gt;");
});

describe("fieldLabel for custom fields", () => {
  it("shows the definition's label for all three kinds, and the generic one without it", () => {
    for (const entity of ["company", "person", "deal"] as const) expect(fieldLabel("customFields.tier", entity, { tier: "Tier" })).toBe("Tier");
    expect(fieldLabel("customFields.constructor", "deal", { tier: "Tier" })).toBe("Unknown field");
    expect(fieldLabel("customFields.tier", "company")).toBe("Unknown field");
  });
});
describe("showing the newest 5 entries", () => {
  const many = (count: number): ActivityItem[] =>
    Array.from({ length: count }, (_, i) => ({ ...activity({ kind: "note", text: `note-${i + 1}` }), id: `a${i + 1}` }));
  const rows = (html: string) => html.match(/<li/g)?.length ?? 0;

  it("shows all 5 entries and no button", () => {
    const html = render(many(5));
    expect(rows(html)).toBe(5);
    expect(html).not.toContain("<button");
  });

  it("shows the first 5 of 6 entries and a closed Show more button", () => {
    const html = render(many(6));
    expect(rows(html)).toBe(5);
    expect(html).toContain("note-5");
    expect(html).not.toContain("note-6");
    expect(html).toContain('aria-expanded="false"');
    expect(text(html)).toContain("Show more");
  });

  it("keeps the empty state, without a button", () => {
    const html = render([]);
    expect(text(html)).toContain(t("directory.company.activityEmpty"));
    expect(html).not.toContain("<button");
  });
});