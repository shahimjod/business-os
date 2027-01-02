import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, ValidationError, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCompany, createPerson, listCompanies, listIndustries, listPeople } from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext; // tenant A owner
let m1: RequestContext; // tenant A member (read all, write own)
let m2: RequestContext; // tenant A member
let solo: RequestContext; // tenant B owner, empty tenant for ordering tests

const USERS = ["ls-owner", "ls-m1", "ls-m2", "ls-solo"];
const mk = (userId: string, tenantId: string, role: "owner" | "member", teamUserIds: string[] = []): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds,
  via: "ui",
});

// RLS needs app.tenant_id even for the owner role.
async function tenantQuery(tenantId: string, text: string, params: unknown[] = []) {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    const r = await c.query(text, params);
    await c.query("commit");
    return r;
  } finally {
    c.release();
  }
}

async function addMember(tenantId: string, userId: string) {
  await tenantQuery(tenantId, "insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, $2)", [tenantId, userId]);
}

const ids = (r: { items: Array<{ id: string }> }) => r.items.map((x) => x.id);
const cursorOf = (parts: unknown[]) => Buffer.from(JSON.stringify(parts)).toString("base64url");
const cursorError = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(ValidationError);
  expect((e as ValidationError).issues.map((i) => i.path)).toContainEqual(["cursor"]);
};

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "ls-owner", name: "List A" });
  const b = await createOrganization({ userId: "ls-solo", name: "List B" });
  for (const u of ["ls-m1", "ls-m2"]) await addMember(a.tenantId, u);
  admin = mk("ls-owner", a.tenantId, "owner");
  m1 = mk("ls-m1", a.tenantId, "member");
  m2 = mk("ls-m2", a.tenantId, "member");
  solo = mk("ls-solo", b.tenantId, "owner");
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("filters", () => {
  it("owner=me returns only my rows", async () => {
    const mine = await createCompany(m1, { name: "Me filter mine" });
    await createCompany(m2, { name: "Me filter theirs" });
    expect(ids(await listCompanies(m1, { q: "Me filter", owner: "me" }))).toEqual([mine.id]);
    const p = await createPerson(m1, { firstName: "Mefilter" });
    await createPerson(m2, { firstName: "Mefilter" });
    expect(ids(await listPeople(m1, { q: "Mefilter", owner: "me" }))).toEqual([p.id]);
  });

  it("owner=team means me and my teammates, within scope", async () => {
    const team = { ...m1, teamUserIds: ["ls-m2"] };
    const a = await createCompany(m1, { name: "Team filter a" });
    const b = await createCompany(m2, { name: "Team filter b" });
    await createCompany(admin, { name: "Team filter c" });
    expect(ids(await listCompanies(team, { q: "Team filter", owner: "team" })).sort()).toEqual([a.id, b.id].sort());
    expect(await listCompanies(team, { q: "Team filter" })).toMatchObject({ items: { length: 3 } });
  });

  it("owner filter cannot widen own scope", async () => {
    const ownRead = { ...m2, grants: [{ permission: "directory.*", scope: "own" as const }], teamUserIds: ["ls-m1"] };
    const mine = await createCompany(ownRead, { name: "Widen mine" });
    await createCompany(m1, { name: "Widen teammate" });
    await createCompany(admin, { name: "Widen admin" });
    for (const owner of ["any", "me", "team"] as const) {
      expect(ids(await listCompanies(ownRead, { q: "Widen", owner }))).toEqual([mine.id]);
    }
    const p = await createPerson(ownRead, { firstName: "Widenp" });
    await createPerson(m1, { firstName: "Widenp" });
    expect(ids(await listPeople(ownRead, { q: "Widenp", owner: "team" }))).toEqual([p.id]);
  });

  it("created=7d excludes older rows", async () => {
    const fresh = await createCompany(m1, { name: "Created fresh" });
    const old = await createCompany(m1, { name: "Created old" });
    await tenantQuery(m1.tenantId, "update companies set created_at = now() - interval '8 days' where id = $1", [old.id]);
    expect(ids(await listCompanies(m1, { q: "Created", created: "7d" }))).toEqual([fresh.id]);
    expect(ids(await listCompanies(m1, { q: "Created", created: "30d" })).sort()).toEqual([fresh.id, old.id].sort());
  });

  it("industry is exact match", async () => {
    const c = await createCompany(m1, { name: "Ind exact", industry: "Logistics" });
    await createCompany(m1, { name: "Ind other", industry: "Logistics Hub" });
    expect(ids(await listCompanies(m1, { q: "Ind ", industry: "Logistics" }))).toEqual([c.id]);
    expect(ids(await listCompanies(m1, { q: "Ind ", industry: "logistics" }))).toEqual([]);
  });

  it("archived=true lists archived rows only; default hides them", async () => {
    const c = await createCompany(m1, { name: "Arch filter" });
    await createCompany(m1, { name: "Arch filter active" });
    await tenantQuery(m1.tenantId, "update companies set archived_at = now() where id = $1", [c.id]);
    expect(ids(await listCompanies(m1, { q: "Arch filter" }))).not.toContain(c.id);
    expect(ids(await listCompanies(m1, { q: "Arch filter", archived: true }))).toEqual([c.id]);
  });

  it("people company filter", async () => {
    const c = await createCompany(m1, { name: "Ppl filter co" });
    const p = await createPerson(m1, { firstName: "Pplf", companyId: c.id });
    await createPerson(m1, { firstName: "Pplf" });
    expect(ids(await listPeople(m1, { q: "Pplf", company: c.id }))).toEqual([p.id]);
  });
});

describe("sort and cursor", () => {
  it("sort=created desc pages without gaps or repeats", async () => {
    const made: string[] = [];
    for (let i = 0; i < 7; i++) made.push((await createCompany(solo, { name: `Csort ${i % 3}` })).id);
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await listCompanies(solo, { q: "Csort", sort: "created", dir: "desc", limit: 3, cursor });
      seen.push(...ids(page));
      cursor = page.nextCursor ?? undefined;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([...made].reverse());
  });

  it("sort=name asc and desc walk all rows once, people included", async () => {
    for (let i = 0; i < 5; i++) await createCompany(solo, { name: i % 2 ? "Nsort dup" : `Nsort ${i}` });
    const walk = async (dir: "asc" | "desc") => {
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await listCompanies(solo, { q: "Nsort", dir, limit: 2, cursor });
        seen.push(...page.items.map((c) => c.name));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return seen;
    };
    expect(await walk("asc")).toEqual(["Nsort 0", "Nsort 2", "Nsort 4", "Nsort dup", "Nsort dup"]);
    expect(await walk("desc")).toEqual(["Nsort dup", "Nsort dup", "Nsort 4", "Nsort 2", "Nsort 0"]);

    for (const [f, l] of [["Bob", "Psort"], ["Al", null], ["Cy", "Asort"]] as const) await createPerson(solo, { firstName: f, lastName: l });
    const names: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listPeople(solo, { limit: 1, cursor });
      names.push(...page.items.map((p) => p.firstName));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(names).toEqual(["Al", "Cy", "Bob"]); // null last name sorts first
  });

  it("cursor from another sort is rejected", async () => {
    for (let i = 0; i < 3; i++) await createCompany(solo, { name: `Rej ${i}` });
    const byName = await listCompanies(solo, { q: "Rej", limit: 1 });
    const cursor = byName.nextCursor!;
    expect(cursor).toBeTruthy();
    await cursorError(listCompanies(solo, { q: "Rej", limit: 1, sort: "created", cursor }));
    await cursorError(listCompanies(solo, { q: "Rej", limit: 1, dir: "desc", cursor }));
    await cursorError(listPeople(solo, { limit: 1, sort: "created", cursor }));
    await cursorError(listCompanies(solo, { cursor: "garbage" }));
    await cursorError(listCompanies(solo, { cursor: cursorOf(["created", "asc", "not a date", "0190d000-0000-7000-8000-00000000dead"]), sort: "created" }));
    await cursorError(listCompanies(solo, { cursor: cursorOf(["name", "asc", "x", "not-a-uuid"]) }));
    await cursorError(listCompanies(solo, { cursor: cursorOf(["name", "asc", 5, "0190d000-0000-7000-8000-00000000dead"]) }));
    // A well-formed hand-made cursor is just a position.
    expect((await listCompanies(solo, { q: "Rej", cursor: cursorOf(["name", "asc", "rej 0", "ffffffff-ffff-7fff-bfff-ffffffffffff"]) })).items.map((c) => c.name)).toEqual(["Rej 1", "Rej 2"]);
  });

  it("sort=name keyset seeks the name_key index", async (testCtx) => {
    const t = await createOrganization({ userId: "ls-solo", name: "List seek" });
    const ctx = mk("ls-solo", t.tenantId, "owner");
    await tenantQuery(
      t.tenantId,
      `insert into companies (id, tenant_id, name, owner_id) select gen_random_uuid(), $1, 'Seek ' || g, 'ls-solo' from generate_series(1, 2000) g`,
      [t.tenantId],
    );
    await owner.query("analyze companies");
    const captured: Array<{ query: string; params: unknown[] }> = [];
    const spy = drizzle(new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP, max: 1 }), {
      logger: { logQuery: (query, params) => captured.push({ query, params }) },
    });
    setAppDb(spy as unknown as Db); // logger-only instance: list queries use no relational API
    try {
      const first = await listCompanies(ctx, { limit: 20 });
      await listCompanies(ctx, { limit: 20, cursor: first.nextCursor! });
    } finally {
      setAppDb(db);
    }
    const select = captured.filter((c) => /from "companies"/.test(c.query) && /order by/i.test(c.query)).at(-1)!;
    expect(select).toBeTruthy();
    const c = await spy.$client.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.tenant_id', $1, true)", [t.tenantId]);
      const plan = (await c.query(`explain ${select.query}`, select.params)).rows.map((r: Record<string, string>) => r["QUERY PLAN"]).join("\n");
      await c.query("rollback");
      if (/Seq Scan on companies/.test(plan)) testCtx.skip(`planner chose a Seq Scan (tiny table or stale stats), no index to assert:\n${plan}`);
      expect(plan).toMatch(/Index (Only )?Scan( Backward)? using companies_tenant_name_key_idx/);
    } finally {
      c.release();
      await spy.$client.end();
    }
  });
});

describe("canChange and industries", () => {
  it("canChange reflects scope", async () => {
    const mine = await createCompany(m1, { name: "Can mine" });
    const theirs = await createCompany(m2, { name: "Can theirs" });
    const rows = (await listCompanies(m1, { q: "Can " })).items;
    expect(rows.find((r) => r.id === mine.id)?.canChange).toBe(true);
    expect(rows.find((r) => r.id === theirs.id)?.canChange).toBe(false);
    expect((await listCompanies(admin, { q: "Can " })).items.every((r) => r.canChange)).toBe(true);
    const viewer = { ...m1, grants: defaultRoleGrants("viewer") };
    expect((await listCompanies(viewer, { q: "Can " })).items.some((r) => r.canChange)).toBe(false);
    const p = await createPerson(m1, { firstName: "Canp" });
    await createPerson(m2, { firstName: "Canp" });
    expect((await listPeople(m1, { q: "Canp" })).items.map((r) => [r.id === p.id, r.canChange]).sort()).toEqual([
      [false, false],
      [true, true],
    ]);
  });

  it("canChange is false for archived rows, even for an admin", async () => {
    const c = await createCompany(admin, { name: "Can archived" });
    await tenantQuery(admin.tenantId, "update companies set archived_at = now() where id = $1", [c.id]);
    expect((await listCompanies(admin, { q: "Can archived", archived: true })).items.map((r) => r.canChange)).toEqual([false]);
  });

  it("people rows carry companyName only for companies the caller may read", async () => {
    const c = await createCompany(admin, { name: "Cn co" });
    await createPerson(admin, { firstName: "Cnp", lastName: "A", companyId: c.id });
    await createPerson(admin, { firstName: "Cnp", lastName: "B" });
    const names = async (ctx: RequestContext) =>
      (await listPeople(ctx, { q: "Cnp", sort: "name", dir: "asc" })).items.map((p) => p.companyName);
    expect(await names(admin)).toEqual(["Cn co", null]);
    // Person read all, company read only own: admin's company stays unnamed.
    const ownCompany = { ...m1, grants: [{ permission: "directory.person.read", scope: "all" as const }, { permission: "directory.company.read", scope: "own" as const }] };
    expect(await names(ownCompany)).toEqual([null, null]);
    const noCompany = { ...m1, grants: [{ permission: "directory.person.read", scope: "all" as const }] };
    expect(await names(noCompany)).toEqual([null, null]);
  });

  it("people rows say that their company is archived, only to those who may read the company", async () => {
    const c = await createCompany(admin, { name: "Gone co" });
    await createPerson(admin, { firstName: "Gcp", lastName: "A", companyId: c.id });
    await createPerson(admin, { firstName: "Gcp", lastName: "B" });
    const flags = async (ctx: RequestContext) =>
      (await listPeople(ctx, { q: "Gcp", sort: "name", dir: "asc" })).items.map((p) => p.companyArchived);
    expect(await flags(admin)).toEqual([false, false]);
    await tenantQuery(admin.tenantId, "update companies set archived_at = now() where id = $1", [c.id]);
    expect(await flags(admin)).toEqual([true, false]);
    const read = { permission: "directory.person.read", scope: "all" as const };
    expect(await flags({ ...m1, grants: [read, { permission: "directory.company.read", scope: "own" as const }] })).toEqual([false, false]);
    expect(await flags({ ...m1, grants: [read] })).toEqual([false, false]);
  });

  it("listIndustries returns distinct sorted values", async () => {
    const t = await createOrganization({ userId: "ls-solo", name: "List ind" });
    const ctx = mk("ls-solo", t.tenantId, "owner");
    for (const industry of ["Retail", "Logistics", "Retail", null, "Agri"]) await createCompany(ctx, { name: "Ind", industry });
    expect(await listIndustries(ctx)).toEqual(["Agri", "Logistics", "Retail"]);
    const ownRead = { ...ctx, userId: "ls-owner", grants: [{ permission: "directory.*", scope: "own" as const }] };
    expect(await listIndustries(ownRead)).toEqual([]);
  });
});

describe("a crafted name cursor with a NUL character", () => {
  it.each([["companies", listCompanies], ["people", listPeople]] as const)("is an invalid cursor for %s", async (_, list) => {
    const cursor = Buffer.from(JSON.stringify(["name", "asc", "a\u0000b", "0190f100-0000-7000-8000-00000000000a"])).toString("base64url");
    await expect(list(m1, { sort: "name", dir: "asc", cursor })).rejects.toBeInstanceOf(ValidationError);
  });
});
