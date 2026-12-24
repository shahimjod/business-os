import { describe, expect, it } from "vitest";
import { diffCompany, formFromRow, hasUnplacedError } from "./company-form";

const base = formFromRow({ name: "Acme", domain: "acme.com", website: null, phone: null, industry: null, address: { city: "Oslo" } });

describe("diffCompany", () => {
  it("is empty when nothing changed (whitespace ignored)", () => {
    expect(diffCompany(base, { ...base, name: " Acme " })).toEqual({});
  });
  it("sends only changed fields and nulls cleared ones", () => {
    expect(diffCompany(base, { ...base, domain: "", industry: "Retail" })).toEqual({ domain: null, industry: "Retail" });
  });
  it("sends the whole address without blanks, or null when emptied", () => {
    expect(diffCompany(base, { ...base, country: "no" })).toEqual({ address: { city: "Oslo", country: "no" } });
    expect(diffCompany(base, { ...base, city: "" })).toEqual({ address: null });
  });
});

describe("diffCompany identity", () => {
  it("gives {} for identical forms and exactly the name when only it changes", () => {
    expect(diffCompany(base, base)).toEqual({});
    expect(diffCompany(base, { ...base, name: "Acme 2" })).toEqual({ name: "Acme 2" });
  });
});

describe("hasUnplacedError", () => {
  it("is false when every error has a field to show it at", () => {
    expect(hasUnplacedError(undefined, ["name"])).toBe(false);
    expect(hasUnplacedError({ ownerId: "not a member" }, ["name", "ownerId"])).toBe(false);
  });

  it("is true when any error has no place, such as an owner error without an owner field", () => {
    expect(hasUnplacedError({ name: "required", ownerId: "not a member" }, ["name"])).toBe(true);
  });
});
