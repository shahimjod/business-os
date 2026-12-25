
import { describe, expect, it } from "vitest";
import { COMPANY_FIELDS } from "../src/csv/contract";
import {
  mappingProblems,
  normalizeHeader,
  suggestMapping,
} from "../src/csv/mapping";

describe("CSV column mapping", () => {
  it("normalizes header names", () => {
    expect(normalizeHeader("E-mail Address")).toBe("emailaddress");
  });

  it("suggests company fields from export headers", () => {
    const headers = [
      "Name", "Domain", "Website", "Phone", "Industry",
      "Address line 1", "Address line 2", "City", "State / region",
      "Postal code", "Country", "Owner", "Created",
    ];

    expect(suggestMapping("companies", headers)).toEqual([
      ...COMPANY_FIELDS, null, null,
    ]);
  });

  it("suggests people fields from common headers", () => {
    const headers = [
      "First Name", "Surname", "E-mail", "Job Title", "Company Domain",
    ];

    expect(suggestMapping("people", headers)).toEqual([
      "firstName", "lastName", "email", "jobTitle", "companyDomain",
    ]);
  });

  it("never suggests the same field twice", () => {
    expect(suggestMapping("people", ["Email", "Work email"])).toEqual([
      "email", null,
    ]);
  });

  it("returns null for unknown headers", () => {
    expect(suggestMapping("companies", ["Favourite colour"])).toEqual([null]);
  });

  it("reports missing and duplicated mappings", () => {
    expect(mappingProblems("companies", [null])).toEqual({
      missing: ["name"],
      duplicated: [],
    });

    expect(mappingProblems("companies", ["name", "domain", "domain"])).toEqual({
      missing: [],
      duplicated: ["domain"],
    });

    expect(mappingProblems("companies", ["name", "domain"])).toEqual({
      missing: [],
      duplicated: [],
    });
  });
});

describe("company name column", () => {
  it("maps a Company header of a people file to the company name", () => {
    expect(suggestMapping("people", ["First name", "Company", "Company domain"])).toEqual(["firstName", "companyName", "companyDomain"]);
  });
});
