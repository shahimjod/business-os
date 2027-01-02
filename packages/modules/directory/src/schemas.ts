import { idInput, noNul, opt } from "@orbit/core/contact";
import { z } from "zod";
import { companyViewQuery, personViewQuery } from "./view-schema";

// TODO(#25): use @orbit/core contact helpers (email/domain/phone normalizers) once they land.

const name = z.string().trim().min(1).max(200).refine(noNul);
const text = (max: number) => z.string().trim().max(max).refine(noNul);

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** "https://www.Acme.com/about?x" -> "acme.com". */
export const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  // Before the transform: the input is untrusted and reaches it before any permission check.
  .max(2048)
  .transform((s) => s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/[/?#].*$/s, "").replace(/:\d+$/, "").replace(/^www\./, ""))
  .pipe(z.string().regex(/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/, "invalid domain"));

/** Free mail, and hosts where many companies have a page: their domain says nothing about the company. */
const SHARED_HOSTS = [
  "gmail.com", "googlemail.com", "msn.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com",
  "mail.com", "zohomail.com", "ymail.com", "rediffmail.com", "qq.com", "163.com",
  "facebook.com", "fb.com", "instagram.com", "linkedin.com", "twitter.com", "x.com", "youtube.com", "tiktok.com", "linktr.ee", "carrd.co",
  "goo.gl", "g.page", "business.site", "bit.ly", "wa.me", "whatsapp.com", "t.me", "indiamart.com", "justdial.com", "tradeindia.com", "exportersindia.com", "etsy.com",
  "github.com", "github.io", "gitlab.io", "wordpress.com", "blogspot.com", "wixsite.com", "weebly.com", "squarespace.com", "webflow.io", "myshopify.com",
  "godaddysites.com", "netlify.app", "vercel.app", "pages.dev", "web.app", "firebaseapp.com", "herokuapp.com", "azurewebsites.net", "amazonaws.com",
  "cloudfront.net", "notion.site", "medium.com", "tumblr.com",
];

/** The same under every country ending: outlook.in, google.co.in, yandex.com.tr. Not live.acme.com. */
const SHARED_IN_ALL_COUNTRIES = /(^|\.)(yahoo|hotmail|outlook|live|google|amazon|zoho|yandex|gmx)\.((com?)\.)?[a-z]{2,3}$/;

/** The domain a website address stands for; undefined for a shared host, an IP address or anything unreadable. */
export function domainFromWebsite(website: string | null | undefined): string | undefined {
  const domain = domainSchema.safeParse(website && URL.canParse(website) ? new URL(website).hostname : "").data;
  if (!domain || /\.\d+$/.test(domain) || SHARED_IN_ALL_COUNTRIES.test(domain)) return undefined;
  return SHARED_HOSTS.some((h) => domain === h || domain.endsWith(`.${h}`)) ? undefined : domain;
}

export const countrySchema = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "ISO 3166-1 alpha-2 country code");

const addressSchema = z.object({
  line1: text(200).optional(),
  line2: text(200).optional(),
  city: text(100).optional(),
  region: text(100).optional(),
  postalCode: text(20).optional(),
  country: countrySchema.optional(),
});

// Size cap only; values are validated against the tenant's field definitions in the service (resolveCustomFields).
export const CUSTOM_FIELDS_MAX = 16_384;
/** null for values JSON cannot encode (bigint, cycles): those fail validation instead of throwing. */
export const jsonLength = (v: unknown): number | null => {
  try {
    return JSON.stringify(v).length;
  } catch {
    return null;
  }
};
export const customFields = z
  .record(z.string(), z.unknown())
  .refine((v) => (jsonLength(v) ?? Infinity) <= CUSTOM_FIELDS_MAX, `custom fields must be at most ${CUSTOM_FIELDS_MAX} characters of JSON`);

// "example.com" means https://example.com. A value with its own scheme (javascript: and so on) is left for z.url to judge.
const WEBSITE_MAX = 2048;
const withScheme = (v: unknown) => {
  if (typeof v !== "string") return v;
  const s = v.trim();
  if (s.length > WEBSITE_MAX) return s; // .max refuses it; no pattern runs on unbounded input (they must stay linear)
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return s;
  // Without a scheme it must look like a host, so that "N.A.", "1.5" or "a.com,b.com" stay refused.
  const labels = s.split(/[/?#]/, 1)[0]!.split(":", 1)[0]!.replace(/\.$/, "").split(".");
  const isHost = labels.length > 1 && labels.every((l) => /^[^\s@,]+$/.test(l)) && /^([\p{L}\p{M}]{2,}|xn--[a-z0-9-]+)$/iu.test(labels.at(-1)!);
  return isHost ? `https://${s}` : s;
};

// A user name or password would be shown to every reader of the company and exported. Unparsable text is z.url's to refuse.
const noCredentials = (v: string) => !URL.canParse(v) || (new URL(v).username === "" && new URL(v).password === "");

// The URL parser slows down badly on a long international host, so length and host are bounded before anything parses.
// A host has at most 253 characters; 260 leaves room for a port.
const BOUNDED_HOST = /^https?:\/\/[^/?#\\]{1,260}([/?#\\]|$)/i;
const websiteSchema = z
  .string()
  .max(WEBSITE_MAX)
  .refine((v) => BOUNDED_HOST.test(v))
  .pipe(z.url({ protocol: /^https?$/ }).refine(noNul).refine(noCredentials)); // not reached when a check above failed

const companyFields = {
  name,
  domain: opt(domainSchema),
  website: opt(z.preprocess(withScheme, websiteSchema)),
  phone: opt(text(50)),
  industry: opt(text(100)),
  address: opt(addressSchema),
  customFields: customFields.optional(),
};

const personFields = {
  firstName: name,
  lastName: opt(text(200)),
  email: opt(emailSchema),
  phone: opt(text(50)),
  jobTitle: opt(text(200)),
  companyId: opt(z.uuid()),
  customFields: customFields.optional(),
};

export { idInput };
export type IdInput = z.input<typeof idInput>;

const ownerId = z.string().min(1).max(64).refine(noNul);
export const setOwnerInput = z.object({ id: z.uuid(), ownerId });
export type SetOwnerInput = z.input<typeof setOwnerInput>;

export const createCompanyInput = z.object(companyFields);
export type CreateCompanyInput = z.input<typeof createCompanyInput>;
export const updateCompanyInput = z.object({ id: z.uuid(), ...z.object(companyFields).partial().shape });
export type UpdateCompanyInput = z.input<typeof updateCompanyInput>;

export const createPersonInput = z.object(personFields);
export type CreatePersonInput = z.input<typeof createPersonInput>;
export const updatePersonInput = z.object({ id: z.uuid(), ...z.object(personFields).partial().shape });
export type UpdatePersonInput = z.input<typeof updatePersonInput>;

const page = {
  cursor: z.string().max(1000).optional(),
  limit: z.number().int().min(1).max(100).default(50),
};

export const listCompaniesInput = companyViewQuery.omit({ columns: true }).extend(page);
export type ListCompaniesInput = z.input<typeof listCompaniesInput>;
export const listPeopleInput = personViewQuery.omit({ columns: true }).extend(page);
export type ListPeopleInput = z.input<typeof listPeopleInput>;

/** Bulk actions: at most 100 ids per call (one page of selection). */
export const bulkIdsInput = z.object({ ids: z.array(z.uuid()).min(1).max(100) });
export type BulkIdsInput = z.input<typeof bulkIdsInput>;
export const bulkSetOwnerInput = bulkIdsInput.extend({ ownerId });
export type BulkSetOwnerInput = z.input<typeof bulkSetOwnerInput>;
