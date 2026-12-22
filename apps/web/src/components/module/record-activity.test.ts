import { expect, it } from "vitest";
import { describeAction, describeHomeActivity, fieldLabel, initials } from "./record-activity";

it("describes company actions and falls back for unknown ones", () => {
  expect(describeAction("company", "company.updated")).toBe("updated this record");
  expect(describeAction("company", "company.owner_changed")).toBe("changed the owner");
  expect(describeAction("company", "company.something_new")).toBe("made a change");
  expect(describeAction("company", "nodot")).toBe("made a change");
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

it("builds up to two initials for the avatar", () => {
  expect(initials("Ada Lovelace")).toBe("AL");
  expect(initials("ada")).toBe("A");
  expect(initials("Mary Jane Watson")).toBe("MJ");
  expect(initials("   ")).toBe("?");
});