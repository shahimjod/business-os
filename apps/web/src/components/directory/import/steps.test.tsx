import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MapStep } from "./map-step";
import { PreviewStep } from "./preview-step";
import { ImportProgress, ResultStep } from "./result-step";
import { parseCsvText, suggestMapping, toRawRows, validateRows } from "@orbit/module-directory/csv";
import { onlyLatest, sampleCsv, UploadStep } from "./upload-step";
import { doneTitle, ImportWizard } from "./import-wizard";

const totals = { created: 3, duplicates: 1, inFileDuplicates: 1, errorRows: [3], unlinked: 2 };
const noop = () => {};

const upload = renderToStaticMarkup(<UploadStep kind="people" error={{ code: "malformed" }} backHref="/directory/people" onParsed={noop} />);
const map = renderToStaticMarkup(
  <MapStep
    kind="people"
    csv={{ headers: ["Name", "Email"], rows: [["", "a@b.co"], ["Ann", ""]] }}
    mapping={[null, "email"]}
    onColumn={noop}
    onBack={noop}
    onNext={noop}
  />,
);
const preview = renderToStaticMarkup(
  <PreviewStep
    mapping={["name", "city", null]}
    valid={[{ row: 2, name: "Acme", address: { city: "Leeds" } }]}
    issues={[{ row: 3, field: "name", code: "required" }]}
    warnings={[]}
    inFileDuplicateRows={[4]}
    onBack={noop}
    onStart={noop}
  />,
);
const checked = renderToStaticMarkup(
  <PreviewStep
    mapping={["firstName", "companyName"]}
    valid={[{ row: 2, firstName: "A" }, { row: 3, firstName: "B" }, { row: 4, firstName: "C" }]}
    issues={[]}
    warnings={[]}
    inFileDuplicateRows={[]}
    check={{ existing: 1, nameExists: 2, linked: 1, unlinked: 1, repeatedNames: [] }}
    onBack={noop}
    onStart={noop}
  />,
);
const progress = renderToStaticMarkup(<ImportProgress done={1000} total={2500} />);
const failed = renderToStaticMarkup(<ResultStep totals={totals} failure="No permission" backHref="/directory/people" />);
const wizard = renderToStaticMarkup(
  <ImportWizard kind="companies" backHref="/directory/companies" importChunk={() => Promise.reject(new Error("unused"))} checkChunk={() => Promise.reject(new Error("unused"))} />,
);

describe("import steps", () => {
  it("map labels one Select per CSV column and blocks Next on problems", () => {
    expect(map).toContain('aria-label="Import Name as"');
    expect(map).toContain('aria-label="Import Email as"');
    expect(map).toContain("Choose a column for: First name");
    expect(map).toMatch(/<button[^>]*disabled=""[^>]*>Next/);
  });

  it("preview shows the figures, issues and sample values", () => {
    expect(preview).toContain("Ready to import");
    expect(preview).toMatch(/<caption[^>]*>Problems/);
    expect(preview).toContain("Leeds");
    expect(preview).toContain("Import 1 row");
    // A table that scrolls sideways must be reachable by keyboard.
    expect(preview).toMatch(/role="region" aria-label="First rows" tabindex="0"/);
  });

  it("map counts the columns and names those that are not imported, with an example", () => {
    const html = renderToStaticMarkup(
      <MapStep kind="people" csv={{ headers: ["Name", "Salary", "Notes"], rows: [["Ann", "", ""], ["Bob", "85000", ""]] }} mapping={["fullName", null, null]} onColumn={noop} onBack={noop} onNext={noop} />,
    );
    expect(html).toContain("1 mapped, 2 not mapped");
    expect(html).toContain("These columns will not be imported");
    expect(html).toMatch(/<li>Salary \(example: 85000\)<\/li><li>Notes \(no example in the first rows\)<\/li>/);
    const all = renderToStaticMarkup(
      <MapStep kind="people" csv={{ headers: ["Name"], rows: [["Ann"]] }} mapping={["fullName"]} onColumn={noop} onBack={noop} onNext={noop} />,
    );
    expect(all).not.toContain("These columns will not be imported");
  });

  it("map marks each column as mapped, skipped or in conflict", () => {
    const columns = (mapping: Parameters<typeof MapStep>[0]["mapping"]) => {
      const html = renderToStaticMarkup(
        <MapStep kind="people" csv={{ headers: ["A", "B", "C"], rows: [["1", "2", "3"]] }} mapping={mapping} onColumn={noop} onBack={noop} onNext={noop} />,
      );
      return { invalid: html.match(/aria-invalid="true"/g)?.length ?? 0, status: [...html.matchAll(/>(Mapped|Skipped|Conflict)</g)].map((m) => m[1]) };
    };
    expect(columns(["fullName", "email", null])).toEqual({ invalid: 0, status: ["Mapped", "Mapped", "Skipped"] });
    expect(columns(["firstName", "email", "email"])).toEqual({ invalid: 2, status: ["Mapped", "Conflict", "Conflict"] });
    expect(columns(["fullName", "lastName", "email"])).toEqual({ invalid: 2, status: ["Conflict", "Conflict", "Mapped"] });
  });

  it("the wizard shows its four steps and where the user is", () => {
    expect(wizard).toMatch(/<ol aria-label="Import steps"/);
    expect(wizard.match(/<li/g)).toHaveLength(4);
    expect(wizard).toMatch(/<li aria-current="step"[^>]*>.*?Upload a file/);
    expect(wizard.match(/aria-current/g)).toHaveLength(1);
  });

  it("upload offers a sample file that imports without changes", () => {
    expect(upload).toMatch(/<a[^>]*download="sample-people.csv"[^>]*>Download sample file/);
    for (const kind of ["companies", "people"] as const) {
      const parsed = parseCsvText(sampleCsv(kind));
      if (!parsed.ok) throw new Error(parsed.code);
      const mapping = suggestMapping(kind, parsed.csv.headers);
      expect(mapping).not.toContain(null);
      const raw = toRawRows(parsed.csv, mapping);
      const { valid, issues, warnings } = kind === "companies" ? validateRows(kind, raw) : validateRows(kind, raw);
      expect(valid).toHaveLength(2);
      expect([...issues, ...warnings]).toEqual([]);
    }
  });

  it("map offers a full name and blocks it next to a first name", () => {
    const html = renderToStaticMarkup(
      <MapStep kind="people" csv={{ headers: ["Name", "First"], rows: [] }} mapping={["fullName", "firstName"]} onColumn={noop} onBack={noop} onNext={noop} />,
    );
    expect(html).toContain("Use either Full name, or First name and Last name.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Next/);
  });

  it("preview shows a full name as first and last name", () => {
    const html = renderToStaticMarkup(
      <PreviewStep mapping={["fullName"]} valid={[{ row: 2, firstName: "Ann", lastName: "Lee" }]} issues={[]} warnings={[]} inFileDuplicateRows={[]} onBack={noop} onStart={noop} />,
    );
    expect(html).toMatch(/>First name<\/th><th[^>]*>Last name</);
    expect(html).toMatch(/>Ann<\/td><td[^>]*>Lee</);
  });

  it("preview counts rows with a value left out and lists row, field, value and problem", () => {
    const html = renderToStaticMarkup(
      <PreviewStep
        mapping={["name", "country"]}
        valid={[{ row: 2, name: "Acme" }]}
        issues={[]}
        warnings={Array.from({ length: 51 }, (_, i) => ({ row: i + 2, field: "country", code: "invalid", value: "Atlantis" }))}
        inFileDuplicateRows={[]}
        onBack={noop}
        onStart={noop}
      />,
    );
    expect(html).toMatch(/Rows with a value left out<\/dt><dd[^>]*>51</);
    expect(html).toMatch(/>2<\/td><td[^>]*>Country<\/td><td[^>]*>Atlantis<\/td><td[^>]*>Not valid \(left out\)</);
    expect(html).toContain("1 more not shown");
    expect(preview).not.toContain("Values left out");
  });

  it("preview says what exists and who will not be linked", () => {
    expect(checked).toContain("Already in Orbit (skipped)");
    expect(checked).toContain("Will be linked to a company");
    expect(checked).toContain("Not linked to a company");
    expect(checked).toContain("2 rows have the name of a company that already exists");
    expect(checked).toContain("Import 2 rows");
    // Until the check is back, the import does not start.
    expect(preview).toMatch(/<button[^>]*disabled=""[^>]*>Import 1 row/);
  });

  it("upload labels the file input and fills the error row", () => {
    expect(upload).toContain("CSV file");
    expect(upload).toContain("near row 1.");
    // Server HTML: a file picked before the scripts load would be ignored, so the input starts disabled.
    expect(upload).toMatch(/<input[^>]*type="file"[^>]*disabled=""/);
  });

  it("result with failure alerts and keeps the committed totals", () => {
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Some rows may already be saved. Upload the same file again and choose the same columns. Do this within one hour after you first started to import this file. Parts that were saved are then skipped. After one hour, check the list first.");
    expect(failed).toContain("No permission");
    expect(failed).toContain("3 records created");
  });

  it("a failed import is titled as stopped, not finished", () => {
    expect(doneTitle(undefined)).toBe("directory.import.done");
    expect(doneTitle("No permission")).toBe("directory.import.stopped");
  });

  it("map keeps table roles and shows a label when rows stack", () => {
    for (const role of ["table", "rowgroup", "row", "columnheader", "rowheader", "cell"]) expect(map).toContain(`role="${role}"`);
    expect(map).toMatch(/<span aria-hidden="true" class="[^"]*sm:hidden[^"]*">Import as<\/span>/);
  });

  it("progress is announced", () => {
    expect(progress).toContain('role="status"');
    expect(progress).toContain("Imported 1000 of 2500 rows");
  });

  it("wizard starts on upload with its step count", () => {
    expect(wizard).toContain("Import companies");
    expect(wizard).toContain("Step 1 of 4");
  });

  it("only the latest picked file reaches onParsed", async () => {
    const seen: string[] = [];
    const latest = { current: 0 };
    let finishA: (v: string) => void = () => {};
    const a = onlyLatest(latest, new Promise<string>((r) => (finishA = r)), (v) => seen.push(v));
    const b = onlyLatest(latest, Promise.resolve("B"), (v) => seen.push(v));
    finishA("A");
    await Promise.all([a, b]);
    expect(seen).toEqual(["B"]);
  });

  it("no step renders undefined", () => {
    for (const html of [upload, map, preview, progress, failed, wizard]) expect(html).not.toContain("undefined");
  });
});

describe("required custom fields", () => {
  it("are named before a file is chosen, and the file input stays disabled", () => {
    const html = renderToStaticMarkup(<UploadStep kind="people" backHref="/x" onParsed={noop} requiredFields={["Account code", "Region"]} />);
    expect(html).toContain("Account code, Region");
    expect(html).toMatch(/<input[^>]*type="file"[^>]*disabled=""/);
  });
});

describe("a file read as Windows-1252", () => {
  const render = (names: string[]) =>
    renderToStaticMarkup(
      <PreviewStep
        mapping={["name"]}
        valid={names.map((name, i) => ({ row: i + 2, name }))}
        issues={[]}
        warnings={[]}
        inFileDuplicateRows={[]}
        windows1252
        onBack={noop}
        onStart={noop}
      />,
    );
  const plain = Array.from({ length: 12 }, (_, i) => `Plain ${i}`);

  it("lists the rows with special characters first and says so", () => {
    const html = render([...plain, "Cr\u00e8me"]);
    expect(html).toContain("are listed first");
    expect(html.indexOf("Cr\u00e8me")).toBeGreaterThan(-1);
    expect(html.indexOf("Cr\u00e8me")).toBeLessThan(html.indexOf("Plain 0"));
  });

  it("has no note when no row has such characters", () => {
    expect(render(plain)).not.toContain("Windows-1252");
  });
});

describe("a blocked check", () => {
  it("does not say ready and does not start", () => {
    const html = renderToStaticMarkup(
      <PreviewStep mapping={["name"]} valid={[{ row: 2, name: "A" }]} issues={[]} warnings={[]} inFileDuplicateRows={[]} check={{ failure: "Fields", blocked: true }} onBack={noop} onStart={noop} />,
    );
    expect(html).toContain("Fields");
    expect(html).not.toContain("Could not compare");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Import 0 rows/);
  });
});

describe("a stopped import", () => {
  const render = (lastRow: number | null, lost?: boolean) =>
    renderToStaticMarkup(<ResultStep totals={totals} failure="Limit" lastRow={lastRow} lost={lost} backHref="/directory/people" />);

  it("names the rows that are done, so nobody imports them twice", () => {
    expect(render(1001)).toContain("Saved up to row 1001. Continue from row 1002");
    expect(render(1001)).toContain("keep the column names and the rows with errors");
    // Speaks about this try only: another import of the same file, stopped or still running, may have saved rows.
    expect(render(null)).toContain("This try saved no rows. Rows saved by any other import are still there.");
  });

  it("does not promise anything about the rows after a lost answer", () => {
    expect(render(1001, true)).toContain("Saved up to row 1001, except rows with errors.");
    expect(render(1001, true)).toContain("may be saved too. Upload the same file again and choose the same columns. Do this within one hour after you first started to import this file. Parts that were saved are then skipped. After one hour, check the list first.");
    expect(render(null, true)).toContain("Some rows may already be saved.");
  });
});

describe("a damaged file", () => {
  it("gets no hint about a missing quote", () => {
    const html = renderToStaticMarkup(<UploadStep kind="people" error={{ code: "damaged" }} backHref="/x" onParsed={noop} />);
    expect(html).toContain("The file is damaged and could not be read.");
    expect(html).not.toContain("quote");
  });
});

describe("rows with errors on the result screen", () => {
  const render = (errorRows: number[]) =>
    renderToStaticMarkup(<ResultStep totals={{ ...totals, errorRows }} backHref="/directory/people" />);

  it("are named by their row in the file", () => {
    expect(render([3])).toContain("Row number in your file: 3<");
    expect(render([3, 5, 9])).toContain("Row numbers in your file: 3, 5, 9<");
    expect(render([])).not.toContain("in your file");
  });

  it("says how many more there are when the list is long", () => {
    const rows = Array.from({ length: 57 }, (_, i) => i + 2);
    expect(render(rows)).toContain(`${rows.slice(0, 20).join(", ")} and 37 more<`);
  });
});

describe("a name used twice in the file", () => {
  const render = (repeatedNames: number[]) =>
    renderToStaticMarkup(
      <PreviewStep
        mapping={["name"]}
        valid={[{ row: 2, name: "Acme" }, { row: 3, name: "Acme" }]}
        issues={[]}
        warnings={[]}
        inFileDuplicateRows={[]}
        check={{ existing: 0, nameExists: 0, linked: 0, unlinked: 0, repeatedNames }}
        onBack={noop}
        onStart={noop}
      />,
    );

  it("is a warning with the row numbers, and the import still starts", () => {
    expect(render([2, 3])).toContain("2 rows in this file have no domain and share a name with another row. Each is imported as its own company. Row numbers in your file: 2, 3<");
    expect(render([2, 3])).not.toMatch(/<button[^>]*disabled=""[^>]*>Import 2 rows/);
    expect(render([])).not.toContain("share a name");
  });
});

describe("error rows of a stopped import", () => {
  const errorRows = Array.from({ length: 30 }, (_, i) => i + 2);
  const render = (lastRow: number | null, lost?: boolean) =>
    renderToStaticMarkup(
      <ResultStep totals={{ ...totals, errorRows }} failure="Limit" lastRow={lastRow} lost={lost} backHref="/directory/people" />,
    );

  it("are all named when the text says which rows to delete and which to keep", () => {
    expect(render(1001)).toContain(`${errorRows.join(", ")}<`);
    expect(render(1001, true)).toContain(`${errorRows.join(", ")}<`);
  });

  it("are shortened when no row was saved", () => {
    expect(render(null)).toContain("and 10 more<");
  });
});
