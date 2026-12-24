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
import { archiveDeal, createDeal, createNote, createTask, listPipelines, moveDealStage, setTaskDone } from "@orbit/module-crm/service";
import { archiveCompany, archivePerson, createCompany, createPerson } from "@orbit/module-directory/service";
import {
  ARCHIVED_COMPANIES,
  ARCHIVED_PEOPLE,
  COMPANIES,
  DEMO_ORG,
  DEMO_TZ,
  DEMO_USERS,
  EXTRA_CURRENCIES,
  PEOPLE_COUNT,
  TAX_RATES,
  TEAMS,
  personAt,
  type DemoRole,
} from "./data";
import { NOTES, TASKS } from "./activities-data";
import { DEALS } from "./deals-data";
import { backdateDemo } from "./backdate";

const EMAILS = DEMO_USERS.map((u) => u.email);

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
// Better Auth's default; apps/web/src/lib/auth.ts does not override minPasswordLength.
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Dev-only guard for every URL the seed connects with: refuses production and any non-local host.
 * pg lets a `?host=` / `?hostaddr=` query param override the URL host, so those are refused outright.
 * (pg-connection-string is not a direct dependency of apps/web, so this checks the URL itself with an allow-list.)
 */
export function assertDevOnly(urls: (string | undefined)[], env: string | undefined = process.env.NODE_ENV): void {
  if (env === "production") throw new Error("demo seed refused: NODE_ENV=production");
  for (const u of urls) {
    if (!u) continue;
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      throw new Error("demo seed refused: database URL is not parseable");
    }
    for (const k of url.searchParams.keys()) {
      if (["host", "hostaddr"].includes(k.toLowerCase())) throw new Error(`demo seed refused: "${k}" query parameter in database URL`);
    }
    if (!LOCAL_HOSTS.includes(url.hostname)) throw new Error(`demo seed refused: database host "${url.hostname}" is not local`);
  }
}

const demoOwnerTenants = sql`select m.tenant_id from memberships m
  join "user" u on u.id = m.user_id
  join membership_roles mr on mr.membership_id = m.id
  join roles r on r.id = mr.role_id
  where u.email = ${DEMO_USERS[0].email} and r.key = 'owner'`;

/** Deletes only tenants named "Northwind Traders" owned by the demo owner, then the demo users. */
export async function resetDemo(owner: Db): Promise<void> {
  await owner.execute(sql`delete from tenants where name = ${DEMO_ORG} and id in (${demoOwnerTenants})`);
  await owner.delete(user).where(inArray(user.email, EMAILS));
}

/** Fails early with a clear message when `pnpm db:seed` has not loaded the global currency list. */
export async function assertCurrenciesSeeded(db: Pick<Db, "execute">): Promise<void> {
  const r = await db.execute(sql`select 1 from currencies limit 1`);
  if (!r.rows.length) throw new Error("Run `pnpm db:seed` first: currencies are missing.");
}

export type SeedResult = { created: boolean; tenantId?: string; password?: string };

/**
 * `owner` creates auth users (no service exists for that); everything tenant-scoped goes through the module
 * services as the demo users, so audit log, outbox and timelines fill like real usage.
 */
export async function seedDemo(owner: Db, opts: { password?: string; reset?: boolean } = {}): Promise<SeedResult> {
  if (opts.password !== undefined && opts.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`DEMO_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  await assertCurrenciesSeeded(owner);
  if (opts.reset) await resetDemo(owner);
  const existing = await owner.select({ id: user.id }).from(user).where(inArray(user.email, [DEMO_USERS[0].email]));
  if (existing.length) {
    const t = await owner.execute<{ id: string }>(sql`select id from tenants where name = ${DEMO_ORG} and id in (${demoOwnerTenants})`);
    if (!t.rows.length) throw new Error("demo users exist without the demo tenant (partial seed): run with --reset");
    const n = await withTenant(t.rows[0]!.id, (tx) => tx.execute<{ n: number }>(sql`select count(*)::int as n from deals`));
    if (n.rows[0]!.n < DEALS.length) throw new Error("demo tenant is incomplete (partial seed): run with --reset");
    const a = await withTenant(t.rows[0]!.id, (tx) => tx.execute<{ n: number }>(sql`select count(*)::int as n from activities`));
    if (a.rows[0]!.n < NOTES.length + TASKS.length) throw new Error("demo tenant is incomplete (partial seed): run with --reset");
    return { created: false };
  }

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

  await updateOrganization(ctx.owner, { timeZone: DEMO_TZ });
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

  const stageIds = (await listPipelines(ctx.owner, {})).find((p) => p.isDefault)!.stages.map((s) => s.id);
  const dealIds: string[] = [];
  for (const d of DEALS) {
    const actor = ctx[d.owner];
    const open = d.stage < 4;
    const deal = await createDeal(actor, {
      name: d.name,
      amount: d.amount,
      currency: d.currency,
      companyId: companyIds[d.company],
      personId: peopleIds[d.person],
      expectedCloseDate: new Date(Date.now() + d.closeInDays * 86_400_000).toISOString().slice(0, 10), // relative to Date.now() on purpose: dates shift with the seed day
      stageId: open ? stageIds[d.stage] : stageIds[0],
    });
    if (!open) await moveDealStage(actor, { id: deal.id, expectedStageId: stageIds[0]!, toStageId: stageIds[d.stage]!, lostReason: d.lostReason });
    if (d.archive) await archiveDeal(ctx.owner, { id: deal.id });
    dealIds.push(deal.id);
  }

  // Due dates follow the DB date in the tenant time zone (what the app calls "today"), not the app clock.
  const today = (await withTenant(tenantId, (tx) => tx.execute<{ d: string }>(sql`select (now() at time zone ${DEMO_TZ})::date::text as d`))).rows[0]!.d;
  const dueOn = (days: number) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const subjectId = (s: "company" | "person" | "deal", i: number) => (s === "company" ? companyIds : s === "person" ? peopleIds : dealIds)[i]!;
  const noteIds: string[] = [];
  const taskIds: string[] = [];
  for (const x of NOTES) noteIds.push((await createNote(ctx[x.author], { subjectType: x.subject, subjectId: subjectId(x.subject, x.index), text: x.text })).id);
  for (const x of TASKS) {
    const task = await createTask(ctx[x.author], {
      subjectType: x.subject,
      subjectId: subjectId(x.subject, x.index),
      title: x.title,
      dueDate: dueOn(x.dueInDays),
      ownerId: x.assignee ? ids[x.assignee] : undefined,
    });
    taskIds.push(task.id);
    // Completing needs update scope over the assignee, so complete as the assignee.
    if (x.done) await setTaskDone(ctx[x.assignee ?? x.author], { id: task.id, done: true });
  }

  try {
    await backdateDemo(owner, tenantId, { companies: companyIds, people: peopleIds, deals: dealIds, notes: noteIds, tasks: taskIds });
  } catch (cause) {
    // The tenant already exists, so a plain re-run would report success with undated data.
    throw new Error("demo seed: backdating history failed; re-run with --reset", { cause });
  }
  return { created: true, tenantId, password: generated ? password : undefined };
}
