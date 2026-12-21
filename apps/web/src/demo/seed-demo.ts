import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { inArray, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { account, roles, user, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type RequestContext } from "@orbit/core";
import {
  acceptInvitation,
  createOrganization,
  createTaxRate,
  createTeam,
  inviteMember,
  setCurrencyEnabled,
  setTeamMembers,
  updateOrganization,
} from "@orbit/module-org/service";
import { archiveCompany, archivePerson, createCompany, createPerson } from "@orbit/module-directory/service";
import {
  ARCHIVED_COMPANIES,
  ARCHIVED_PEOPLE,
  COMPANIES,
  DEMO_ORG,
  DEMO_USERS,
  EXTRA_CURRENCIES,
  PEOPLE_COUNT,
  TAX_RATES,
  TEAMS,
  personAt,
  type DemoRole,
} from "./data";

const EMAILS = DEMO_USERS.map((u) => u.email);

/** Dev-only guard: refuses production and any database that is not on this machine. */
export function assertDevOnly(urls: (string | undefined)[], env: string | undefined = process.env.NODE_ENV): void {
  if (env === "production") throw new Error("demo seed refused: NODE_ENV=production");
  for (const u of urls) {
    if (!u) continue;
    const host = new URL(u).hostname;
    if (host !== "localhost" && host !== "127.0.0.1") throw new Error(`demo seed refused: database host "${host}" is not local`);
  }
}

/** Deletes the demo tenant(s) and demo users only. Tenant-scoped: cascades from the tenant row. */
export async function resetDemo(owner: Db): Promise<void> {
  await owner.execute(sql`delete from tenants where name = ${DEMO_ORG} and id in (
    select m.tenant_id from memberships m join "user" u on u.id = m.user_id where u.email in (${sql.join(EMAILS.map((e) => sql`${e}`), sql`, `)}))`);
  await owner.delete(user).where(inArray(user.email, EMAILS));
}

export type SeedResult = { created: boolean; tenantId?: string; password?: string };

/**
 * `owner` creates auth users (no service exists for that); everything tenant-scoped goes through the module
 * services as the demo users, so audit log, outbox and timelines fill like real usage.
 */
export async function seedDemo(owner: Db, opts: { password?: string; reset?: boolean } = {}): Promise<SeedResult> {
  if (opts.reset) await resetDemo(owner);
  const existing = await owner.select({ id: user.id }).from(user).where(inArray(user.email, [DEMO_USERS[0].email]));
  if (existing.length) return { created: false };

  const generated = opts.password === undefined;
  const password = opts.password ?? randomBytes(12).toString("base64url").slice(0, 16);
  const passwordHash = await hash(password);
  const ids = {} as Record<DemoRole, string>;
  for (const u of DEMO_USERS) {
    const id = (ids[u.key] = uuidv7());
    await owner.insert(user).values({ id, name: u.name, email: u.email, emailVerified: true });
    await owner.insert(account).values({ id: uuidv7(), accountId: id, providerId: "credential", userId: id, password: passwordHash });
  }

  const { tenantId } = await createOrganization({ userId: ids.owner, name: DEMO_ORG });
  const ctxOf = (key: DemoRole): RequestContext => ({
    userId: ids[key],
    tenantId,
    grants: defaultRoleGrants(key),
    teamUserIds: [],
    via: "system",
  });
  const ctx = Object.fromEntries(DEMO_USERS.map((u) => [u.key, ctxOf(u.key)])) as Record<DemoRole, RequestContext>;

  const roleRows = await withTenant(tenantId, (tx) => tx.select({ id: roles.id, key: roles.key }).from(roles));
  for (const u of DEMO_USERS.filter((x) => x.key !== "owner")) {
    const roleId = roleRows.find((r) => r.key === u.key)!.id;
    const inv = await inviteMember(ctx.owner, { email: u.email, roleId });
    await acceptInvitation(ctx[u.key], { token: inv.token });
  }

  await updateOrganization(ctx.owner, { timeZone: "America/New_York" });
  for (const code of EXTRA_CURRENCIES) await setCurrencyEnabled(ctx.owner, { code, enabled: true });
  for (const t of TAX_RATES) await createTaxRate(ctx.owner, t);
  for (const t of TEAMS) {
    const { teamId } = await createTeam(ctx.owner, { name: t.name });
    await setTeamMembers(ctx.owner, { teamId, userIds: t.members.map((k) => ids[k]) });
  }

  // Owners rotate owner/admin/member so "My records" and scope filters look alive. Viewers cannot create.
  const creators: DemoRole[] = ["owner", "admin", "member"];
  const companyIds: string[] = [];
  for (const [i, [name, domain, industry, city, country]] of COMPANIES.entries()) {
    const c = await createCompany(ctx[creators[i % 3]!], {
      name,
      domain,
      website: `https://${domain}`,
      industry,
      phone: `+1 555 02${String(i).padStart(2, "0")}`,
      address: { city, country },
    });
    companyIds.push(c.id);
  }
  const peopleIds: string[] = [];
  for (let i = 0; i < PEOPLE_COUNT; i++) {
    const p = personAt(i);
    const row = await createPerson(ctx[creators[(i + 1) % 3]!], {
      firstName: p.firstName,
      lastName: p.lastName,
      email: p.email,
      phone: p.phone,
      jobTitle: p.jobTitle,
      companyId: p.companyIdx === null ? undefined : companyIds[p.companyIdx],
    });
    peopleIds.push(row.id);
  }
  for (const i of ARCHIVED_COMPANIES) await archiveCompany(ctx.owner, { id: companyIds[i]! });
  for (const i of ARCHIVED_PEOPLE) await archivePerson(ctx.owner, { id: peopleIds[i]! });

  return { created: true, tenantId, password: generated ? password : undefined };
}
