import { expect, it } from "vitest";
import { describeAction, fieldLabel, initials } from "./record-activity";

it("describes company actions and falls back for unknown ones", () => {
  expect(describeAction("company", "company.updated")).toBe("updated this record");
  expect(describeAction("company", "company.owner_changed")).toBe("changed the owner");
  expect(describeAction("company", "company.something_new")).toBe("made a change");
  expect(describeAction("company", "nodot")).toBe("made a change");
});

it("describes person actions and shows the raw action when unknown", () => {
  expect(describeAction("person", "person.archived")).toBe("archived this person");
  expect(describeAction("person", "person.something_new")).toBe("made a change (person.something_new)");
});

it("labels the owner field and falls back to the raw field name", () => {
  expect(fieldLabel("ownerId")).toBe("Owner");
  expect(fieldLabel("not_a_real_field")).toBe("not_a_real_field");
});

it("builds up to two initials for the avatar", () => {
  expect(initials("Ada Lovelace")).toBe("AL");
  expect(initials("ada")).toBe("A");
  expect(initials("Mary Jane Watson")).toBe("MJ");
  expect(initials("   ")).toBe("?");
});