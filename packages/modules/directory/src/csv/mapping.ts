
import {
  MAPPING_FIELDS,
  REQUIRED_FIELDS,
  type ColumnMapping,
  type ImportField,
  type ImportKind,
} from "./contract";
import { unguard } from "./rows";

export function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Normalized headers per field, the best one first: "Job Title" wins over Outlook's "Title" (Mr, Mrs). */
export const SYNONYMS: Record<
  ImportKind,
  Partial<Record<ImportField, readonly string[]>>
> = {
  companies: {
    name: ["companyname", "accountname", "organizationname", "organisationname", "company", "name", "account", "organization", "organisation", "businessname", "customername", "clientname"],
    domain: ["domain", "companydomain", "companydomainname", "domainname", "emaildomain"],
    website: ["website", "websiteurl", "companywebsite", "webpage", "website1value", "url", "web", "site", "homepage"],
    phone: ["phone", "phonenumber", "companyphone", "businessphone", "workphone", "officephone", "contactnumber", "telephone", "tel", "phone1", "phone1value", "mobile", "mobilenumber", "mobilephone"],
    industry: ["industry", "sector", "industrytype"],
    addressLine1: ["addressline1", "address", "address1", "street", "street1", "streetaddress", "billingstreet", "billingaddress", "mailingstreet", "businessstreet", "address1street"],
    addressLine2: ["addressline2", "address2", "street2", "streetaddress2", "billingstreet2", "businessstreet2"],
    city: ["city", "town", "billingcity", "mailingcity", "businesscity", "address1city"],
    region: ["region", "stateregion", "state", "stateprovince", "province", "county", "billingstate", "mailingstate", "businessstate", "address1region"],
    postalCode: ["postalcode", "postcode", "zip", "zipcode", "pincode", "pin", "billingcode", "billingpostalcode", "billingzip", "billingzippostalcode", "mailingzip", "mailingpostalcode", "businesspostalcode", "address1postalcode"],
    country: ["country", "countrycode", "countryregion", "billingcountry", "mailingcountry", "businesscountryregion", "address1country"],
  },
  people: {
    fullName: ["fullname", "contactname", "employeename", "customername", "personname", "name"],
    firstName: ["firstname", "first", "givenname", "forename"],
    lastName: ["lastname", "last", "surname", "familyname"],
    email: ["email", "emailaddress", "workemail", "businessemail", "emailid", "primaryemail", "email1", "email1value", "mail"],
    phone: ["phone", "phonenumber", "mobile", "mobilenumber", "mobilephone", "contactnumber", "businessphone", "workphone", "telephone", "tel", "cell", "cellphone", "phone1", "phone1value"],
    jobTitle: ["jobtitle", "designation", "organizationtitle", "organization1title", "position", "title", "role"],
    companyName: ["companyname", "accountname", "organizationname", "organisationname", "organization1name", "company", "account", "organization", "organisation", "associatedcompany", "primaryassociatedcompany", "employer"],
    companyDomain: ["companydomain", "domain", "companywebsite", "website"],
  },
};

const digits = (v: string) => v.replace(/\D/g, "").length;

/** Values that cannot be mistaken for an id, a date or an amount. */
const VALUE_TESTS: Partial<Record<ImportField, (value: string) => boolean>> = {
  email: (v) => /^(mailto:)?[^\s@]+@[^\s@]+\.[^\s@.]+$/i.test(v),
  website: (v) => /^(https?:\/\/|www\.)\S+$/i.test(v),
  phone: (v) => /^\+?\(?\d[\d\s().-]*$/.test(v) && digits(v) >= 8 && digits(v) <= 15 && (/^[+(]/.test(v) || /^\d{3}[-. ]\d{3}[-. ]\d{4}$/.test(v)),
};

/** Columns about somebody or something other than the record. */
const OTHER_SUBJECT = /owner|manager|supervisor|reportsto|reportingto|assistant|emergency|nextofkin|guardian|parent|spouse|referr|fax|createdby|linkedin|facebook|twitter|instagram|youtube|logo|image|photo/;

const SAMPLE = 50;
const MATCH_SHARE = 0.8;

function fieldFromValues(rows: string[][], column: number, free: ImportField[]): ImportField | null {
  const values: string[] = [];
  for (const row of rows) {
    const value = unguard((row[column] ?? "").trim()).trim();
    if (value !== "") values.push(value);
    if (values.length === SAMPLE) break;
  }
  if (values.length === 0) return null;
  return free.find((field) => {
    const test = VALUE_TESTS[field];
    return test && values.filter(test).length >= values.length * MATCH_SHARE;
  }) ?? null;
}

/** Maps by header first, then unknown headers by their values (email, website and phone only). */
export function suggestMapping(
  kind: ImportKind,
  headers: string[],
  rows: string[][] = [],
): ColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ColumnMapping = headers.map(() => null);

  for (const field of MAPPING_FIELDS[kind]) {
    const match = SYNONYMS[kind][field]?.find((synonym) => normalized.includes(synonym));
    if (match) mapping[normalized.indexOf(match)] = field;
  }

  if (mapping.includes("firstName") || mapping.includes("lastName")) {
    const fullName = mapping.indexOf("fullName");
    if (fullName >= 0) mapping[fullName] = null;
  }

  const known = new Set(Object.values(SYNONYMS[kind]).flat());
  normalized.forEach((header, column) => {
    if (mapping[column] !== null || known.has(header) || OTHER_SUBJECT.test(header)) return;
    mapping[column] = fieldFromValues(rows, column, MAPPING_FIELDS[kind].filter((f) => !mapping.includes(f)));
  });

  return mapping;
}

const PERSON_FIELDS = ["firstName", "lastName", "email", "jobTitle"] as const;

/** The other kind of import when the headers belong to it: a file of companies opened under People, or the reverse. */
export function betterKind(kind: ImportKind, headers: string[]): ImportKind | null {
  const mapped = (k: ImportKind) => suggestMapping(k, headers).filter((f) => f !== null);
  const aboutPeople = PERSON_FIELDS.filter((f) => mapped("people").includes(f)).length;
  if (kind === "companies") return aboutPeople >= 2 ? "people" : null;
  const companies = mapped("companies");
  // A list of contacts can have a name, a phone and a whole address; a domain or an industry belongs to a company.
  const aboutCompanies = companies.includes("domain") || companies.includes("industry");
  return aboutPeople === 0 && aboutCompanies && companies.length >= mapped("people").length + 2 ? "companies" : null;
}

export function mappingProblems(
  kind: ImportKind,
  mapping: ColumnMapping,
): {
  missing: ImportField[];
  duplicated: ImportField[];
  /** A full name column next to a first or last name column. */
  nameConflict: boolean;
} {
  const mappedFields = mapping.filter(
    (field): field is ImportField => field !== null,
  );

  const missing = REQUIRED_FIELDS[kind].filter(
    (field) => !mappedFields.includes(field) && !(field === "firstName" && mappedFields.includes("fullName")),
  );

  const counts = new Map<ImportField, number>();

  for (const field of mappedFields) {
    counts.set(field, (counts.get(field) ?? 0) + 1);
  }

  const duplicated = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([field]) => field);

  const nameConflict =
    mappedFields.includes("fullName") && (mappedFields.includes("firstName") || mappedFields.includes("lastName"));

  return { missing, duplicated, nameConflict };
}
