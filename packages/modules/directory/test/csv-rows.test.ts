
import { describe, expect, it } from "vitest";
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

  it("reports an invalid email on the email field", () => {
    const result = validateRows("people", [
      { row: 2, values: { firstName: "Ann", email: "nope" } },
    ]);

    expect(result.valid).toEqual([]);
    expect(result.issues).toEqual([
      { row: 2, field: "email", code: "invalid" },
    ]);
  });

  it("maps nested address issues back to the import field", () => {
    const result = validateRows("companies", [
      {
        row: 2,
        values: { name: "Acme", country: "Germany" },
      },
    ]);

    expect(result.valid).toEqual([]);
    expect(result.issues).toEqual([
      { row: 2, field: "country", code: "invalid" },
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
