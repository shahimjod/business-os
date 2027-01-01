// packages/modules/directory/src/csv/contract.ts — shared by Lane B1 and Lane B2. Changes go through the orchestrator.
import { z } from "zod";
import { createCompanyInput, createPersonInput, domainSchema } from "../schemas";

export type ImportKind = "companies" | "people";

export const IMPORT_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024, // refused before reading
  maxRows: 10_000,               // data rows (header excluded); Q1 option A
  maxColumns: 50,
  chunkRows: 1_000,              // spec §9 "chunked (1k rows)"
  maxChunkBytes: 800_000,        // JSON bytes per server-action call (Next default body limit 1 MB)
  maxExportRows: 10_000,
  rowsPerHour: 50_000,           // imported rows per user, companies and people together
  exportsPerHour: 20,            // per user, companies and people together
} as const;

export const COMPANY_FIELDS = ["name", "domain", "website", "phone", "industry",
  "addressLine1", "addressLine2", "city", "region", "postalCode", "country"] as const;
export const PERSON_FIELDS = ["firstName", "lastName", "email", "phone", "jobTitle", "companyName", "companyDomain"] as const;
export type CompanyField = (typeof COMPANY_FIELDS)[number];
export type PersonField = (typeof PERSON_FIELDS)[number];
/** `fullName` only exists in a mapping: toRawRows splits it into first and last name. */
export type ImportField = CompanyField | PersonField | "fullName";
/** What a column can be mapped to. */
export const MAPPING_FIELDS: Record<ImportKind, readonly ImportField[]> = { companies: COMPANY_FIELDS, people: ["fullName", ...PERSON_FIELDS] };
export const REQUIRED_FIELDS: Record<ImportKind, readonly ImportField[]> = { companies: ["name"], people: ["firstName"] };

/** One entry per CSV column index; null = "Don't import". */
export type ColumnMapping = (ImportField | null)[];

/** Header row + data rows as raw strings (no typing, no trimming). */
export type ParsedCsv = {
  headers: string[];
  rows: string[][];
  /** The spreadsheet row of each entry in `rows`; absent when the file has no blank line before the last one. */
  rowNumbers?: number[];
  /** The file was not valid UTF-8 and was read as Windows-1252. */
  windows1252?: boolean;
};
export type ParseErrorCode = "empty" | "tooLarge" | "tooManyRows" | "tooManyColumns" | "malformed" | "damaged" | "unreadable";
export type ParseOutcome = { ok: true; csv: ParsedCsv } | { ok: false; code: ParseErrorCode; row?: number };

/** One mapped data row. `row` = its row in a spreadsheet: 1-based, blank lines counted. Blank cells omitted. */
export type RawImportRow = { row: number; values: Partial<Record<ImportField, string>> };

// Blank lines count, so a row number can pass maxRows; no file has more lines than bytes.
const rowNo = z.number().int().min(2).max(IMPORT_LIMITS.maxFileBytes + 1);
// Spreadsheet names often carry doubled spaces, which a search for the name then misses.
const spaced = <O>(schema: z.ZodType<O>) =>
  z.string().transform((s) => s.replace(/\s+/g, " ")).pipe(schema as z.ZodType<O, string>);

// Strict: untrusted server-action input must reject unknown keys (e.g. ownerId/tenantId/companyId) instead of stripping them.
export const importCompanyRow = z.strictObject({
  ...createCompanyInput.omit({ customFields: true }).shape,
  name: spaced(createCompanyInput.shape.name),
  row: rowNo,
});
export const importPersonRow = z.strictObject({
  ...createPersonInput.omit({ customFields: true, companyId: true }).shape,
  firstName: spaced(createPersonInput.shape.firstName),
  lastName: spaced(createPersonInput.shape.lastName).optional(),
  row: rowNo,
  companyDomain: domainSchema.optional(),
  companyName: spaced(createCompanyInput.shape.name).optional(),
});
export type ImportCompanyRow = z.output<typeof importCompanyRow>;
export type ImportPersonRow = z.output<typeof importPersonRow>;
export type ImportRow = ImportCompanyRow | ImportPersonRow;

export const importCompaniesInput = z.strictObject({ rows: z.array(importCompanyRow).min(1).max(IMPORT_LIMITS.chunkRows) });
export const importPeopleInput = z.strictObject({ rows: z.array(importPersonRow).min(1).max(IMPORT_LIMITS.chunkRows) });

export type RowIssue = { row: number; field: ImportField; code: "required" | "invalid" | "tooLong"; max?: number };
/** An optional value that is not imported although its row is. */
export type RowWarning = RowIssue & { value: string };

/** What the server returns per chunk. Row numbers refer to `row` of the sent rows. */
export type ImportChunkResult = { created: number; duplicateRows: number[]; unlinkedRows: number[] };

/**
 * What importing a chunk would do, without writing: rows skipped as existing, name matches (companies without a domain), people left unlinked.
 * `nameKeys`: the compared form of each such company name, to find one used twice anywhere in the file.
 */
export type ImportChunkPreview = { existingRows: number[]; nameExistsRows: number[]; unlinkedRows: number[]; nameKeys: { row: number; key: string }[] };

/** Export input shapes (B2 maps service rows to these; B1 formats them). */
export type ExportCompany = {
  name: string; domain: string | null; website: string | null; phone: string | null; industry: string | null;
  address: { line1?: string; line2?: string; city?: string; region?: string; postalCode?: string; country?: string } | null;
  ownerName: string | null; createdAt: Date;
};
export type ExportPerson = {
  firstName: string; lastName: string | null; email: string | null; phone: string | null; jobTitle: string | null;
  companyName: string | null; ownerName: string | null; createdAt: Date;
};
