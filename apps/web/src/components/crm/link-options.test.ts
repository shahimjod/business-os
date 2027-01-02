import { expect, it } from "vitest";
import { companyToFill, createName, isPastDue, nameParts, withCreate } from "./link-options";

const acme = { value: "1", label: "Acme" };
const label = (name: string) => `Create ${name}`;

it("offers to create the typed name after the results, only with the right to create", () => {
  const list = withCreate([acme], "  Globex ", label);
  expect(list.map((o) => o.label)).toEqual(["Acme", "Create Globex"]);
  expect(list.map(createName)).toEqual([null, "Globex"]);
  expect(withCreate([], " ", label)).toEqual([]);
  expect(withCreate([acme], "Globex", null)).toEqual([acme]);
});

it("splits a typed name: the last word is the last name", () => {
  expect(nameParts("Ada")).toEqual({ firstName: "Ada", lastName: "" });
  expect(nameParts(" Mary Ann  Lee ")).toEqual({ firstName: "Mary Ann", lastName: "Lee" });
});

it("fills the company from the person only into an empty field with nothing hidden in it", () => {
  const person = { value: "p", label: "Ann", company: acme };
  expect(companyToFill(person, null, false)).toEqual(acme);
  expect(companyToFill(person, { value: "2", label: "Globex" }, false)).toBeNull();
  expect(companyToFill(person, null, true)).toBeNull();
  expect(companyToFill({ value: "p", label: "Ann" }, null, false)).toBeNull();
  expect(companyToFill(null, null, false)).toBeNull();
});

it("an open deal is past due from the day after its date", () => {
  expect(isPastDue("2027-01-01", true, "2027-01-02")).toBe(true);
  expect(isPastDue("2027-01-02", true, "2027-01-02")).toBe(false);
  expect(isPastDue("2027-01-01", false, "2027-01-02")).toBe(false);
  expect(isPastDue(null, true, "2027-01-02")).toBe(false);
  expect(isPastDue("", true, "2027-01-02")).toBe(false);
});
