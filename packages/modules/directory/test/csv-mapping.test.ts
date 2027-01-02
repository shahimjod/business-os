
import { describe, expect, it } from "vitest";
import { COMPANY_FIELDS } from "../src/csv/contract";
import {
  betterKind,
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

  it.each(["employee_id", "Employee ID", "id", "customer_id", "contact id", "user_id"])("never takes the id column %s for a name", (id) => {
    const rows = [["EMP-0001", "Ann Lee"], ["EMP-0002", "Bob Roy"]];
    expect(suggestMapping("people", [id, "name"], rows)).toEqual([null, "fullName"]);
    expect(suggestMapping("companies", [id, "name"], rows)).toEqual([null, "name"]);
  });

  it("returns null for unknown headers", () => {
    expect(suggestMapping("companies", ["Favourite colour"])).toEqual([null]);
  });

  it("reports missing and duplicated mappings", () => {
    expect(mappingProblems("companies", [null])).toEqual({
      missing: ["name"],
      duplicated: [],
      nameConflict: false,
    });

    expect(mappingProblems("companies", ["name", "domain", "domain"])).toEqual({
      missing: [],
      duplicated: ["domain"],
      nameConflict: false,
    });

    expect(mappingProblems("companies", ["name", "domain"])).toEqual({
      missing: [],
      duplicated: [],
      nameConflict: false,
    });
  });
});

describe("company name column", () => {
  it("maps a Company header of a people file to the company name", () => {
    expect(suggestMapping("people", ["First name", "Company", "Company domain"])).toEqual(["firstName", "companyName", "companyDomain"]);
  });
});

describe("full name", () => {
  it.each(["name", "Full Name", "Contact Name", "employee_name", "Customer name"])("is suggested for %s in a people file", (header) => {
    expect(suggestMapping("people", [header, "title"])).toEqual(["fullName", "jobTitle"]);
  });

  it("is not suggested next to a first or last name column", () => {
    expect(suggestMapping("people", ["Name", "First name", "Last name"])).toEqual([null, "firstName", "lastName"]);
  });

  it("satisfies the first name, and conflicts with a first or last name column", () => {
    expect(mappingProblems("people", ["fullName"])).toEqual({ missing: [], duplicated: [], nameConflict: false });
    expect(mappingProblems("people", ["fullName", "firstName"])).toEqual({ missing: [], duplicated: [], nameConflict: true });
    expect(mappingProblems("people", ["fullName", "lastName"]).nameConflict).toBe(true);
  });
});

describe("headers of other products", () => {
  it.each([
    ["Google Contacts", ["First Name", "Last Name", "Organization Name", "Organization Title", "E-mail 1 - Value", "Phone 1 - Value"],
      ["firstName", "lastName", "companyName", "jobTitle", "email", "phone"]],
    ["Outlook", ["Title", "First Name", "Last Name", "Company", "Job Title", "E-mail Address", "Mobile Phone"],
      [null, "firstName", "lastName", "companyName", "jobTitle", "email", "phone"]],
    ["Zoho", ["Contact Name", "Account Name", "Designation", "Mobile Number"], ["fullName", "companyName", "jobTitle", "phone"]],
  ])("maps people of %s", (_, headers, fields) => {
    expect(suggestMapping("people", headers)).toEqual(fields);
  });

  it.each([
    ["Zoho", ["Account Name", "Contact Number", "Billing Street", "Billing City", "Billing State", "Billing Code", "Billing Country"],
      ["name", "phone", "addressLine1", "city", "region", "postalCode", "country"]],
    ["HubSpot", ["Company name", "Company Domain Name", "Website URL", "Street Address", "State/Region", "Company size"],
      ["name", "domain", "website", "addressLine1", "region", null]],
    ["India", ["Company", "Name", "Mailing City", "Pincode"], ["name", null, "city", "postalCode"]],
  ])("maps companies of %s", (_, headers, fields) => {
    expect(suggestMapping("companies", headers)).toEqual(fields);
  });
});

describe("mapping from values", () => {
  const column = (kind: "companies" | "people", header: string, values: string[]) => suggestMapping(kind, [header], values.map((v) => [v]))[0];

  it("recognizes emails, websites and phone numbers under unknown headers", () => {
    expect(column("people", "Login", ["a@x.com", "", "b@x.com"])).toBe("email");
    expect(column("companies", "Online at", ["https://x.com", "www.y.com"])).toBe("website");
    expect(column("people", "Reach at", ["+91 98765 43210", "'+1 555 010 0200", "(555) 010-0200"])).toBe("phone");
  });

  it("needs 80% of the values, a free field and a column about the record itself", () => {
    expect(column("people", "Login", ["a@x.com", "b@x.com", "c@x.com", "d@x.com", "e"])).toBe("email");
    expect(column("people", "Login", ["a@x.com", "b@x.com", "c"])).toBeNull();
    expect(suggestMapping("people", ["Login", "Email"], [["a@x.com", "b@x.com"]])).toEqual([null, "email"]);
    expect(column("people", "Manager email", ["a@x.com"])).toBeNull();
    expect(column("companies", "LinkedIn", ["https://linkedin.com/x"])).toBeNull();
  });

  it.each(["Supervisor Email", "Reports To", "Manager", "Emergency Contact", "Fax", "Spouse", "Referred by"])("never guesses from the values of %s", (header) => {
    expect(column("people", header, ["a@x.com"])).toBeNull();
    expect(column("people", header, ["+91 98765 43210"])).toBeNull();
    expect(column("companies", header, ["+1 555 010 0100"])).toBeNull();
  });

  it("does not take dates, ids, amounts or names for anything", () => {
    for (const values of [["2024-01-31"], ["31.01.2024"], ["9876543210"], ["85000"], ["Ann Lee"], [""]]) {
      expect(column("people", "Other", values)).toBeNull();
      expect(column("companies", "Other", values)).toBeNull();
    }
  });
});

describe("betterKind", () => {
  const COMPANIES = ["name", "domain", "website", "phone", "industry", "addressLine1", "addressLine2", "city", "region", "postalCode", "country"];

  it("recognizes a companies file under People and a people file under Companies", () => {
    expect(betterKind("people", COMPANIES)).toBe("companies");
    expect(betterKind("companies", ["First Name", "Last Name", "Email", "Company"])).toBe("people");
  });

  it("says nothing when the file fits or cannot be told", () => {
    expect(betterKind("companies", COMPANIES)).toBeNull();
    expect(betterKind("people", ["Name", "Email", "Company", "City", "State", "Country", "Address", "Website"])).toBeNull();
    expect(betterKind("people", ["Name", "Mobile", "Address", "City", "State", "Pincode"])).toBeNull();
    expect(betterKind("people", ["Customer Name", "Phone", "City", "State"])).toBeNull();
    expect(betterKind("companies", ["Company", "Email", "Phone", "City"])).toBeNull();
    for (const kind of ["people", "companies"] as const) expect(betterKind(kind, ["Name", "Phone"])).toBeNull();
  });
});
