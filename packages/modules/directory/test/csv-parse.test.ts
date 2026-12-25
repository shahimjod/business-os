
import { describe, expect, it } from "vitest";
import { parseCsvFile, parseCsvText } from "../src/csv/parse";
import { importCompaniesInput } from "../src/csv/contract";
import { toRawRows } from "../src/csv/rows";

describe("parseCsvText", () => {
  it("parses quoted commas, doubled quotes and embedded newlines", () => {
    const result = parseCsvText('Name,Note\r\n"Acme, Ltd","say ""hi""\nthere"\r\n');
    expect(result).toEqual({
      ok: true,
      csv: {
        headers: ["Name", "Note"],
        rows: [["Acme, Ltd", 'say "hi"\nthere']],
      },
    });
  });

  it("strips a leading BOM", () => {
    expect(parseCsvText("\uFEFFName\nA")).toEqual({
      ok: true,
      csv: { headers: ["Name"], rows: [["A"]] },
    });
  });

  it("detects semicolon delimiters", () => {
    expect(parseCsvText("Name;Domain\nA;a.com")).toEqual({
      ok: true,
      csv: { headers: ["Name", "Domain"], rows: [["A", "a.com"]] },
    });
  });

  it("skips blank lines", () => {
    expect(parseCsvText("Name\n\n  \nA\n")).toEqual({
      ok: true,
      csv: { headers: ["Name"], rows: [["A"]], rowNumbers: [4] },
    });
  });

  it("returns empty for empty, blank and header-only input", () => {
    expect(parseCsvText("")).toEqual({ ok: false, code: "empty" });
    expect(parseCsvText("\n\n")).toEqual({ ok: false, code: "empty" });
    expect(parseCsvText("Name\n")).toEqual({ ok: false, code: "empty" });
  });

  it("rejects more than 10,000 data rows but accepts exactly 10,000", () => {
    const accepted = `Name\n${Array.from({ length: 10_000 }, (_, i) => `A${i}`).join("\n")}`;
    const rejected = `Name\n${Array.from({ length: 10_001 }, (_, i) => `A${i}`).join("\n")}`;

    expect(parseCsvText(accepted).ok).toBe(true);
    expect(parseCsvText(rejected)).toEqual({ ok: false, code: "tooManyRows" });
  });

  it("rejects more than 50 columns", () => {
    const headers = Array.from({ length: 51 }, (_, i) => `Column${i}`).join(",");
    expect(parseCsvText(`${headers}\n${headers}`)).toEqual({
      ok: false,
      code: "tooManyColumns",
    });
  });

  it("reports malformed quoted input with a 1-based row number", () => {
    expect(parseCsvText('Name\n"unterminated')).toEqual({
      ok: false,
      code: "malformed",
      row: 2,
    });
  });

  it("pads short rows and cuts long rows to the header length", () => {
    expect(parseCsvText("A,B\n1\n1,2,3")).toEqual({
      ok: true,
      csv: { headers: ["A", "B"], rows: [["1", ""], ["1", "2"]] },
    });
  });

  it("replaces blank headers with Column N", () => {
    expect(parseCsvText("Name,,City\nA,B,C")).toEqual({
      ok: true,
      csv: { headers: ["Name", "Column 2", "City"], rows: [["A", "B", "C"]] },
    });
  });

  it("keeps __proto__ as a plain header string", () => {
    const result = parseCsvText("__proto__,Name\npolluted,A");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.csv.headers[0]).toBe("__proto__");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("rejects files larger than 5 MB before reading", async () => {
    const file = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]);
    expect(await parseCsvFile(file)).toEqual({ ok: false, code: "tooLarge" });
  });
});

describe("unreadable file", () => {
  it("is not reported as malformed CSV", async () => {
    const file = { size: 1, arrayBuffer: () => Promise.reject(new Error("NotReadableError")) } as unknown as Blob;
    expect(await parseCsvFile(file)).toEqual({ ok: false, code: "unreadable" });
  });
});

describe("row numbers with blank lines", () => {
  it("counts every line of the file, as a spreadsheet does", () => {
    const parsed = parseCsvText("\nName;Note\n\nA;\"two\nlines\"\n;\nB;x\n");
    if (!parsed.ok) throw new Error(parsed.code);
    expect(parsed.csv.rows).toEqual([["A", "two\nlines"], ["B", "x"]]);
    expect(toRawRows(parsed.csv, ["name", null]).map((r) => r.row)).toEqual([4, 6]);
  });

  it("keeps every data row when blank lines push the file past the row limit", () => {
    const parsed = parseCsvText(`Name\n${"\n".repeat(20)}${Array.from({ length: 10_000 }, (_, i) => `A${i}`).join("\n")}`);
    if (!parsed.ok) throw new Error(parsed.code);
    expect(parsed.csv.rows).toHaveLength(10_000);
    const last = toRawRows(parsed.csv, ["name"]).at(-1)!;
    expect(last.row).toBe(10_021);
    expect(importCompaniesInput.safeParse({ rows: [{ name: "A", row: last.row }] }).success).toBe(true);
  });

  it("names the line of a broken quote after blank lines", () => {
    expect(parseCsvText('Name\n\n\n"unterminated')).toEqual({ ok: false, code: "malformed", row: 4 });
  });
});

describe("file encoding", () => {
  const file = (bytes: number[] | Uint8Array) => new Blob([new Uint8Array(bytes)]);
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

  it("reads a file that is not UTF-8 as Windows-1252 and says so (F-4)", async () => {
    // "Cr\u00e8me \u20ac \u2019" as Excel writes it.
    const parsed = await parseCsvFile(file([...ascii("Name\nCr"), 0xe8, ...ascii("me "), 0x80, 0x20, 0x92, 0x0a]));
    expect(parsed).toEqual({ ok: true, csv: { headers: ["Name"], rows: [["Cr\u00e8me \u20ac \u2019"]], windows1252: true } });
  });

  it("reads UTF-8, with or without a byte order mark, as before", async () => {
    for (const text of ["Name\nCr\u00e8me \u0645\n", "\uFEFFName\nCr\u00e8me \u0645\n"]) {
      expect(await parseCsvFile(file(new TextEncoder().encode(text)))).toEqual({
        ok: true,
        csv: { headers: ["Name"], rows: [["Cr\u00e8me \u0645"]] },
      });
    }
  });
});

describe("UTF-16 file", () => {
  it("is decoded by its byte order mark, in either byte order", async () => {
    const text = "Name\tCity\r\nCr\u00e8me\tLeeds\r\n";
    for (const bigEndian of [false, true]) {
      const bytes = new Uint8Array(2 + text.length * 2);
      const view = new DataView(bytes.buffer);
      view.setUint16(0, 0xfeff, !bigEndian);
      [...text].forEach((c, i) => view.setUint16(2 + i * 2, c.charCodeAt(0), !bigEndian));
      expect(await parseCsvFile(new Blob([bytes]))).toEqual({ ok: true, csv: { headers: ["Name", "City"], rows: [["Cr\u00e8me", "Leeds"]] } });
    }
  });
});

describe("damaged UTF-16 file", () => {
  it("is reported as malformed instead of being read with replacement characters", async () => {
    // "Name\nA" followed by a lone high surrogate, or cut in the middle of a character.
    for (const bytes of [
      [0xff, 0xfe, 0x4e, 0, 0x0a, 0, 0x00, 0xd8, 0x41, 0],
      [0xfe, 0xff, 0, 0x4e, 0, 0x0a, 0xd8, 0x00, 0, 0x41],
      [0xff, 0xfe, 0x4e, 0, 0x0a, 0, 0x41],
      [0xfe, 0xff, 0, 0x4e, 0, 0x0a, 0],
    ]) {
      expect(await parseCsvFile(new Blob([new Uint8Array(bytes)]))).toEqual({ ok: false, code: "malformed" });
    }
  });
});
