import { describe, expect, it, vi } from "vitest";
import type {
  ColumnMapping,
  ParsedCsv,
  RawImportRow,
  ImportCompanyRow,
  ImportPersonRow,
} from "../src/csv/contract";
import {
  chunkRows,
  dropInFileDuplicates,
  toRawRows,
  validateRows,
} from "../src/csv/rows";
import { t } from "@orbit/core/i18n";
import { COMPANY_EXPORT_HEADER_KEYS, companyCsvRow, toCsv } from "../src/csv/export-format";
import { suggestMapping } from "../src/csv/mapping";
import { parseCsvText } from "../src/csv/parse";

describe("toRawRows", () => {
  it("trims values and omits blank cells", () => {
    const csv: ParsedCsv = {
      headers: ["Name", "Domain"],
      rows: [["  Acme ", ""]],
    };
    const mapping: ColumnMapping = ["name", "domain"];

    expect(toRawRows(csv, mapping)).toEqual([
      { row: 2, values: { name: "Acme" } },
    ]);
  });

  it("does not copy ignored columns", () => {
    const csv: ParsedCsv = {
      headers: ["Name", "Ignore"],
      rows: [["Acme", "Do not import"]],
    };
    const mapping: ColumnMapping = ["name", null];

    expect(toRawRows(csv, mapping)).toEqual([
      { row: 2, values: { name: "Acme" } },
    ]);
  });
});

describe("validateRows", () => {
  it("normalizes company domain and builds address", () => {
    const raw: RawImportRow[] = [
      {
        row: 2,
        values: {
          name: "Acme",
          domain: "https://www.Acme.com/x",
          city: "Leeds",
          country: "gb",
        },
      },
    ];

    const result = validateRows("companies", raw);

    expect(result.issues).toEqual([]);
    expect(result.valid).toEqual([
      {
        row: 2,
        name: "Acme",
        domain: "acme.com",
        address: { city: "Leeds", country: "GB" },
      },
    ]);
  });

  it("reports a missing required company name as required", () => {
    const result = validateRows("companies", [
      { row: 5, values: { domain: "a.com" } },
    ]);

    expect(result.valid).toEqual([]);
    expect(result.issues).toEqual([
      { row: 5, field: "name", code: "required" },
    ]);
  });

  it("leaves an invalid email out and warns about it", () => {
    const result = validateRows("people", [
      { row: 2, values: { firstName: "Ann", email: "nope" } },
    ]);

    expect(result.valid).toEqual([{ row: 2, firstName: "Ann" }]);
    expect(result.issues).toEqual([]);
    expect(result.warnings).toEqual([
      { row: 2, field: "email", code: "invalid", value: "nope" },
    ]);
  });

  it("maps nested address issues back to the import field", () => {
    const result = validateRows("companies", [
      {
        row: 2,
        values: { name: "Acme", city: "Leeds", country: "Atlantis" },
      },
    ]);

    expect(result.valid).toEqual([{ row: 2, name: "Acme", address: { city: "Leeds" } }]);
    expect(result.issues).toEqual([]);
    expect(result.warnings).toEqual([
      { row: 2, field: "country", code: "invalid", value: "Atlantis" },
    ]);
  });

  it("trims and lowercases person email", () => {
    const result = validateRows("people", [
      {
        row: 2,
        values: { firstName: "Ann", email: " Ann@X.COM " },
      },
    ]);

    expect(result.issues).toEqual([]);
    expect(result.valid[0]?.email).toBe("ann@x.com");
  });
});

describe("dropInFileDuplicates", () => {
  it("keeps the first company domain and rows without a key", () => {
    const rows: ImportCompanyRow[] = [
      { row: 2, name: "A", domain: "a.com" },
      { row: 3, name: "B", domain: "b.com" },
      { row: 4, name: "A again", domain: "a.com" },
      { row: 5, name: "No domain" },
    ];

    expect(dropInFileDuplicates("companies", rows)).toEqual({
      unique: [rows[0], rows[1], rows[3]],
      duplicateRows: [4],
    });
  });

  it("deduplicates people by email", () => {
    const rows: ImportPersonRow[] = [
      { row: 2, firstName: "Ann", email: "ann@x.com" },
      { row: 3, firstName: "Ann Again", email: "ann@x.com" },
    ];

    expect(dropInFileDuplicates("people", rows)).toEqual({
      unique: [rows[0]],
      duplicateRows: [3],
    });
  });
});

describe("chunkRows", () => {
  it("splits rows by the default count limit", () => {
    const rows = Array.from({ length: 2500 }, (_, i) => ({ id: i }));

    expect(chunkRows(rows).map((chunk) => chunk.length)).toEqual([
      1000, 1000, 500,
    ]);
  });

  it("splits rows by UTF-8 JSON byte size and preserves order", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      id: i,
      value: "x".repeat(200_000),
    }));

    const chunks = chunkRows(rows, { rows: 1000, bytes: 800_000 });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat()).toEqual(rows);

    for (const chunk of chunks) {
      expect(
        new TextEncoder().encode(JSON.stringify(chunk)).length,
      ).toBeLessThanOrEqual(800_000);
    }
  });

  it("keeps a single oversized row in its own chunk", () => {
    const rows = [
      { id: 1, value: "x".repeat(900_000) },
      { id: 2, value: "small" },
    ];

    const chunks = chunkRows(rows, { rows: 1000, bytes: 800_000 });

    expect(chunks).toEqual([[rows[0]], [rows[1]]]);
  });
});

describe("chunkRows boundaries", () => {
  const byteLength = (value: unknown) =>
    new TextEncoder().encode(JSON.stringify(value)).length;
  const rows = [{ v: "é" }, { v: "日本" }, { v: "é日本" }];

  it("returns no chunks for empty input", () => {
    expect(chunkRows([])).toEqual([]);
  });

  it("counts UTF-8 bytes, not string length", () => {
    const chunks = chunkRows(rows, {
      rows: 1000,
      bytes: JSON.stringify(rows).length,
    });

    expect(chunks).toEqual([[rows[0], rows[1]], [rows[2]]]);
  });

  it("gives one chunk for exactly limits.rows rows", () => {
    expect(chunkRows(rows, { rows: 3, bytes: 800_000 })).toEqual([rows]);
  });

  it("gives one chunk for exactly limits.bytes bytes, two for one less", () => {
    const bytes = byteLength(rows);

    expect(chunkRows(rows, { rows: 1000, bytes })).toEqual([rows]);
    expect(chunkRows(rows, { rows: 1000, bytes: bytes - 1 })).toEqual([
      [rows[0], rows[1]],
      [rows[2]],
    ]);
  });

  it("serialises each row once, not the growing chunk", () => {
    const spy = vi.spyOn(JSON, "stringify");

    try {
      chunkRows(rows);
      expect(spy.mock.calls.map(([value]) => value)).toEqual(rows);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("validateRows edge cases", () => {
  it("returns nothing for empty input", () => {
    expect(validateRows("companies", [])).toEqual({ valid: [], issues: [], warnings: [] });
    expect(validateRows("people", [])).toEqual({ valid: [], issues: [], warnings: [] });
  });

  it("reports every issue of a row where every field is invalid", () => {
    const values = {
      name: "x".repeat(201),
      domain: "not a domain",
      website: "nope",
      phone: "1".repeat(51),
      industry: "x".repeat(101),
      addressLine1: "x".repeat(201),
      addressLine2: "x".repeat(201),
      city: "x".repeat(101),
      region: "x".repeat(101),
      postalCode: "1".repeat(21),
      country: "Germany",
    };

    const result = validateRows("companies", [{ row: 2, values }]);

    expect(result.valid).toEqual([]);
    expect(result.issues).toEqual(
      Object.keys(values).map((field) => {
        const max = { name: 200, phone: 50, industry: 100, addressLine1: 200, addressLine2: 200, city: 100, region: 100, postalCode: 20 }[field];
        return max ? { row: 2, field, code: "tooLong", max } : { row: 2, field, code: "invalid" };
      }),
    );
  });
});

describe("export formula guard on import", () => {
  const phoneOf = (cell: string) =>
    toRawRows({ headers: ["Phone"], rows: [[cell]] }, ["phone"])[0]?.values.phone;

  it("drops the apostrophe only before a formula character", () => {
    expect(phoneOf("'+1 555 0200")).toBe("+1 555 0200");
    for (const start of ["=", "-", "@"]) expect(phoneOf(`'${start}x`)).toBe(`${start}x`);
    expect(phoneOf("'\tx")).toBe("x");
    expect(phoneOf("'Hello")).toBe("'Hello");
    expect(phoneOf("O'Brien")).toBe("O'Brien");
  });

  it("round-trips an exported phone number", () => {
    const text = toCsv(["First name", "Phone"], [["Ada", "+1 555 0200"]]);
    expect(text).toContain("'+1 555 0200");
    const parsed = parseCsvText(text);
    if (!parsed.ok) throw new Error(parsed.code);
    const { valid, issues } = validateRows("people", toRawRows(parsed.csv, ["firstName", "phone"]));
    expect(issues).toEqual([]);
    expect(valid[0]?.phone).toBe("+1 555 0200");
  });
});

describe("imported names", () => {
  it("collapses repeated spaces in company and person names (F-14)", () => {
    const company = validateRows("companies", [{ row: 2, values: { name: "FALCON   SUPPLIES \u00a0 LLC" } }]);
    expect(company.valid[0]?.name).toBe("FALCON SUPPLIES LLC");
    const person = validateRows("people", [{ row: 2, values: { firstName: "Mary   Jane", lastName: "van  der\tBerg" } }]);
    expect(person.valid[0]).toMatchObject({ firstName: "Mary Jane", lastName: "van der Berg" });
    const single = validateRows("people", [{ row: 2, values: { firstName: "Cher" } }]);
    expect(single.issues).toEqual([]);
  });
});

describe("too long values", () => {
  it("name the limit instead of calling the value invalid, on the spreadsheet row (F-16)", () => {
    const { issues } = validateRows("companies", [{ row: 7, values: { name: "x".repeat(201), city: "y".repeat(101) } }]);
    expect(issues).toEqual([
      { row: 7, field: "name", code: "tooLong", max: 200 },
      { row: 7, field: "city", code: "tooLong", max: 100 },
    ]);
  });
});


describe("cleaned values", () => {
  const country = (value: string) => toRawRows({ headers: ["Country"], rows: [[value]] }, ["country"])[0]?.values.country;

  it.each([
    ["India", "IN"], ["united states", "US"], ["USA", "US"], ["U.S.A.", "US"], ["The United States of America", "US"],
    ["UK", "GB"], ["United Kingdom", "GB"], ["UAE", "AE"], ["KSA", "SA"], ["Saudi Arabia", "SA"],
    ["Turkey", "TR"], ["Türkiye", "TR"], ["Cote d'Ivoire", "CI"], ["Trinidad and Tobago", "TT"], ["Saint Lucia", "LC"],
  ])("turns the country %s into %s", (value, code) => {
    expect(country(value)).toBe(code);
  });

  it.each(["gb", "Atlantis", "भारत", "N.A."])("leaves the country %s as it is", (value) => {
    expect(country(value)).toBe(value);
  });

  it("imports a row with a country name, with the code stored", () => {
    const { valid, issues, warnings } = validateRows("companies", toRawRows({ headers: [], rows: [["Acme", "India"]] }, ["name", "country"]));
    expect(valid).toEqual([{ row: 2, name: "Acme", address: { country: "IN" } }]);
    expect([...issues, ...warnings]).toEqual([]);
  });

  it("counts empty markers in optional fields as blank, but not in a required one", () => {
    const rows = ["N/A", "n/a", "-", "--", "null", "None", "'-"].map((v) => [v, v]);
    for (const { values } of toRawRows({ headers: [], rows }, ["industry", null])) expect(values).toEqual({});
    expect(toRawRows({ headers: [], rows: [["None"]] }, ["name"])[0]?.values).toEqual({ name: "None" });
  });

  it("takes mailto: off an email", () => {
    const { valid } = validateRows("people", toRawRows({ headers: [], rows: [["Ann", " MAILTO:Ann@X.com "]] }, ["firstName", "email"]));
    expect(valid[0]?.email).toBe("ann@x.com");
  });

  it("does not invent a domain from a website", () => {
    const { valid } = validateRows("companies", toRawRows({ headers: [], rows: [["Acme", "www.acme.com"]] }, ["name", "website"]));
    expect(valid).toEqual([{ row: 2, name: "Acme", website: "https://www.acme.com" }]);
  });
});

describe("full name column", () => {
  const person = (fullName: string) => validateRows("people", toRawRows({ headers: [], rows: [[fullName]] }, ["fullName"]));

  it.each([
    ["Ann Lee", "Ann", "Lee"],
    ["  Maria   del  Carmen ", "Maria", "del Carmen"],
    ["Lee, Ann Marie", "Ann Marie", "Lee"],
    ["Cher", "Cher", undefined],
    ["Lee,", "Lee", undefined],
    ["John Smith, Jr.", "John", "Smith, Jr."],
    ["Smith, John, Jr.", "John", "Smith, Jr."],
    ["Ann Lee, CPA", "Ann", "Lee, CPA"],
    ["Lee, Ann, M.D., Ph.D.", "Ann", "Lee, M.D., Ph.D."],
    ["Hossain, Md", "Md", "Hossain"],
    ["Mr. Ravi Kumar", "Mr. Ravi", "Kumar"],
    ["Dr Ann van Dyk", "Dr Ann", "van Dyk"],
    ["Prof. Lee", "Prof.", "Lee"],
    ["Jennifer Null", "Jennifer", "Null"],
  ])("splits %s", (fullName, firstName, lastName) => {
    const { valid, issues } = person(fullName);
    expect(issues).toEqual([]);
    expect(valid).toEqual([{ row: 2, firstName, ...(lastName && { lastName }) }]);
  });

  it("refuses a row without a name", () => {
    expect(person(" ").issues).toEqual([{ row: 2, field: "firstName", code: "required" }]);
  });
});

describe("a last name column", () => {
  const lastName = (value: string) => validateRows("people", toRawRows({ headers: [], rows: [["Ann", value]] }, ["firstName", "lastName"]));

  it.each(["Null", "None"])("keeps the surname %s", (value) => {
    expect(lastName(value)).toEqual({ valid: [{ row: 2, firstName: "Ann", lastName: value }], issues: [], warnings: [] });
  });

  it("leaves N/A out with a warning", () => {
    expect(lastName("N/A")).toEqual({
      valid: [{ row: 2, firstName: "Ann" }],
      issues: [],
      warnings: [{ row: 2, field: "lastName", code: "invalid", value: "N/A" }],
    });
  });
});

describe("export then import", () => {
  it("gives the same records again", () => {
    const company = { name: "=Evil", domain: "evil.example.com", website: "https://evil.example.com", phone: "+1 555 0100", industry: "Retail", address: { line1: "1 Road", line2: "Floor 2", city: "Pune", region: "MH", postalCode: "411001", country: "IN" } };
    const text = toCsv(COMPANY_EXPORT_HEADER_KEYS.map((k) => t(k)), [companyCsvRow({ ...company, ownerName: "Ann", createdAt: new Date() })]);
    const parsed = parseCsvText(text);
    if (!parsed.ok) throw new Error(parsed.code);
    const result = validateRows("companies", toRawRows(parsed.csv, suggestMapping("companies", parsed.csv.headers, parsed.csv.rows)));
    expect(result).toEqual({ valid: [{ row: 2, ...company }], issues: [], warnings: [] });
  });
});
