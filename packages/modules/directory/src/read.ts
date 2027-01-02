import { and, eq, ilike, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { companies, people } from "@orbit/db";
import { can, likePattern, scopeFilter, type AppTx, type RequestContext, type Scope } from "@orbit/core";
import { COUNTRIES } from "@orbit/core/contact";
import { companyFieldFilters, personFieldFilters, readFieldFilter, type CompanyFilterField, type FieldCondition, type PersonFilterField } from "./view-schema";

/** Row filter for a grant scope; a context without a user matches nothing below scope "all". */
export const visible = (ctx: RequestContext, scope: Scope, ownerColumn: AnyPgColumn): SQL | undefined =>
  scope === "all" ? undefined : ctx.userId ? scopeFilter({ userId: ctx.userId, teamUserIds: ctx.teamUserIds }, scope, ownerColumn) : sql`false`;

/** The companies among ids the caller may read (RLS + company read scope), in the caller's transaction. */
export async function readableCompanies(tx: AppTx, ctx: RequestContext, ids: string[]): Promise<Map<string, { name: string; archivedAt: Date | null }>> {
  const scope = can(ctx.grants, "directory.company.read");
  if (!scope || !ids.length) return new Map();
  const rows = await tx
    .select({ id: companies.id, name: companies.name, archivedAt: companies.archivedAt })
    .from(companies)
    .where(and(inArray(companies.id, [...new Set(ids)]), visible(ctx, scope, companies.ownerId)));
  return new Map(rows.map((c) => [c.id, c]));
}

/** Their names only. */
export const readableCompanyNames = async (tx: AppTx, ctx: RequestContext, ids: string[]): Promise<Map<string, string>> =>
  new Map([...(await readableCompanies(tx, ctx, ids))].map(([id, c]) => [id, c.name]));

/** Display names ("first last") of the people among ids the caller may read (RLS + person read scope). */
export async function readablePersonNames(tx: AppTx, ctx: RequestContext, ids: string[]): Promise<Map<string, string>> {
  const scope = can(ctx.grants, "directory.person.read");
  if (!scope || !ids.length) return new Map();
  const rows = await tx
    .select({ id: people.id, name: sql<string>`trim(${people.firstName} || ' ' || coalesce(${people.lastName}, ''))` })
    .from(people)
    .where(and(inArray(people.id, [...new Set(ids)]), visible(ctx, scope, people.ownerId)));
  return new Map(rows.map((p) => [p.id, p.name]));
}

/** One condition on a text expression, ignoring case; no value and "" are both empty, and do not contain anything. */
function textCondition(column: SQL | AnyPgColumn, condition: FieldCondition, value: string): SQL {
  const pattern = likePattern(value); // "%value%", wildcards in the value escaped
  switch (condition) {
    case "contains":
      return ilike(column, pattern);
    case "not_contains":
      return sql`coalesce(${column}, '') not ilike ${pattern}`;
    case "is":
      return ilike(column, pattern.slice(1, -1));
    case "starts":
      return ilike(column, pattern.slice(1));
    case "empty":
      return sql`coalesce(${column}, '') = ''`;
    case "not_empty":
      return sql`coalesce(${column}, '') <> ''`;
  }
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** The codes a typed country stands for: the code itself, and the countries whose name meets the condition. */
function countryCodes(condition: FieldCondition, value: string): string[] {
  const v = plain(value);
  const named = COUNTRIES.filter((c) => {
    const name = plain(c.name);
    return condition === "is" ? name === v : condition === "starts" ? name.startsWith(v) : name.includes(v);
  });
  return [value.toUpperCase(), ...named.map((c) => c.code)];
}
/** Country is stored as a code. */
function countryCondition(column: SQL | AnyPgColumn, condition: FieldCondition, value: string): SQL {
  if (condition === "empty" || condition === "not_empty") return textCondition(column, condition, value);
  const codes = countryCodes(condition, value);
  return condition === "not_contains" ? notInArray(sql`coalesce(${column}, '')`, codes) : inArray(sql`${column}`, codes);
}

const COMPANY_COLUMN: Record<CompanyFilterField, SQL | AnyPgColumn> = {
  name: companies.name,
  domain: companies.domain,
  website: companies.website,
  phone: companies.phone,
  city: sql`(${companies.address} ->> 'city')`,
  region: sql`(${companies.address} ->> 'region')`,
  country: sql`(${companies.address} ->> 'country')`,
};
/** The `f` filters of a company list as conditions, next to the scope filter of the same query. */
export const companyFieldConditions = (entries: string[] = []): SQL[] =>
  entries.flatMap((entry) => {
    const f = readFieldFilter(companyFieldFilters.fields, entry);
    if (!f) return [];
    return (f.field === "country" ? countryCondition : textCondition)(COMPANY_COLUMN[f.field], f.condition, f.value);
  });

const PERSON_COLUMN: Record<Exclude<PersonFilterField, "company">, AnyPgColumn> = {
  firstName: people.firstName,
  lastName: people.lastName,
  email: people.email,
  phone: people.phone,
  jobTitle: people.jobTitle,
};
/** The `f` filters of a people list as conditions. A company the caller may not read counts as no company, as on the list. */
export function personFieldConditions(ctx: RequestContext, entries: string[] = []): SQL[] {
  const scope = can(ctx.grants, "directory.company.read");
  const companyName = scope
    ? sql`(select ${companies.name} from ${companies} where ${and(eq(companies.id, people.companyId), visible(ctx, scope, companies.ownerId))})`
    : sql`null::text`;
  return entries.flatMap((entry) => {
    const f = readFieldFilter(personFieldFilters.fields, entry);
    return f ? textCondition(f.field === "company" ? companyName : PERSON_COLUMN[f.field], f.condition, f.value) : [];
  });
}
