import { fileURLToPath } from "node:url";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { account, appDb, auditLog, companies, deals, memberships, ownerDb, people, tenants, user, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createDeal } from "@orbit/module-crm/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEALS } from "./deals-data";
import { ARCHIVED_COMPANIES, ARCHIVED_PEOPLE, COMPANIES, DEMO_ORG, DEMO_TZ, DEMO_USERS, PEOPLE_COUNT, personAt } from "./data";
import { assertCurrenciesSeeded, assertDevOnly, seedDemo } from "./seed-demo";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: Db;
let app: Db;
const PW = "demo-password-1234";

const demoTenant = async () =>
  (
    await owner
      .select({ tenant: tenants })
      .from(tenants)
      .innerJoin(memberships, eq(memberships.tenantId, tenants.id))
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(tenants.name, DEMO_ORG), eq(user.email, DEMO_USERS[0]!.email)))
  )[0]?.tenant;

beforeAll(() => {
  owner = ownerDb(process.env.DATABASE_URL_TEST_OWNER);
  app = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(app);
});
afterAll(async () => {
  setAppDb(undefined);
  await app.$client.end();
  await owner.$client.end();
});

describe("demo seed", { timeout: 60_000 }, () => {
  it("creates the tenant, 4 role-correct members, directory data, and audit rows", async () => {
    const r = await seedDemo(owner, { password: PW });
    expect(r.created).toBe(true);
    const t = (await demoTenant())!;
    expect(t.baseCurrency).toBe("USD");

    const rows = (
      await owner.execute<{ email: string; role: string; verified: boolean }>(sql`
        select u.email, r.key as role, u.email_verified as verified from memberships m
        join "user" u on u.id = m.user_id
        join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id
        where m.tenant_id = ${t.id}`)
    ).rows;
    expect(Object.fromEntries(rows.map((x) => [x.email, x.role]))).toEqual({
      "demo-owner@orbit.local": "owner",
      "demo-admin@orbit.local": "admin",
      "demo-member@orbit.local": "member",
      "demo-viewer@orbit.local": "viewer",
    });
    expect(rows.every((x) => x.verified)).toBe(true);
    const [acc] = await owner.select().from(account).innerJoin(user, eq(user.id, account.userId)).where(eq(user.email, "demo-viewer@orbit.local"));
    expect(acc!.account.password).toMatch(/^\$argon2id\$/);

    await withTenant(t.id, async (tx) => {
      expect(await tx.select().from(companies)).toHaveLength(COMPANIES.length);
      expect(await tx.select().from(companies).where(isNotNull(companies.archivedAt))).toHaveLength(ARCHIVED_COMPANIES.length);
      const ppl = await tx.select().from(people);
      expect(ppl).toHaveLength(PEOPLE_COUNT);
      expect(ppl.filter((p) => !p.companyId).length).toBeGreaterThan(0);
      expect(await tx.select().from(people).where(isNotNull(people.archivedAt))).toHaveLength(ARCHIVED_PEOPLE.length);
      expect(new Set(ppl.map((p) => p.ownerId)).size).toBeGreaterThan(1);
      expect((await tx.select().from(auditLog).where(eq(auditLog.entityType, "company"))).length).toBeGreaterThanOrEqual(COMPANIES.length);
      const teams = (await tx.execute<{ name: string }>(sql`select name from teams order by name`)).rows.map((x) => x.name);
      expect(teams).toEqual(["Sales", "Support"]);
      const cur = (await tx.execute<{ code: string }>(sql`select code from tenant_currencies where enabled order by code`)).rows.map((x) => x.code);
      expect(cur).toEqual(["EUR", "GBP", "USD"]);
      expect((await tx.execute(sql`select 1 from tax_rates`)).rows).toHaveLength(2);

      const stageNames = ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"] as const;
      const rows = await tx.execute<{ stage: string; status: string; kind: string; n: number; cur: string }>(sql`
        select s.name as stage, d.status, s.kind, d.currency as cur, count(*)::int as n
        from deals d join pipeline_stages s on s.id = d.stage_id where d.archived_at is null
        group by 1, 2, 3, 4`);
      const active = DEALS.filter((d) => !d.archive);
      const perStage: Record<string, number> = {};
      for (const [i, name] of stageNames.entries()) {
        const got = rows.rows.filter((x) => x.stage === name);
        const n = got.reduce((a, x) => a + x.n, 0);
        perStage[name] = n;
        expect(n).toBe(active.filter((d) => d.stage === i).length);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(got.every((x) => x.status === x.kind)).toBe(true);
      }
      expect(perStage).toEqual({ Lead: 5, Qualified: 4, Proposal: 4, Negotiation: 4, Won: 3, Lost: 2 });
      expect(rows.rows.some((x) => x.cur === "EUR")).toBe(true);

      const all = await tx.select().from(deals);
      expect(all).toHaveLength(DEALS.length);
      expect(all.filter((d) => d.archivedAt)).toHaveLength(DEALS.filter((d) => d.archive).length);
      const won = all.filter((d) => d.status === "won");
      const lost = all.filter((d) => d.status === "lost");
      expect(won).toHaveLength(3);
      expect(lost).toHaveLength(2);
      expect(lost.every((d) => d.lostReason && d.lostReason.trim().length > 0 && d.closedAt)).toBe(true);
      expect(won.every((d) => d.closedAt && !d.lostReason)).toBe(true);

      const companyIds = new Set((await tx.select({ id: companies.id }).from(companies)).map((c) => c.id));
      const personIds = new Set((await tx.select({ id: people.id }).from(people)).map((p) => p.id));
      expect(all.every((d) => typeof d.amount === "bigint" && d.amount >= 150_000n && d.amount <= 18_000_000n)).toBe(true);
      for (const d of all) {
        expect(d.companyId).toBeTruthy();
        expect(companyIds.has(d.companyId!)).toBe(true);
        expect(d.personId).toBeTruthy();
        expect(personIds.has(d.personId!)).toBe(true);
        const close = Date.parse(`${d.expectedCloseDate}T00:00:00Z`);
        expect(Number.isFinite(close)).toBe(true);
        expect(Math.abs(close - Date.now())).toBeLessThanOrEqual(61 * 86_400_000);
      }
      expect(DEALS.every((d) => Math.abs(d.closeInDays) <= 60)).toBe(true);
      const demoUserIds = new Set(
        (await owner.select({ id: user.id }).from(user).where(inArray(user.email, DEMO_USERS.map((u) => u.email)))).map((u) => u.id),
      );
      expect(all.every((d) => demoUserIds.has(d.ownerId))).toBe(true);
      expect(new Set(all.map((d) => d.ownerId)).size).toBe(3);
    });
  });

  it("creates notes and tasks on every subject type; a re-run keeps the counts", async () => {
    const t = (await demoTenant())!;
    const read = () =>
      withTenant(t.id, async (tx) => {
        const rows = (
          await tx.execute<{ kind: string; subject_type: string; owner_id: string; due_date: string | null; done: boolean; overdue: boolean; days: number | null }>(sql`
            select kind, subject_type, owner_id, due_date::text, completed_at is not null as done,
              (completed_at is null and due_date < (now() at time zone ${DEMO_TZ})::date) as overdue,
              due_date - (now() at time zone ${DEMO_TZ})::date as days
            from activities where archived_at is null`)
        ).rows;
        return rows;
      });
    const rows = await read();
    const notes = rows.filter((r) => r.kind === "note");
    const tasks = rows.filter((r) => r.kind === "task");
    expect(notes).toHaveLength(30);
    expect(tasks).toHaveLength(24);
    for (const kind of [notes, tasks]) {
      expect(new Set(kind.map((r) => r.subject_type))).toEqual(new Set(["company", "person", "deal"]));
      expect(new Set(kind.map((r) => r.owner_id)).size).toBe(3);
    }
    expect(tasks.filter((r) => r.done)).toHaveLength(8);
    expect(tasks.filter((r) => r.overdue)).toHaveLength(4);
    expect(tasks.every((r) => r.days! >= -10 && r.days! <= 30)).toBe(true);

    expect((await seedDemo(owner, { password: PW })).created).toBe(false);
    expect(await read()).toHaveLength(rows.length);
  });

  it("is a no-op the second time", async () => {
    const before = (await demoTenant())!;
    const r = await seedDemo(owner, { password: PW });
    expect(r.created).toBe(false);
    expect(await owner.select().from(tenants).where(eq(tenants.name, DEMO_ORG))).toHaveLength(1);
    expect((await demoTenant())!.id).toBe(before.id);
    await withTenant(before.id, async (tx) => {
      expect(await tx.select().from(deals)).toHaveLength(DEALS.length);
    });
  });

  it("allows a rerun after an extra deal is added without reset", async () => {
    const t = (await demoTenant())!;
    const [demoOwner] = await owner.select({ id: user.id }).from(user).where(eq(user.email, DEMO_USERS[0]!.email));
    const ctx = { userId: demoOwner!.id, tenantId: t.id, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "system" as const };
    await createDeal(ctx, { name: "Extra demo deal", amount: 100_000n });
    const r = await seedDemo(owner, { password: PW });
    expect(r.created).toBe(false);
  });

  it("--reset recreates the demo tenant and leaves other tenants alone", async () => {
    const [other] = await owner
      .insert(user)
      .values({ id: `other-${Date.now()}`, name: "Other", email: `other-${Date.now()}@twin.example` })
      .returning();
    const { tenantId: otherTenant } = await createOrganization({ userId: other!.id, name: "Unrelated Inc" });
    const old = (await demoTenant())!;
    const otherHistory = () =>
      withTenant(otherTenant, async (tx) => (await tx.select({ id: auditLog.id, at: auditLog.createdAt }).from(auditLog).orderBy(auditLog.id)));
    const untouched = await otherHistory();
    expect(untouched.length).toBeGreaterThan(0);

    const r = await seedDemo(owner, { password: PW, reset: true });
    expect(r.created).toBe(true);
    expect(await otherHistory()).toEqual(untouched);
    const fresh = (await demoTenant())!;
    expect(fresh.id).not.toBe(old.id);
    expect(await owner.select().from(tenants).where(eq(tenants.id, old.id))).toHaveLength(0);
    expect(await owner.select().from(tenants).where(eq(tenants.id, otherTenant))).toHaveLength(1);
    expect(await owner.select().from(memberships).where(eq(memberships.tenantId, otherTenant))).toHaveLength(1);
    expect(await owner.select().from(user).where(inArray(user.email, DEMO_USERS.map((u) => u.email)))).toHaveLength(4);
  });

  it("--reset keeps a same-named tenant that has no demo owner", async () => {
    const id = `twin-${Date.now()}`;
    await owner.insert(user).values({ id, name: "Twin", email: `${id}@twin.example` });
    const { tenantId: twin } = await createOrganization({ userId: id, name: DEMO_ORG });
    await seedDemo(owner, { password: PW, reset: true });
    expect(await owner.select().from(tenants).where(eq(tenants.id, twin))).toHaveLength(1);
  });

  it("refuses a partial seed (user without tenant) instead of reporting success", async () => {
    await owner.execute(sql`delete from tenants where name = ${DEMO_ORG} and id in (select tenant_id from memberships m join "user" u on u.id = m.user_id where u.email = 'demo-owner@orbit.local')`);
    await expect(seedDemo(owner, { password: PW })).rejects.toThrow(/--reset/);
    expect((await seedDemo(owner, { password: PW, reset: true })).created).toBe(true);
  });

  it("refuses a partial seed (existing demo tenant missing deals)", async () => {
    const t = (await demoTenant())!;
    await owner.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${t.id}, true)`);
      await tx.execute(sql`delete from deals`);
    });
    await expect(seedDemo(owner, { password: PW })).rejects.toThrow(/partial seed/);
    expect((await seedDemo(owner, { password: PW, reset: true })).created).toBe(true);
  });

  it("backdates history: spread created times, mixed recent feed, consistent audit, closed deals over several months", async () => {
    const t = (await demoTenant())!;
    await withTenant(t.id, async (tx) => {
      const days = (await tx.execute<{ d: number }>(sql`select extract(epoch from now() - created_at)::float8 / 86400 as d from companies`)).rows.map((r) => r.d);
      expect(Math.max(...days) - Math.min(...days)).toBeGreaterThan(7);
      const recent = days.filter((d) => d <= 7).length;
      expect(recent).toBeGreaterThan(0);
      expect(recent).toBeLessThan(days.length);

      const latest = (await tx.execute<{ action: string }>(sql`select action from audit_log order by created_at desc, id desc limit 10`)).rows;
      expect(new Set(latest.map((r) => r.action)).size).toBeGreaterThanOrEqual(3);

      const bad = await tx.execute(sql`
        select 1 from audit_log a
        left join (
          select id, created_at, 'company' as t from companies union all select id, created_at, 'person' from people
          union all select id, created_at, 'deal' from deals
          union all select id, created_at, kind from activities
        ) e on e.id = a.entity_id and e.t = a.entity_type
        where a.created_at > now() or (e.id is not null and a.created_at < e.created_at)`);
      expect(bad.rows).toHaveLength(0);
      const act = await tx.execute(sql`select 1 from activities a join (
          select id, created_at from companies union all select id, created_at from people union all select id, created_at from deals
        ) s on s.id = a.subject_id where a.created_at < s.created_at or a.created_at > now() or a.completed_at < a.created_at`);
      expect(act.rows).toHaveLength(0);

      const months = (await tx.execute<{ m: string }>(sql`select distinct to_char(closed_at at time zone ${DEMO_TZ}::text, 'YYYY-MM') as m from deals where status in ('won','lost')`)).rows;
      expect(months.length).toBeGreaterThanOrEqual(3);
      const recentDeals = await tx.execute(sql`select 1 from deals where archived_at is null and created_at > now() - interval '7 days'`);
      expect(recentDeals.rows.length).toBeGreaterThan(0);
      // A record never predates what it links to: deal after its company and person, person after their company.
      const early = await tx.execute(sql`
        select 1 from deals d join companies c on c.id = d.company_id join people p on p.id = d.person_id
        where d.created_at < c.created_at or d.created_at < p.created_at
        union all select 1 from people p join companies c on c.id = p.company_id where p.created_at < c.created_at`);
      expect(early.rows).toHaveLength(0);
      const noFuture = await tx.execute(sql`select 1 from deals where closed_at > now() or closed_at < created_at`);
      expect(noFuture.rows).toHaveLength(0);
    });
  });

  it("dates the organisation setup before its oldest record", async () => {
    const t = (await demoTenant())!;
    const bad = await withTenant(t.id, (tx) =>
      tx.execute<{ ok: boolean }>(sql`
        select (select max(created_at) from audit_log where entity_type not in ('company', 'person', 'deal', 'note', 'task'))
          < (select min(created_at) from (select created_at from companies union all select created_at from people union all select created_at from deals) e) as ok`),
    );
    expect(bad.rows[0]!.ok).toBe(true);
  });

  it("shows no member as new this week", async () => {
    const t = (await demoTenant())!;
    const recent = await withTenant(t.id, (tx) => tx.execute(sql`select 1 from memberships where tenant_id = ${t.id} and created_at > now() - interval '7 days'`));
    expect(recent.rows).toHaveLength(0);
  });

  it("archives records clearly after creating them, and creates them before their expected close date", async () => {
    const t = (await demoTenant())!;
    await withTenant(t.id, async (tx) => {
      const instant = await tx.execute(sql`
        select 1 from (select created_at, archived_at from companies union all select created_at, archived_at from people
          union all select created_at, archived_at from deals) e where archived_at < created_at + interval '1 day'`);
      expect(instant.rows).toHaveLength(0);
      const late = await tx.execute(sql`select 1 from deals where archived_at is not null and created_at::date >= expected_close_date`);
      expect(late.rows).toHaveLength(0);
    });
  });

  it("dates the 'Proposal sent' note after the proposal was sent", async () => {
    const t = (await demoTenant())!;
    const r = await withTenant(t.id, (tx) =>
      tx.execute<{ ok: boolean }>(sql`
        select n.created_at > k.completed_at as ok from activities n join activities k on k.subject_id = n.subject_id
        where n.body->>'text' like 'Proposal sent.%' and k.title = 'Send proposal'`),
    );
    expect(r.rows).toEqual([{ ok: true }]);
  });

  it("gives people at one company different job titles", () => {
    const byCompany = new Map<number, string[]>();
    for (let i = 0; i < PEOPLE_COUNT; i++) {
      const p = personAt(i);
      if (p.companyIdx !== null) byCompany.set(p.companyIdx, [...(byCompany.get(p.companyIdx) ?? []), p.jobTitle]);
    }
    for (const titles of byCompany.values()) expect(new Set(titles).size).toBe(titles.length);
  });

  it("preflight names the fix when currencies are missing", async () => {
    const empty = { execute: async () => ({ rows: [] }) } as unknown as Db;
    await expect(assertCurrenciesSeeded(empty)).rejects.toThrow("Run `pnpm db:seed` first: currencies are missing.");
    await expect(assertCurrenciesSeeded(owner)).resolves.toBeUndefined();
  });

  it("rejects a DEMO_PASSWORD shorter than the auth minimum", async () => {
    await expect(seedDemo(owner, { password: "short" })).rejects.toThrow(/at least 8/);
  });

  it("uses only reserved .example domains for contact data", () => {
    for (const [, domain] of COMPANIES) expect(domain).toMatch(/\.example$/);
    for (let i = 0; i < PEOPLE_COUNT; i++) expect(personAt(i).email).toMatch(/\.example$/);
  });

  it("guard refuses production and non-local hosts, including ?host= overrides", () => {
    const bad = [
      "postgres://u:p@db.example.com:5432/x",
      "postgres://u:p@localhost/x?host=db.example.com",
      "postgres://u:p@localhost/x?HOSTADDR=10.0.0.5",
      "postgres://u:p@localhost.evil.com/x",
    ];
    expect(() => assertDevOnly([], "production")).toThrow();
    for (const u of bad) expect(() => assertDevOnly([u], "development"), u).toThrow();
    const good = ["postgres://u:p@127.0.0.1:5432/x", "postgres://u:p@localhost/x", "postgres://u:p@[::1]:5432/x"];
    expect(() => assertDevOnly(good, "development")).not.toThrow();
  });
});
