import { fileURLToPath } from "node:url";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { appDb, auditLog, companies, people, outboxEvents, type Db } from "@orbit/db";
import { defaultRoleGrants, ForbiddenError, NotFoundError, ValidationError, ConflictError, withTenant, type RequestContext } from "@orbit/core";
import { createFieldDefinition } from "@orbit/core/custom-fields";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveCompany,
  archivePerson,
  createCompany,
  createPerson,
  getCompany,
  getPerson,
  listCompanies,
  listPeople,
  restoreCompany,
  restorePerson,
  setCompanyOwner,
  setPersonOwner,
  updateCompany,
  updatePerson,
} from "../src/service";
import { getRecordTimeline } from "../src/timeline";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext; // tenant A owner
let m1: RequestContext; // tenant A member
let m2: RequestContext; // tenant A member
let viewer: RequestContext;
let other: RequestContext; // tenant B owner

const USERS = ["dir-owner", "dir-m1", "dir-m2", "dir-viewer", "dir-other"];
const mk = (userId: string, tenantId: string, role: "owner" | "member" | "viewer", teamUserIds: string[] = []): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds,
  via: "ui",
});

async function addMember(tenantId: string, userId: string) {
  const c = await owner.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    await c.query("insert into memberships (id, tenant_id, user_id) values (gen_random_uuid(), $1, $2)", [tenantId, userId]);
    await c.query("commit");
  } finally {
    c.release();
  }
}

const auditRows = (tenantId: string, entityId: string) =>
  withTenant(tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityId, entityId)).orderBy(auditLog.createdAt));
const events = (tenantId: string, type: string) =>
  withTenant(tenantId, (tx) => tx.select().from(outboxEvents).where(and(eq(outboxEvents.type, type))));

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "dir-owner", name: "Dir A" });
  const b = await createOrganization({ userId: "dir-other", name: "Dir B" });
  for (const u of ["dir-m1", "dir-m2", "dir-viewer"]) await addMember(a.tenantId, u);
  admin = mk("dir-owner", a.tenantId, "owner");
  m1 = mk("dir-m1", a.tenantId, "member");
  m2 = mk("dir-m2", a.tenantId, "member");
  viewer = mk("dir-viewer", a.tenantId, "viewer");
  other = mk("dir-other", b.tenantId, "owner");
  // Custom fields used by the tests below must be defined (unknown keys are rejected).
  await createFieldDefinition(admin, { objectType: "company", label: "Tier", type: "text" });
  await createFieldDefinition(admin, { objectType: "company", label: "Notes", type: "long_text" });
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("companies", () => {
  it("create normalizes input, owns by caller, audits and emits", async () => {
    const c = await createCompany(m1, {
      name: "  Acme Ltd ",
      domain: "HTTPS://www.Acme.com/about?x=1",
      website: "https://acme.com",
      address: { city: "Berlin", country: "de" },
      customFields: { tier: "gold" },
    });
    expect(c).toMatchObject({ name: "Acme Ltd", domain: "acme.com", ownerId: "dir-m1", address: { city: "Berlin", country: "DE" }, customFields: { tier: "gold" } });
    const [a] = await auditRows(m1.tenantId, c.id);
    expect(a).toMatchObject({ action: "company.created", entityType: "company", actorUserId: "dir-m1" });
    expect((await events(m1.tenantId, "directory.company.created")).map((e) => e.payload)).toContainEqual({ tenantId: m1.tenantId, companyId: c.id });
  });

  it("rejects invalid input", async () => {
    await expect(createCompany(m1, { name: "  " })).rejects.toBeInstanceOf(ValidationError);
    await expect(createCompany(m1, { name: "x".repeat(201) })).rejects.toBeInstanceOf(ValidationError);
    await expect(createCompany(m1, { name: "x", domain: "not a domain" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createCompany(m1, { name: "x", address: { country: "DEU" } })).rejects.toBeInstanceOf(ValidationError);
    await expect(createCompany(m1, { name: "x", website: "javascript:alert(1)" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("update patches, bumps updated_at, audits before/after; blank clears", async () => {
    const c = await createCompany(m1, { name: "Upd", industry: "Retail" });
    const u = await updateCompany(m1, { id: c.id, name: "Upd 2", industry: "" });
    expect(u).toMatchObject({ name: "Upd 2", industry: null });
    expect(u.updatedAt.getTime()).toBeGreaterThanOrEqual(c.updatedAt.getTime());
    const rows = await auditRows(m1.tenantId, c.id);
    expect(rows.map((r) => r.action)).toEqual(["company.created", "company.updated"]);
    expect(rows[1]!.before).toMatchObject({ name: "Upd", industry: "Retail" });
    expect(rows[1]!.after).toMatchObject({ name: "Upd 2", industry: null });
    expect((await events(m1.tenantId, "directory.company.updated")).map((e) => e.payload)).toContainEqual({
      tenantId: m1.tenantId,
      companyId: c.id,
      changed: ["name", "industry"],
    });
    const [renamed] = (await getRecordTimeline(m1, { entityType: "company", entityId: c.id })).items;
    expect(renamed!.changedFields).toContain("name");
    expect(renamed!.changedFields).not.toContain("nameKey");
  });

  it("archive and restore, with conflicts; archived hidden from list unless asked", async () => {
    const c = await createCompany(m1, { name: "Arch Co" });
    await archiveCompany(m1, { id: c.id });
    await expect(archiveCompany(m1, { id: c.id })).rejects.toBeInstanceOf(ConflictError);
    await expect(updateCompany(m1, { id: c.id, name: "no" })).rejects.toBeInstanceOf(ConflictError);
    expect((await listCompanies(m1, { q: "Arch Co" })).items).toHaveLength(0);
    expect((await listCompanies(m1, { q: "Arch Co", archived: true })).items).toHaveLength(1);
    const r = await restoreCompany(m1, { id: c.id });
    expect(r.archivedAt).toBeNull();
    await expect(restoreCompany(m1, { id: c.id })).rejects.toBeInstanceOf(ConflictError);
    expect((await auditRows(m1.tenantId, c.id)).map((x) => x.action)).toEqual(["company.created", "company.archived", "company.restored"]);
    expect((await events(m1.tenantId, "directory.company.archived")).length).toBeGreaterThan(0);
    expect((await events(m1.tenantId, "directory.company.restored")).length).toBeGreaterThan(0);
  });

  it("get returns people count; unknown id is NotFound", async () => {
    const c = await createCompany(m1, { name: "Counted" });
    await createPerson(m1, { firstName: "A", companyId: c.id });
    await createPerson(m1, { firstName: "B", companyId: c.id });
    expect((await getCompany(m1, { id: c.id })).peopleCount).toBe(2);
    await expect(getCompany(m1, { id: "0190d000-0000-7000-8000-00000000dead" })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("scopes", () => {
  it("member cannot edit, archive or reassign another member's company; can read it (read scope all)", async () => {
    const c = await createCompany(m1, { name: "M1 owned" });
    await expect(updateCompany(m2, { id: c.id, name: "hijack" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveCompany(m2, { id: c.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(setCompanyOwner(m2, { id: c.id, ownerId: "dir-m2" })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getCompany(m2, { id: c.id })).name).toBe("M1 owned");
  });

  it("own read scope: other members' records are invisible (NotFound) and not listed", async () => {
    const ownRead = { ...m2, grants: [{ permission: "directory.*", scope: "own" as const }] };
    const c = await createCompany(m1, { name: "Hidden from m2" });
    const p = await createPerson(m1, { firstName: "Hidden", lastName: "Person" });
    await expect(getCompany(ownRead, { id: c.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getPerson(ownRead, { id: p.id })).rejects.toBeInstanceOf(NotFoundError);
    expect((await listCompanies(ownRead, { q: "Hidden from" })).items).toHaveLength(0);
    expect((await listPeople(ownRead, { q: "Hidden" })).items).toHaveLength(0);
    const mine = await createCompany(ownRead, { name: "Hidden from m2 but mine" });
    expect((await listCompanies(ownRead, { q: "Hidden from" })).items.map((x) => x.id)).toEqual([mine.id]);
  });

  it("team scope sees teammates' records only", async () => {
    const team = { ...m2, grants: [{ permission: "directory.*", scope: "team" as const }], teamUserIds: ["dir-m1"] };
    const c = await createCompany(m1, { name: "Team visible" });
    expect((await getCompany(team, { id: c.id })).id).toBe(c.id);
    expect((await updateCompany(team, { id: c.id, industry: "Ops" })).industry).toBe("Ops");
    const byOwner = await createCompany(admin, { name: "Team invisible" });
    await expect(getCompany(team, { id: byOwner.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("viewer can read but not write", async () => {
    const c = await createCompany(m1, { name: "Viewer reads" });
    expect((await getCompany(viewer, { id: c.id })).id).toBe(c.id);
    await expect(createCompany(viewer, { name: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateCompany(viewer, { id: c.id, name: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(archiveCompany(viewer, { id: c.id })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createPerson(viewer, { firstName: "x" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("set owner: admin to any active member; team to teammate; not to a non-member", async () => {
    const c = await createCompany(m1, { name: "Reassign" });
    const r = await setCompanyOwner(admin, { id: c.id, ownerId: "dir-m2" });
    expect(r.ownerId).toBe("dir-m2");
    expect((await auditRows(admin.tenantId, c.id)).map((x) => x.action)).toContain("company.owner_changed");
    await expect(setCompanyOwner(admin, { id: c.id, ownerId: "dir-other" })).rejects.toBeInstanceOf(ValidationError);
    const team = { ...m2, grants: [{ permission: "directory.*", scope: "team" as const }], teamUserIds: ["dir-m1"] };
    expect((await setCompanyOwner(team, { id: c.id, ownerId: "dir-m1" })).ownerId).toBe("dir-m1");
    await expect(setCompanyOwner(team, { id: c.id, ownerId: "dir-owner" })).rejects.toBeInstanceOf(ForbiddenError);
    const p = await createPerson(m1, { firstName: "Owned" });
    expect((await setPersonOwner(admin, { id: p.id, ownerId: "dir-m2" })).ownerId).toBe("dir-m2");
    await expect(setPersonOwner(m1, { id: p.id, ownerId: "dir-m1" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("people", () => {
  it("create normalizes email, links company; get returns company name", async () => {
    const c = await createCompany(m1, { name: "Linked Co" });
    const p = await createPerson(m1, { firstName: " Ann ", lastName: "Lee", email: "  Ann.Lee@Example.COM ", companyId: c.id });
    expect(p).toMatchObject({ firstName: "Ann", email: "ann.lee@example.com", companyId: c.id, ownerId: "dir-m1" });
    expect((await getPerson(m1, { id: p.id })).companyName).toBe("Linked Co");
    expect((await auditRows(m1.tenantId, p.id)).map((x) => x.action)).toEqual(["person.created"]);
    expect((await events(m1.tenantId, "directory.person.created")).map((e) => e.payload)).toContainEqual({ tenantId: m1.tenantId, personId: p.id });
    await expect(createPerson(m1, { firstName: "x", email: "nope" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("update, archive, restore", async () => {
    const p = await createPerson(m1, { firstName: "Up" });
    expect((await updatePerson(m1, { id: p.id, jobTitle: "CTO" })).jobTitle).toBe("CTO");
    expect((await archivePerson(m1, { id: p.id })).archivedAt).toBeInstanceOf(Date);
    expect((await restorePerson(m1, { id: p.id })).archivedAt).toBeNull();
    expect((await auditRows(m1.tenantId, p.id)).map((x) => x.action)).toEqual(["person.created", "person.updated", "person.archived", "person.restored"]);
    await expect(updatePerson(m2, { id: p.id, jobTitle: "x" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects a company id from another tenant on create and update", async () => {
    const foreign = await createCompany(other, { name: "Foreign" });
    await expect(createPerson(m1, { firstName: "X", companyId: foreign.id })).rejects.toBeInstanceOf(ValidationError);
    const p = await createPerson(m1, { firstName: "Y" });
    await expect(updatePerson(m1, { id: p.id, companyId: foreign.id })).rejects.toBeInstanceOf(ValidationError);
  });

  it("lists by company and searches name/email", async () => {
    const c = await createCompany(m1, { name: "Roster" });
    await createPerson(m1, { firstName: "Zed", lastName: "Roster", email: "zed@roster.io", companyId: c.id });
    await createPerson(m1, { firstName: "Amy", lastName: "Roster", companyId: c.id });
    expect((await listPeople(m1, { company: c.id })).items.map((p) => p.firstName)).toEqual(["Amy", "Zed"]);
    expect((await listPeople(m1, { q: "zed@roster" })).items.map((p) => p.firstName)).toEqual(["Zed"]);
    expect((await listPeople(m1, { q: "amy roster" })).items.map((p) => p.firstName)).toEqual(["Amy"]);
  });
});

describe("isolation and listing", () => {
  it("other tenant cannot see, get or modify", async () => {
    const c = await createCompany(m1, { name: "Tenant A only" });
    const p = await createPerson(m1, { firstName: "Tenant A person" });
    await expect(getCompany(other, { id: c.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(getPerson(other, { id: p.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateCompany(other, { id: c.id, name: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archivePerson(other, { id: p.id })).rejects.toBeInstanceOf(NotFoundError);
    expect((await listCompanies(other, { q: "Tenant A" })).items).toHaveLength(0);
  });

  it("search escapes % and _", async () => {
    await createCompany(admin, { name: "Esc 100% Co" });
    await createCompany(admin, { name: "Esc 100 Co" });
    await createCompany(admin, { name: "Esc a_b" });
    await createCompany(admin, { name: "Esc axb" });
    expect((await listCompanies(admin, { q: "100%" })).items.map((c) => c.name)).toEqual(["Esc 100% Co"]);
    expect((await listCompanies(admin, { q: "a_b" })).items.map((c) => c.name)).toEqual(["Esc a_b"]);
    expect((await listCompanies(admin, { q: "\\" })).items).toEqual([]);
  });

  it("cursor pagination is stable with duplicate names and concurrent inserts", async () => {
    const ids = new Set<string>();
    for (let i = 0; i < 7; i++) ids.add((await createCompany(other, { name: i % 2 ? "Page dup" : `Page ${i}` })).id);
    const seen: string[] = [];
    let cursor: string | undefined;
    let first = true;
    do {
      const page = await listCompanies(other, { q: "Page", limit: 3, cursor });
      seen.push(...page.items.map((c) => c.id));
      if (first) await createCompany(other, { name: "Page 0 inserted before cursor" }); // sorts before page 2: must not shift it
      first = false;
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.filter((id) => ids.has(id))).toHaveLength(7);
    await expect(listCompanies(other, { cursor: "garbage" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("people cursor pagination walks all rows once", async () => {
    for (let i = 0; i < 5; i++) await createPerson(other, { firstName: "Pager", lastName: i % 2 ? null : `L${i}` });
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listPeople(other, { q: "Pager", limit: 2, cursor });
      seen.push(...page.items.map((p) => p.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(new Set(seen).size).toBe(5);
    expect(seen).toHaveLength(5);
  });
});

describe("security review fixes", () => {
  const g = (...perms: Array<[string, "own" | "team" | "all"]>) => perms.map(([permission, scope]) => ({ permission, scope }));

  it("peopleCount respects person read permission and scope", async () => {
    const c = await createCompany(m1, { name: "Scoped count" });
    await createPerson(m1, { firstName: "Mine", companyId: c.id });
    await createPerson(admin, { firstName: "Not mine", companyId: c.id });
    const companyOnly = { ...m1, grants: g(["directory.company.read", "all"]) };
    expect((await getCompany(companyOnly, { id: c.id })).peopleCount).toBeNull();
    const ownPeople = { ...m1, grants: g(["directory.company.read", "all"], ["directory.person.read", "own"]) };
    expect((await getCompany(ownPeople, { id: c.id })).peopleCount).toBe(1);
    expect((await getCompany(admin, { id: c.id })).peopleCount).toBe(2);
  });

  it("companyName is null without company read permission or when the company is out of scope", async () => {
    const c = await createCompany(admin, { name: "Named Co" });
    const p = await createPerson(admin, { firstName: "Named", companyId: c.id });
    const personOnly = { ...m1, grants: g(["directory.person.read", "all"]) };
    expect((await getPerson(personOnly, { id: p.id })).companyName).toBeNull();
    const ownCompanies = { ...m1, grants: g(["directory.person.read", "all"], ["directory.company.read", "own"]) };
    expect((await getPerson(ownCompanies, { id: p.id })).companyName).toBeNull();
    expect((await getPerson(admin, { id: p.id })).companyName).toBe("Named Co");
  });

  it("linking a person requires the company to be in the caller's company read scope", async () => {
    const ownRole = { ...m2, grants: g(["directory.*", "own"]) };
    const foreignToCaller = await createCompany(m1, { name: "Not linkable" });
    await expect(createPerson(ownRole, { firstName: "X", companyId: foreignToCaller.id })).rejects.toBeInstanceOf(ValidationError);
    const p = await createPerson(ownRole, { firstName: "Y" });
    await expect(updatePerson(ownRole, { id: p.id, companyId: foreignToCaller.id })).rejects.toBeInstanceOf(ValidationError);
    const mine = await createCompany(ownRole, { name: "Linkable" });
    expect((await updatePerson(ownRole, { id: p.id, companyId: mine.id })).companyId).toBe(mine.id);
  });

  it("customFields is limited to 16 KiB of JSON", async () => {
    const big = { notes: "x".repeat(16_384) };
    await expect(createCompany(m1, { name: "Big", customFields: big })).rejects.toThrow(/16384/);
    await expect(createPerson(m1, { firstName: "Big", customFields: big })).rejects.toBeInstanceOf(ValidationError);
    expect((await createCompany(m1, { name: "Small", customFields: { notes: "x".repeat(100) } })).customFields).toEqual({ notes: "x".repeat(100) });
  });
});

it("customFields that JSON cannot encode fail validation instead of throwing", async () => {
  await expect(createCompany(m1, { name: "Bigint", customFields: { n: 1n } })).rejects.toBeInstanceOf(ValidationError);
});

it("name_key is generated for companies and people", async () => {
  const c = await createCompany(m1, { name: "ÄCME Ltd" });
  const p = await createPerson(m1, { firstName: "Zed" });
  const [co, po] = await withTenant(m1.tenantId, async (tx) => [
    await tx.select({ k: companies.nameKey }).from(companies).where(eq(companies.id, c.id)),
    await tx.select({ k: people.nameKey }).from(people).where(eq(people.id, p.id)),
  ]);
  expect(co[0]?.k).toBe("äcme ltd");
  expect(po[0]?.k).toBe(" zed");
});
