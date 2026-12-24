
import Papa from "papaparse";
import { IMPORT_LIMITS, type ParseOutcome } from "./contract";

export function parseCsvText(text: string): ParseOutcome {
  const cleanText = text.replace(/^\uFEFF/, "");

  // Blank lines stay in the result so that each record keeps its spreadsheet row. They must not take part in
  // guessing the delimiter, so that is guessed first.
  const { delimiter } = Papa.parse(cleanText, { skipEmptyLines: "greedy", preview: 10 }).meta;
  const result = Papa.parse<string[]>(cleanText, { header: false, delimiter });

  const quoteError = result.errors.find((error) => error.type === "Quotes");

 if (quoteError) {
  return {
    ok: false,
    code: "malformed",
    ...(quoteError.row !== undefined
      ? { row: quoteError.row + 1 }
      : {}),
  };
}

  const rowNumbers: number[] = [];
  const records = result.data.filter((record, index) => {
    const filled = record.some((cell) => cell.trim() !== "");
    if (filled) rowNumbers.push(index + 1);
    return filled;
  });

  if (records.length === 0) {
    return { ok: false, code: "empty" };
  }

  const headers = records[0];

  if (!headers || headers.length === 0) {
    return { ok: false, code: "empty" };
  }

  if (headers.length > IMPORT_LIMITS.maxColumns) {
    return { ok: false, code: "tooManyColumns" };
  }

  const dataRows = records.slice(1);

  if (dataRows.length === 0) {
    return { ok: false, code: "empty" };
  }

  if (dataRows.length > IMPORT_LIMITS.maxRows) {
    return { ok: false, code: "tooManyRows" };
  }

  const normalizedHeaders = headers.map((header, index) => {
    return header.trim() === "" ? `Column ${index + 1}` : header;
  });

  const normalizedRows = dataRows.map((row) =>
    Array.from(
      { length: normalizedHeaders.length },
      (_, index) => row[index] ?? "",
    ),
  );

  const dataRowNumbers = rowNumbers.slice(1);
  const shifted = dataRowNumbers.some((row, index) => row !== index + 2);

  return {
    ok: true,
    csv: {
      headers: normalizedHeaders,
      rows: normalizedRows,
      ...(shifted && { rowNumbers: dataRowNumbers }),
    },
  };
}

export async function parseCsvFile(file: Blob): Promise<ParseOutcome> {
  if (file.size > IMPORT_LIMITS.maxFileBytes) {
    return { ok: false, code: "tooLarge" };
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    // Moved, deleted or locked since it was picked: nothing is known about its content.
    return { ok: false, code: "unreadable" };
  }
  return parseCsvText(text);
}
