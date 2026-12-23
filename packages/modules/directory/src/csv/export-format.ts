
import Papa from "papaparse";
import type { MessageKey } from "@orbit/core/i18n";
import type { ExportCompany, ExportPerson } from "./contract";

/**
 * Protects CSV exports against spreadsheet formula injection.
 * No end anchor: the first character must be checked even when
 * the cell contains multiline content.
 */
export const FORMULA_START: RegExp = /^[=+\-@\t\r]/;

/**
 * Serializes rows as RFC 4180 CSV.
 * PapaParse handles quoting, escaped quotes and line endings.
 * Null and undefined cells are exported as empty strings.
 */
export function toCsv(
  headers: string[],
  rows: (string | null | undefined)[][],
): string {
  return Papa.unparse(
    {
      fields: headers,
      data: rows,
    },
    {
      escapeFormulae: FORMULA_START,
      newline: "\r\n",
    },
  );
}

export const COMPANY_EXPORT_HEADER_KEYS: readonly MessageKey[] = [
  "directory.field.name",
  "directory.field.domain",
  "directory.field.website",
  "directory.field.phone",
  "directory.field.industry",
  "directory.field.addressLine1",
  "directory.field.addressLine2",
  "directory.field.city",
  "directory.field.region",
  "directory.field.postalCode",
  "directory.field.country",
  "directory.field.owner",
  "directory.field.created",
];

export const PERSON_EXPORT_HEADER_KEYS: readonly MessageKey[] = [
  "directory.field.firstName",
  "directory.field.lastName",
  "directory.field.email",
  "directory.field.phone",
  "directory.field.jobTitle",
  "directory.field.company",
  "directory.field.owner",
  "directory.field.created",
];

export function companyCsvRow(c: ExportCompany): (string | null)[] {
  return [
    c.name,
    c.domain,
    c.website,
    c.phone,
    c.industry,
    c.address?.line1 ?? null,
    c.address?.line2 ?? null,
    c.address?.city ?? null,
    c.address?.region ?? null,
    c.address?.postalCode ?? null,
    c.address?.country ?? null,
    c.ownerName,
    c.createdAt.toISOString().slice(0, 10),
  ];
}

export function personCsvRow(p: ExportPerson): (string | null)[] {
  return [
    p.firstName,
    p.lastName,
    p.email,
    p.phone,
    p.jobTitle,
    p.companyName,
    p.ownerName,
    p.createdAt.toISOString().slice(0, 10),
  ];
}
