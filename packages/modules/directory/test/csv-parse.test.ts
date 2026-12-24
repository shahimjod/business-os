
import { describe, expect, it } from "vitest";
import { parseCsvFile, parseCsvText } from "../src/csv/parse";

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
      csv: { headers: ["Name"], rows: [["A"]] },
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
    const file = { size: 1, text: () => Promise.reject(new Error("NotReadableError")) } as unknown as Blob;
    expect(await parseCsvFile(file)).toEqual({ ok: false, code: "unreadable" });
  });
});
