
import {
  COMPANY_FIELDS,
  PERSON_FIELDS,
  REQUIRED_FIELDS,
  type ColumnMapping,
  type ImportField,
  type ImportKind,
} from "./contract";

export function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export const SYNONYMS: Record<
  ImportKind,
  Partial<Record<ImportField, readonly string[]>>
> = {
  companies: {
    name: ["name", "company", "companyname", "account", "accountname", "organization", "organisation"],
    domain: ["domain", "companydomain", "emaildomain"],
    website: ["website", "url", "web", "site", "homepage"],
    phone: ["phone", "phonenumber", "telephone", "tel"],
    industry: ["industry", "sector"],
    addressLine1: ["addressline1", "address", "address1", "street", "street1"],
    addressLine2: ["addressline2", "address2", "street2"],
    city: ["city", "town"],
    region: ["region", "stateregion", "state", "province", "county"],
    postalCode: ["postalcode", "postcode", "zip", "zipcode"],
    country: ["country", "countrycode"],
  },
  people: {
    firstName: ["firstname", "first", "givenname", "forename"],
    lastName: ["lastname", "last", "surname", "familyname"],
    email: ["email", "emailaddress", "mail", "workemail"],
    phone: ["phone", "phonenumber", "mobile", "telephone", "tel"],
    jobTitle: ["jobtitle", "title", "position", "role"],
    companyName: ["company", "companyname", "account", "accountname", "organization", "organisation"],
    companyDomain: ["companydomain", "domain", "companywebsite", "website"],
  },
};

export function suggestMapping(
  kind: ImportKind,
  headers: string[],
): ColumnMapping {
  const fields: readonly ImportField[] =
    kind === "companies" ? COMPANY_FIELDS : PERSON_FIELDS;

  const usedFields = new Set<ImportField>();

  return headers.map((header) => {
    const normalized = normalizeHeader(header);

    const match = fields.find((field) => {
      const synonyms = SYNONYMS[kind][field];
      return synonyms?.includes(normalized) && !usedFields.has(field);
    });

    if (!match) {
      return null;
    }

    usedFields.add(match);
    return match;
  });
}

export function mappingProblems(
  kind: ImportKind,
  mapping: ColumnMapping,
): { missing: ImportField[]; duplicated: ImportField[] } {
  const mappedFields = mapping.filter(
    (field): field is ImportField => field !== null,
  );

  const missing = REQUIRED_FIELDS[kind].filter(
    (field) => !mappedFields.includes(field),
  );

  const counts = new Map<ImportField, number>();

  for (const field of mappedFields) {
    counts.set(field, (counts.get(field) ?? 0) + 1);
  }

  const duplicated = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([field]) => field);

  return { missing, duplicated };
}
