import { describe, expect, it } from "vitest";
import { diffPerson, type PersonFields } from "./person-form";

const initial: PersonFields = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.test", phone: "1", jobTitle: "", companyId: "c1" };

describe("diffPerson", () => {
  it("is empty when nothing changed, ignoring surrounding spaces", () => {
    expect(diffPerson(initial, { ...initial })).toEqual({});
    expect(diffPerson(initial, { ...initial, firstName: " Ada " })).toEqual({});
  });

  it("holds only the changed field, so a teammate's other edits survive", () => {
    expect(diffPerson(initial, { ...initial, jobTitle: " Analyst " })).toEqual({ jobTitle: "Analyst" });
  });

  it("sends a cleared field as blank and an unlinked company as null", () => {
    expect(diffPerson(initial, { ...initial, phone: "", companyId: null })).toEqual({ phone: "", companyId: null });
  });

  it("never echoes back a company the reader could not see", () => {
    const hidden = { ...initial, companyId: null };
    expect(diffPerson(hidden, { ...hidden, jobTitle: "Analyst" })).toEqual({ jobTitle: "Analyst" });
  });
});
