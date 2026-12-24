import { describe, expect, it } from "vitest";
import {
  companyCsvRow,
  toCsv,
} from "../src/csv/export-format";
import { parseCsvText } from "../src/csv/parse";
import { suggestMapping } from "../src/csv/mapping";
import type { ExportCompany } from "../src/csv/contract";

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
    const result = toCsv(
      ["Value"],
      [['=HYPERLINK("http://x")\nok']],
    );

    expect(result).toContain("'=HYPERLINK");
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

    const headers = [
      "Name",
      "Domain",
      "Website",
      "Phone",
      "Industry",
      "Address Line 1",
      "Address Line 2",
      "City",
      "Region",
      "Postal Code",
      "Country",
      "Owner",
      "Created",
    ];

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
});
