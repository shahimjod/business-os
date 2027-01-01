import {
  COMPANY_FIELDS,
  IMPORT_LIMITS,
  PERSON_FIELDS,
  REQUIRED_FIELDS,
  importCompanyRow,
  importPersonRow,
  type ColumnMapping,
  type ImportCompanyRow,
  type ImportField,
  type ImportKind,
  type ImportPersonRow,
  type ImportRow,
  type ParsedCsv,
  type RawImportRow,
  type RowIssue,
  type RowWarning,
} from "./contract";
import { countryCode } from "./country";
import { FORMULA_START } from "./export-format";

const ADDRESS_FIELD_MAP: Record<string, ImportField> = {
  line1: "addressLine1",
  line2: "addressLine2",
  city: "city",
  region: "region",
  postalCode: "postalCode",
  country: "country",
};

const ADDRESS_FIELDS = new Set<ImportField>([
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "postalCode",
  "country",
]);

// Our export prefixes formula-like cells with an apostrophe; take it off so the file imports back.
export const unguard = (value: string): string =>
  value.startsWith("'") && FORMULA_START.test(value.slice(1)) ? value.slice(1) : value;

const isRequired = (field: ImportField): boolean =>
  field === "fullName" || Object.values(REQUIRED_FIELDS).some((fields) => fields.includes(field));

const EMPTY_MARKER = /^(n\/a|--?|null|none)$/i;
/** "Null" and "None" are real surnames; N/A is left out with a warning in validateOne. */
const EMPTY_LAST_NAME = /^--?$/;

/** What the schemas do not clean themselves (they normalize websites, domains and the case of emails). */
function cleanValue(field: ImportField, value: string): string {
  if (!isRequired(field) && (field === "lastName" ? EMPTY_LAST_NAME : EMPTY_MARKER).test(value)) return "";
  if (field === "email") return value.replace(/^mailto:/i, "");
  return field === "country" ? countryCode(value) : value;
}

const NAME_SUFFIX = /^(jr|sr|ii|iii|iv|phd|mba|esq|cpa|pharmd|dds|dvm|rn|pmp|cfa|jd)$/i;
// Capitals only: "Md" is also a short form of Mohammed.
const CAPITAL_SUFFIX = /^(MD|CA)$/;
const isSuffix = (part: string): boolean => {
  const letters = part.replace(/\./g, "");
  return NAME_SUFFIX.test(letters) || CAPITAL_SUFFIX.test(letters);
};
const NAME_TITLE = /^(mr|mrs|ms|miss|dr|prof|shri|smt)\.?$/i;

/** "Ann Lee" and "Lee, Ann"; a single word is a first name. Suffixes stay in the last name, a title stays before the first name. */
function splitName(fullName: string): { firstName?: string; lastName?: string } {
  const parts = fullName.split(",").map((p) => p.trim()).filter(Boolean);
  let end = parts.length;
  while (end > 1 && isSuffix(parts[end - 1]!)) end--;

  let first: string | undefined;
  let last: string | undefined;
  let extra: string[];
  if (end > 1) {
    [last, first, ...extra] = parts;
  } else {
    const words = (parts[0] ?? "").split(/\s+/).filter(Boolean);
    const size = words.length > 2 && NAME_TITLE.test(words[0]!) ? 2 : 1;
    first = words.slice(0, size).join(" ");
    last = words.slice(size).join(" ");
    extra = parts.slice(1);
  }
  const lastName = [last, ...extra].filter(Boolean).join(", ");
  return { ...(first && { firstName: first }), ...(lastName && { lastName }) };
}

/**
 * Applies the column mapping to parsed CSV rows.
 * Values are trimmed and cleaned, blank cells are omitted, and row numbers
 * start at 2 because row 1 contains the CSV headers.
 */
export function toRawRows(
  csv: ParsedCsv,
  mapping: ColumnMapping,
): RawImportRow[] {
  return csv.rows.map((cells, index) => {
    const values: Partial<Record<ImportField, string>> = {};

    mapping.forEach((field, columnIndex) => {
      if (field === null) {
        return;
      }

      const value = cleanValue(field, unguard((cells[columnIndex] ?? "").trim()).trim());

      if (field === "fullName") {
        Object.assign(values, splitName(value));
      } else if (value !== "") {
        values[field] = value;
      }
    });

    return {
      row: csv.rowNumbers?.[index] ?? index + 2,
      values,
    };
  });
}

/**
 * Builds the object expected by the import schemas.
 * Company address fields are converted into a nested address object.
 */
function buildInput(
  kind: ImportKind,
  rawRow: RawImportRow,
): Record<string, unknown> {
  const fields =
    kind === "companies" ? COMPANY_FIELDS : PERSON_FIELDS;

  const input: Record<string, unknown> = {
    row: rawRow.row,
  };

  for (const field of fields) {
    const value = rawRow.values[field];

    if (value === undefined || value.trim() === "") {
      continue;
    }

    if (kind === "companies" && ADDRESS_FIELDS.has(field)) {
      continue;
    }

    input[field] = value;
  }

  if (kind === "companies") {
    const address: Record<string, string> = {};

    for (const [addressKey, importField] of Object.entries(
      ADDRESS_FIELD_MAP,
    )) {
      const value = rawRow.values[importField];

      if (value !== undefined && value.trim() !== "") {
        address[addressKey] = value;
      }
    }

    if (Object.keys(address).length > 0) {
      input.address = address;
    }
  }

  return input;
}

/**
 * Converts a Zod issue path into the corresponding CSV import field.
 */
function getFieldFromIssuePath(
  path: PropertyKey[],
): ImportField | null {
  if (path.length === 0) {
    return null;
  }

  if (path[0] === "address" && typeof path[1] === "string") {
    return ADDRESS_FIELD_MAP[path[1]] ?? null;
  }

  const field = String(path[0]);

  if (
    COMPANY_FIELDS.includes(field as (typeof COMPANY_FIELDS)[number])
  ) {
    return field as ImportField;
  }

  if (
    PERSON_FIELDS.includes(field as (typeof PERSON_FIELDS)[number])
  ) {
    return field as ImportField;
  }

  return null;
}

/**
 * Validates one CSV row using the existing Directory import schema.
 * Invalid optional values are left out with a warning; only a required field refuses the row.
 */
function validateOne(
  kind: ImportKind,
  rawRow: RawImportRow,
): {
  value: ImportRow | null;
  issues: RowIssue[];
  warnings: RowWarning[];
} {
  const { lastName, ...others } = rawRow.values;
  if (lastName !== undefined && /^n\/a$/i.test(lastName)) {
    const rest = validateOne(kind, { row: rawRow.row, values: others });
    if (!rest.value) return rest;
    return { ...rest, warnings: [{ row: rawRow.row, field: "lastName", code: "invalid", value: lastName }, ...rest.warnings] };
  }

  const input = buildInput(kind, rawRow);

  const result =
    kind === "companies"
      ? importCompanyRow.safeParse(input)
      : importPersonRow.safeParse(input);

  if (result.success) {
    return {
      value: result.data,
      issues: [],
      warnings: [],
    };
  }

  const issues: RowIssue[] = [];
  const reportedFields = new Set<ImportField>();

  for (const issue of result.error.issues) {
    const field = getFieldFromIssuePath(issue.path);

    if (field === null || reportedFields.has(field)) {
      continue;
    }

    reportedFields.add(field);

    const rawValue = rawRow.values[field];
    const isMissing =
      rawValue === undefined || rawValue.trim() === "";

    issues.push(
      issue.code === "too_big" && issue.origin === "string"
        ? { row: rawRow.row, field, code: "tooLong", max: Number(issue.maximum) }
        : { row: rawRow.row, field, code: isRequired(field) && isMissing ? "required" : "invalid" },
    );
  }

  if (issues.length > 0 && !issues.some((issue) => isRequired(issue.field))) {
    const values = { ...rawRow.values };
    const warnings = issues.map((issue) => ({ ...issue, value: values[issue.field] ?? "" }));
    for (const { field } of issues) delete values[field];
    const rest = validateOne(kind, { row: rawRow.row, values });
    return { ...rest, warnings: [...warnings, ...rest.warnings] };
  }

  return {
    value: null,
    issues,
    warnings: [],
  };
}

/**
 * Validates company rows.
 */
export function validateRows(
  kind: "companies",
  raw: RawImportRow[],
): {
  valid: ImportCompanyRow[];
  issues: RowIssue[];
  warnings: RowWarning[];
};

/**
 * Validates people rows.
 */
export function validateRows(
  kind: "people",
  raw: RawImportRow[],
): {
  valid: ImportPersonRow[];
  issues: RowIssue[];
  warnings: RowWarning[];
};

/**
 * Validates all rows. `issues`: why rows are refused. `warnings`: values left out of rows in `valid`.
 */
export function validateRows(
  kind: ImportKind,
  raw: RawImportRow[],
):
  | {
      valid: ImportCompanyRow[];
      issues: RowIssue[];
      warnings: RowWarning[];
    }
  | {
      valid: ImportPersonRow[];
      issues: RowIssue[];
      warnings: RowWarning[];
    } {
  const valid: ImportRow[] = [];
  const issues: RowIssue[] = [];
  const warnings: RowWarning[] = [];

  for (const rawRow of raw) {
    const result = validateOne(kind, rawRow);

    if (result.value) {
      valid.push(result.value);
    }

    issues.push(...result.issues);
    warnings.push(...result.warnings);
  }

  if (kind === "companies") {
    return {
      valid: valid as ImportCompanyRow[],
      issues,
      warnings,
    };
  }

  return {
    valid: valid as ImportPersonRow[],
    issues,
    warnings,
  };
}

/**
 * Returns the deduplication key for a company or person.
 * Company rows use domain; people rows use email.
 */
export function dedupeKey(
  kind: ImportKind,
  row: ImportRow,
): string | null {
  if (kind === "companies") {
    return (row as ImportCompanyRow).domain || null;
  }

  return (row as ImportPersonRow).email || null;
}

/**
 * Removes duplicate records within the imported file.
 * The first occurrence is retained. Rows without a key are retained.
 */
// Same key rule as dropInFileDuplicates in ../service.ts; keep them in sync.
export function dropInFileDuplicates<T extends ImportRow>(
  kind: ImportKind,
  rows: T[],
): {
  unique: T[];
  duplicateRows: number[];
} {
  const seen = new Set<string>();
  const unique: T[] = [];
  const duplicateRows: number[] = [];

  for (const row of rows) {
    const key = dedupeKey(kind, row);

    if (key === null) {
      unique.push(row);
      continue;
    }

    if (seen.has(key)) {
      duplicateRows.push(row.row);
      continue;
    }

    seen.add(key);
    unique.push(row);
  }

  return {
    unique,
    duplicateRows,
  };
}

/**
 * Splits records into chunks while respecting both row-count and
 * UTF-8 JSON byte-size limits. An oversized individual row is kept
 * in its own chunk.
 */
export function chunkRows<T>(
  rows: T[],
  limits: {
    rows: number;
    bytes: number;
  } = {
    rows: IMPORT_LIMITS.chunkRows,
    bytes: IMPORT_LIMITS.maxChunkBytes,
  },
): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let currentBytes = 0;

  const encoder = new TextEncoder();

  for (const row of rows) {
    const rowBytes = encoder.encode(JSON.stringify(row)).length;
    // Chunk bytes = "[" and "]" + row bytes + one comma between rows.
    let nextBytes =
      current.length === 0 ? 2 + rowBytes : currentBytes + 1 + rowBytes;

    if (
      current.length > 0 &&
      (current.length >= limits.rows || nextBytes > limits.bytes)
    ) {
      chunks.push(current);
      current = [];
      nextBytes = 2 + rowBytes;
    }

    current.push(row);
    currentBytes = nextBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}
