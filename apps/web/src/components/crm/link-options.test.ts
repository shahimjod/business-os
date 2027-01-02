import { expect, it } from "vitest";
import { companyToFill, createLinks, createName, createRequests, isPastDue, nameParts, withCreate } from "./link-options";

const acme = { value: "1", label: "Acme" };
const label = (name: string) => `Create ${name}`;

it("offers to create the typed name after the results, only with the right to create", () => {
  const list = withCreate([acme], "  Globex ", label);
  expect(list.map((o) => o.label)).toEqual(["Acme", "Create Globex"]);
  expect(list.map(createName)).toEqual([null, "Globex"]);
  expect(withCreate([], " ", label)).toEqual([]);
  expect(withCreate([acme], "Globex", null)).toEqual([acme]);
});

it("marks the create entry, so that the list never preselects it", () => {
  expect(withCreate([acme], "Globex", label).map((o) => o.action)).toEqual([undefined, true]);
});

it("offers no second company of the same name, but a second person", () => {
  expect(withCreate([acme], " ACME ", label, true)).toEqual([acme]);
  expect(withCreate([acme], "Acm", label, true)).toHaveLength(2);
  expect(withCreate([acme], "Acme", label)).toHaveLength(2);
});

it("creating needs the right to read as well: a record nobody may read cannot be linked", () => {
  const may = (...granted: string[]) => createLinks((p) => granted.includes(p));
  expect(may("directory.company.create", "directory.person.create", "directory.person.read")).toEqual({ company: false, person: true });
});

it("a late answer counts only while nothing newer was chosen in its field", () => {
  const requests = createRequests();
  const company = requests.start("company", "Acme")!;
  const person = requests.start("person", "Ann")!;
  expect([company.counts(), person.counts()]).toEqual([true, true]);
  requests.choose("company");
  expect([company.counts(), person.counts()]).toEqual([false, true]);
  const other = requests.start("company", "Globex")!;
  expect([company.counts(), other.counts()]).toEqual([false, true]);
  requests.drop();
  expect([other.counts(), person.counts()]).toEqual([false, false]);
});

it("the same name is not created twice while the first request runs; the first answer then counts again", () => {
  const requests = createRequests();
  const first = requests.start("company", "Acme")!;
  expect(requests.start("company", " acme ")).toBeNull();
  expect(requests.start("person", "Acme")).not.toBeNull();
  requests.choose("company");
  expect(first.counts()).toBe(false);
  expect(requests.start("company", "Acme")).toBeNull();
  expect(first.counts()).toBe(true);
  first.end();
  expect(requests.start("company", "Acme")).not.toBeNull();
});

it("is busy until the last request ends", () => {
  const requests = createRequests();
  const a = requests.start("company", "Acme")!;
  const b = requests.start("person", "Ann")!;
  a.end();
  expect(requests.busy()).toBe(true);
  b.end();
  expect(requests.busy()).toBe(false);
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
