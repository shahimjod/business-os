import { expect, it } from "vitest";
import { describeAction, describeHomeActivity, fieldLabel, initials } from "./record-activity";

it("describes company actions and falls back for unknown ones", () => {
  expect(describeAction("company", "company.updated")).toBe("updated this record");
  expect(describeAction("company", "company.owner_changed")).toBe("changed the owner");
  expect(describeAction("company", "company.something_new")).toBe("made a change");
  expect(describeAction("company", "nodot")).toBe("made a change");
});

it("activity rows (notes, tasks) use the generic sentence, never the record's own action", () => {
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
  expect(describeHomeActivity("Olivia Owner", "person.archived")).toBe("Olivia Owner archived this person");
  expect(describeHomeActivity("Olivia Owner", "company.created")).toBe("Olivia Owner created this record");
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

it("builds up to two initials for the avatar", () => {
  expect(initials("Ada Lovelace")).toBe("AL");
  expect(initials("ada")).toBe("A");
  expect(initials("Mary Jane Watson")).toBe("MJ");
  expect(initials("   ")).toBe("?");
});