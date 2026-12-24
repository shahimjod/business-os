
import Papa from "papaparse";
import { IMPORT_LIMITS, type ParseOutcome } from "./contract";

export function parseCsvText(text: string): ParseOutcome {
  const cleanText = text.replace(/^\uFEFF/, "");

  const result = Papa.parse<string[]>(cleanText, {
    header: false,
    skipEmptyLines: "greedy",
    preview: IMPORT_LIMITS.maxRows + 2,
  });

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

  const records = result.data;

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

  return {
    ok: true,
    csv: {
      headers: normalizedHeaders,
      rows: normalizedRows,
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
