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
import type { ExportCompany, ExportPerson } from "../src/csv/contract";

const parse = (text: string) => {
  const parsed = parseCsvText(text);

  if (!parsed.ok) {
    throw new Error(`CSV parsing failed: ${parsed.code}`);
  }

  return parsed.csv;
};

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
      expect(parse(toCsv(["Value"], [[value]])).rows[0]?.[0]).toBe(`'${value}`);
    },
  );

  it("guards formula-leading values even when they contain newlines", () => {
    const value = '=HYPERLINK("http://x")\nok';

    expect(parse(toCsv(["Value"], [[value]])).rows).toEqual([[`'${value}`]]);
  });

  it.each(["a-b", "x@y.com", " =1"])("does not prefix safe value %j", (value) => {
    expect(parse(toCsv(["Value"], [[value]])).rows).toEqual([[value]]);
  });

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

    const headers = COMPANY_EXPORT_HEADER_KEYS.map((k) => t(k));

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

  it("formats person fields in the order of the person headers", () => {
    const person: ExportPerson = {
      firstName: "Ann",
      lastName: "Lee",
      email: "ann@x.com",
      phone: "12345",
      jobTitle: "CTO",
      companyName: "Acme",
      ownerName: "Ashik",
      createdAt: new Date("2026-12-05T23:00:00Z"),
    };
    const row = personCsvRow(person);

    expect(
      Object.fromEntries(
        PERSON_EXPORT_HEADER_KEYS.map((key, index) => [key, row[index]]),
      ),
    ).toEqual({
      "directory.field.firstName": "Ann",
      "directory.field.lastName": "Lee",
      "directory.field.email": "ann@x.com",
      "directory.field.phone": "12345",
      "directory.field.jobTitle": "CTO",
      "directory.field.company": "Acme",
      "directory.field.owner": "Ashik",
      "directory.field.created": "2026-12-05",
    });
    expect(row).toHaveLength(PERSON_EXPORT_HEADER_KEYS.length);
  });

  it("uses only header keys that exist in the English catalog", () => {
    const missing = [
      ...COMPANY_EXPORT_HEADER_KEYS,
      ...PERSON_EXPORT_HEADER_KEYS,
    ].filter((key) => !(key in en));

    expect(missing).toEqual([]);
  });
});
