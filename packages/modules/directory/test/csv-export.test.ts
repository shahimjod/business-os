import { describe, expect, it } from "vitest";
import { en, t } from "@orbit/core/i18n";
import {
  COMPANY_EXPORT_HEADER_KEYS,
  PERSON_EXPORT_HEADER_KEYS,
  companyCsvRow,
  personCsvRow,
  toCsv,
} from "../src/csv/export-format";
import { parseCsvText } from "../src/csv/parse";
import { suggestMapping } from "../src/csv/mapping";
import type {
  ExportCompany,
  ExportPerson,
} from "../src/csv/contract";

describe("CSV export formatting", () => {
  it("exports plain values with CRLF line endings", () => {
    expect(toCsv(["A", "B"], [["x", "y"]])).toBe(
      "A,B\r\nx,y",
    );
  });

  it("quotes commas, quotes and newlines correctly", () => {
    const result = toCsv(
      ["A", "B", "C"],
      [["a,b", 'say "hi"', "l1\nl2"]],
    );

    expect(result).toBe(
      'A,B,C\r\n"a,b","say ""hi""","l1\nl2"',
    );
  });

  it("converts null and undefined values to empty cells", () => {
    expect(toCsv(["A", "B", "C"], [[null, undefined, "z"]])).toBe(
      "A,B,C\r\n,,z",
    );
  });

  it.each(["=1+1", "+44 20", "-5", "@SUM(A1)", "\tx", "\rx"])(
    "guards formula-leading value %j",
    (value) => {
      const result = toCsv(["Value"], [[value]]);
      const parsed = parseCsvText(result);

      expect(parsed.ok).toBe(true);

      if (!parsed.ok) {
        throw new Error(`CSV parsing failed: ${parsed.code}`);
      }

      expect(parsed.csv.rows[0][0]).toBe(`'${value}`);
    },
  );

  it("guards formula-leading values even when they contain newlines", () => {
    const value = '=HYPERLINK("http://x")\nok';
    const result = toCsv(["Value"], [[value]]);
    const parsed = parseCsvText(result);

    expect(parsed.ok).toBe(true);

    if (!parsed.ok) {
      throw new Error(`CSV parsing failed: ${parsed.code}`);
    }

    expect(parsed.csv.rows[0][0]).toBe(`'${value}`);
  });

  it.each(["a-b", "x@y.com", " =1"])(
    "leaves safe value %j untouched",
    (value) => {
      const result = toCsv(["Value"], [[value]]);
      const parsed = parseCsvText(result);

      expect(parsed.ok).toBe(true);

      if (!parsed.ok) {
        throw new Error(`CSV parsing failed: ${parsed.code}`);
      }

      expect(parsed.csv.rows[0][0]).toBe(value);
    },
  );

  it("leaves safe text untouched", () => {
    expect(toCsv(["A", "B"], [["Acme", "a=b"]])).toBe(
      "A,B\r\nAcme,a=b",
    );
  });

  it("formats company fields in the required order and uses the UTC date", () => {
    const company: ExportCompany = {
      name: "Acme",
      domain: "acme.com",
      website: "https://acme.com",
      phone: "+123456789",
      industry: "Technology",
      address: {
        line1: "1 Main Street",
        line2: "Suite 2",
        city: "Bengaluru",
        region: "Karnataka",
        postalCode: "560001",
        country: "India",
      },
      ownerName: "Ashik",
      createdAt: new Date("2026-12-05T23:00:00Z"),
    };

    expect(companyCsvRow(company)).toEqual([
      "Acme",
      "acme.com",
      "https://acme.com",
      "+123456789",
      "Technology",
      "1 Main Street",
      "Suite 2",
      "Bengaluru",
      "Karnataka",
      "560001",
      "India",
      "Ashik",
      "2026-12-05",
    ]);
  });

  it("formats person fields in the order defined by the export headers", () => {
  const person: ExportPerson = {
    firstName: "John",
    lastName: "Smith",
    email: "john@example.com",
    phone: "+123456789",
    jobTitle: "Software Engineer",
    companyName: "Acme",
    ownerName: "Ashik",
    createdAt: new Date("2026-12-05T23:00:00Z"),
  };

  expect(PERSON_EXPORT_HEADER_KEYS).toEqual([
    "directory.field.firstName",
    "directory.field.lastName",
    "directory.field.email",
    "directory.field.phone",
    "directory.field.jobTitle",
    "directory.field.company",
    "directory.field.owner",
    "directory.field.created",
  ]);

  const headers = PERSON_EXPORT_HEADER_KEYS.map((key) => t(key));

  expect(personCsvRow(person)).toEqual([
    "John",
    "Smith",
    "john@example.com",
    "+123456789",
    "Software Engineer",
    "Acme",
    "Ashik",
    "2026-12-05",
  ]);

  expect(personCsvRow(person)).toHaveLength(headers.length);
});

  it("round-trips company values and maps the exported headers", () => {
    const company: ExportCompany = {
      name: 'Acme, "The" Ltd',
      domain: "acme.com",
      website: "https://acme.com",
      phone: null,
      industry: null,
      address: null,
      ownerName: null,
      createdAt: new Date("2026-12-05T23:00:00Z"),
    };

    const headers = COMPANY_EXPORT_HEADER_KEYS.map((key) => t(key));

    const csvText = toCsv(headers, [companyCsvRow(company)]);
    const parsed = parseCsvText(csvText);

    expect(parsed.ok).toBe(true);

    if (!parsed.ok) {
      throw new Error(`CSV parsing failed: ${parsed.code}`);
    }

    expect(parsed.csv.headers).toEqual(headers);
    expect(parsed.csv.rows[0]).toEqual(
      companyCsvRow(company).map((value) => value ?? ""),
    );

    expect(suggestMapping("companies", headers)).toEqual([
      "name",
      "domain",
      "website",
      "phone",
      "industry",
      "addressLine1",
      "addressLine2",
      "city",
      "region",
      "postalCode",
      "country",
      null,
      null,
    ]);
  });

  it("defines every company and person export header key in the English catalog", () => {
    for (const key of [
      ...COMPANY_EXPORT_HEADER_KEYS,
      ...PERSON_EXPORT_HEADER_KEYS,
    ]) {
      expect(en[key], `Missing English translation for ${key}`).toBeDefined();
    }
  });
});
