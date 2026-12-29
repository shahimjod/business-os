import { fileURLToPath } from "node:url";
import pg from "pg";
import { and, count, eq, sql } from "drizzle-orm";
import { appDb, auditLog, companies, outboxEvents, people, type Db } from "@orbit/db";
import { defaultRoleGrants, ForbiddenError, lockUsage, UsageBusyError, UsageLimitError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { createFieldDefinition } from "@orbit/core/custom-fields";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveCompany,
  createCompany,
  createPerson,
  importCompanies,
  importPeople,
  listCompanies,
  listPeople,
  previewImport,
  recordCompanyExport,
  recordPersonExport,
} from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext; // tenant A owner
let m1: RequestContext; // tenant A member
let m2: RequestContext; // tenant A member
let viewer: RequestContext;
let other: RequestContext; // tenant B owner
let requiredAdmin: RequestContext; // tenant C owner with a required company custom field

const USERS = ["imp-owner", "imp-m1", "imp-m2", "imp-viewer", "imp-other", "imp-required"];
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
const companyCount = (tenantId: string) =>
  withTenant(tenantId, async (tx) => (await tx.select({ n: count() }).from(companies)).at(0)!.n);
const personCount = (tenantId: string) =>
  withTenant(tenantId, async (tx) => (await tx.select({ n: count() }).from(people)).at(0)!.n);

const companyView = { q: "acme", owner: "any" as const, created: "any" as const, archived: false, sort: "name" as const, dir: "asc" as const };
const personView = { q: "people", owner: "any" as const, created: "any" as const, archived: false, sort: "name" as const, dir: "asc" as const };

/** Paths of the ValidationError the promise rejects with. */
const errPaths = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  return (e as ValidationError).issues.map((i) => i.path.join("."));
};

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "imp-owner", name: "Imp A" });
  const b = await createOrganization({ userId: "imp-other", name: "Imp B" });
  const c = await createOrganization({ userId: "imp-required", name: "Imp C" });
  for (const u of ["imp-m1", "imp-m2", "imp-viewer"]) await addMember(a.tenantId, u);
  admin = mk("imp-owner", a.tenantId, "owner");
  m1 = mk("imp-m1", a.tenantId, "member");
  m2 = mk("imp-m2", a.tenantId, "member");
  viewer = mk("imp-viewer", a.tenantId, "viewer");
  other = mk("imp-other", b.tenantId, "owner");
  requiredAdmin = mk("imp-required", c.tenantId, "owner");
  await createFieldDefinition(requiredAdmin, { objectType: "company", label: "Import Code", type: "text", required: true });
  await createFieldDefinition(requiredAdmin, { objectType: "person", label: "Import Person Code", type: "text", required: true });
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("Directory CSV import", () => {
  it("importCompanies creates rows owned by the caller with one audit row and one outbox event each", async () => {
    const r = await importCompanies(m1, {
      rows: [
        { name: "ImpCreate One", domain: "imp-create-one.example", row: 2 },
        { name: "ImpCreate Two", row: 3 },
        { name: "ImpCreate Three", industry: "Retail", row: 4 },
      ],
    });
    expect(r).toEqual({ created: 3, duplicateRows: [], unlinkedRows: [] });
    const created = (await listCompanies(admin, { q: "ImpCreate" })).items;
    expect(created).toHaveLength(3);
    expect(created.every((c) => c.ownerId === "imp-m1")).toBe(true);
    const createdEvents = await events(m1.tenantId, "directory.company.created");
    for (const c of created) {
      const rows = await auditRows(m1.tenantId, c.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "company.created", entityType: "company", entityId: c.id, actorUserId: "imp-m1" });
      expect(createdEvents.filter((e) => (e.payload as { companyId?: string }).companyId === c.id)).toHaveLength(1);
    }
  });

  it("a chunk import writes exactly one audit row per record (no missing, no duplicates)", async () => {
    const n = 40;
    const actions = () =>
      withTenant(admin.tenantId, (tx) =>
        tx.select({ action: auditLog.action, entityType: auditLog.entityType, entityId: auditLog.entityId }).from(auditLog),
      );
    const cr = await importCompanies(admin, { rows: Array.from({ length: n }, (_, i) => ({ name: `AuditBatch Co ${i}`, row: i + 2 })) });
    const pr = await importPeople(admin, {
      rows: Array.from({ length: n }, (_, i) => ({ firstName: `AuditBatch${i}`, lastName: "P", email: `audit-batch-${i}@example.com`, row: i + 2 })),
    });
    expect([cr.created, pr.created]).toEqual([n, n]);
    const cos = (await listCompanies(admin, { q: "AuditBatch Co" })).items.map((c) => c.id);
    const ppl = (await listPeople(admin, { q: "AuditBatch" })).items.map((p) => p.id);
    expect(cos).toHaveLength(n);
    expect(ppl).toHaveLength(n);
    const all = await actions();
    const added = all.filter((r) => [...cos, ...ppl].includes(r.entityId));
    for (const [action, entityType, ids] of [
      ["company.created", "company", cos],
      ["person.created", "person", ppl],
    ] as const) {
      const rows = added.filter((r) => r.action === action);
      expect(rows).toHaveLength(n);
      expect(rows.every((r) => r.entityType === entityType)).toBe(true);
      expect(new Set(rows.map((r) => r.entityId))).toEqual(new Set(ids));
    }
    expect(added).toHaveLength(2 * n);
  });

  it("domain already on a readable company is a duplicate, not created", async () => {
    await createCompany(m1, { name: "Taken Existing", domain: "taken.example" });
    const r = await importCompanies(admin, {
      rows: [
        { name: "Dup Attempt", domain: "https://www.taken.example/x", row: 2 },
        { name: "Fresh Import", domain: "fresh-import.example", row: 3 },
      ],
    });
    expect(r).toEqual({ created: 1, duplicateRows: [2], unlinkedRows: [] });
    expect((await listCompanies(admin, { q: "Dup Attempt" })).items).toHaveLength(0);
    expect((await listCompanies(admin, { q: "Fresh Import" })).items).toHaveLength(1);
  });

  it("domain only on a company the member cannot read is created (no existence oracle)", async () => {
    await createCompany(m2, { name: "Hidden From M1", domain: "hidden-from-m1.example" });
    const ownRead = { ...m1, grants: [{ permission: "directory.*", scope: "own" as const }] };
    const r = await importCompanies(ownRead, { rows: [{ name: "Not A Dup", domain: "hidden-from-m1.example", row: 2 }] });
    expect(r).toEqual({ created: 1, duplicateRows: [], unlinkedRows: [] });
    const items = (await listCompanies(ownRead, { q: "Not A Dup" })).items;
    expect(items).toHaveLength(1);
    expect(items[0]!.ownerId).toBe("imp-m1");
  });

  it("in-chunk duplicate domains: first created, later rows reported", async () => {
    const r = await importCompanies(admin, {
      rows: [
        { name: "InChunk First", domain: "in-chunk.example", row: 2 },
        { name: "InChunk Second", domain: "https://www.in-chunk.example/", row: 3 },
      ],
    });
    expect(r).toEqual({ created: 1, duplicateRows: [3], unlinkedRows: [] });
    expect((await listCompanies(admin, { q: "InChunk" })).items).toHaveLength(1);
  });

  it("1001 rows raise ValidationError on rows; nothing written", async () => {
    const before = await companyCount(admin.tenantId);
    const rows = Array.from({ length: 1001 }, (_, i) => ({ name: `TooMany ${i}`, row: i + 2 }));
    const paths = await errPaths(importCompanies(admin, { rows }));
    expect(paths).toContain("rows");
    expect(await companyCount(admin.tenantId)).toBe(before);
  });

  it("a tampered invalid row raises ValidationError; nothing written", async () => {
    const before = await companyCount(admin.tenantId);
    const paths = await errPaths(
      importCompanies(admin, {
        rows: [
          { name: "Tampered Valid", row: 2 },
          { name: "Tampered Bad", domain: "not a domain", row: 3 },
        ],
      }),
    );
    expect(paths).toContain("rows.1.domain");
    expect(await companyCount(admin.tenantId)).toBe(before);
  });

  it("viewer raises ForbiddenError", async () => {
    await expect(importCompanies(viewer, { rows: [{ name: "Viewer Import", row: 2 }] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(importPeople(viewer, { rows: [{ firstName: "Viewer Import", row: 2 }] })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("required company custom field raises ValidationError on customFields; nothing written", async () => {
    const before = await companyCount(requiredAdmin.tenantId);
    const paths = await errPaths(importCompanies(requiredAdmin, { rows: [{ name: "Blocked By Custom Field", row: 2 }] }));
    expect(paths.some((p) => p.startsWith("customFields"))).toBe(true);
    expect(await companyCount(requiredAdmin.tenantId)).toBe(before);
  });

  it("importPeople dedupes by email case-insensitively", async () => {
    await createPerson(admin, { firstName: "Existing Case", email: "imp-case@x.com" });
    const r = await importPeople(admin, {
      rows: [{ firstName: "Case Duplicate", email: "  IMP-CASE@X.COM ", row: 2 }],
    });
    expect(r).toEqual({ created: 0, duplicateRows: [2], unlinkedRows: [] });
    expect((await listPeople(admin, { q: "Case Duplicate" })).items).toHaveLength(0);
  });

  it("importPeople links companyDomain to a readable active company; unknown or unreadable domain -> unlinkedRows, company_id null", async () => {
    const target = await createCompany(m1, { name: "LinkTest Target", domain: "link-target.example" });
    const archived = await createCompany(m1, { name: "LinkTest Archived", domain: "archived-link.example" });
    await archiveCompany(m1, { id: archived.id });
    await createCompany(m2, { name: "LinkTest Hidden", domain: "unreadable-link.example" });
    const ownRead = { ...m1, grants: [{ permission: "directory.*", scope: "own" as const }] };
    const r = await importPeople(ownRead, {
      rows: [
        { firstName: "LinkTest Ann", companyDomain: "link-target.example", row: 2 },
        { firstName: "LinkTest Bob", companyDomain: "missing-link.example", row: 3 },
        { firstName: "LinkTest Cat", companyDomain: "archived-link.example", row: 4 },
        { firstName: "LinkTest Dan", companyDomain: "unreadable-link.example", row: 5 },
      ],
    });
    expect(r).toEqual({ created: 4, duplicateRows: [], unlinkedRows: [3, 4, 5] });
    const items = (await listPeople(ownRead, { q: "LinkTest" })).items;
    const byName = new Map(items.map((p) => [p.firstName, p]));
    expect(byName.get("LinkTest Ann")?.companyId).toBe(target.id);
    expect(byName.get("LinkTest Bob")?.companyId).toBeNull();
    expect(byName.get("LinkTest Cat")?.companyId).toBeNull();
    expect(byName.get("LinkTest Dan")?.companyId).toBeNull();
  });

  it("cross-tenant: a domain in tenant B is never a duplicate or link in tenant A", async () => {
    await createCompany(other, { name: "Cross Tenant B", domain: "cross-tenant.example" });
    const person = await importPeople(admin, {
      rows: [{ firstName: "Cross Tenant Person", companyDomain: "cross-tenant.example", row: 2 }],
    });
    expect(person).toEqual({ created: 1, duplicateRows: [], unlinkedRows: [2] });
    const created = (await listPeople(admin, { q: "Cross Tenant Person" })).items;
    expect(created).toHaveLength(1);
    expect(created[0]!.companyId).toBeNull();
    const imported = await importCompanies(admin, {
      rows: [{ name: "Cross Tenant A", domain: "cross-tenant.example", row: 2 }],
    });
    expect(imported).toEqual({ created: 1, duplicateRows: [], unlinkedRows: [] });
  });

  it("recordCompanyExport writes one company.exported audit row with count", async () => {
    await recordCompanyExport(admin, { count: 7, view: companyView });
    const rows = await withTenant(admin.tenantId, (tx) =>
      tx
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.entityId, admin.tenantId), eq(auditLog.action, "company.exported"))),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "company.exported",
      entityType: "tenant",
      entityId: admin.tenantId,
      actorUserId: "imp-owner",
      after: { count: 7, view: expect.objectContaining({ q: "acme" }) },
    });
  });

  it("recordPersonExport writes one person.exported audit row with count", async () => {
    await recordPersonExport(admin, { count: 3, view: personView });
    const rows = await withTenant(admin.tenantId, (tx) =>
      tx
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.entityId, admin.tenantId), eq(auditLog.action, "person.exported"))),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "person.exported",
      entityType: "tenant",
      entityId: admin.tenantId,
      actorUserId: "imp-owner",
      after: { count: 3, view: expect.objectContaining({ q: "people" }) },
    });
  });

  it("export audit mutations require read and validate count/view", async () => {
    const noRead = { ...m1, grants: [] };
    await expect(recordCompanyExport(noRead, { count: 1, view: companyView })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordPersonExport(noRead, { count: 1, view: personView })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordCompanyExport(admin, { count: -1, view: companyView })).rejects.toBeInstanceOf(ValidationError);
    await expect(recordCompanyExport(admin, { count: 10001, view: companyView })).rejects.toBeInstanceOf(ValidationError);
    await expect(recordCompanyExport(admin, { count: 1.5, view: companyView })).rejects.toBeInstanceOf(ValidationError);
    await expect(recordPersonExport(admin, { count: 1, view: { ...personView, sort: "bogus" } } as never)).rejects.toBeInstanceOf(ValidationError);
  });

  it("unknown keys in a row or at the top level raise ValidationError; nothing written", async () => {
    const cBefore = await companyCount(admin.tenantId);
    const pBefore = await personCount(admin.tenantId);
    const rowIssue = await importCompanies(admin, {
      rows: [{ name: "Unknown Key Company", row: 2, ownerId: "imp-m2" }],
    } as never).then(
      () => null,
      (e: unknown) => e,
    );
    expect(rowIssue).toBeInstanceOf(ValidationError);
    expect(
      (rowIssue as ValidationError).issues.some((i) => i.code === "unrecognized_keys" && i.path.join(".") === "rows.0"),
    ).toBe(true);
    const topIssue = await importCompanies(admin, {
      rows: [{ name: "Unknown Top Company", row: 2 }],
      tenantId: other.tenantId,
    } as never).then(
      () => null,
      (e: unknown) => e,
    );
    expect(topIssue).toBeInstanceOf(ValidationError);
    expect((topIssue as ValidationError).issues.some((i) => i.code === "unrecognized_keys")).toBe(true);
    const personIssue = await importPeople(admin, {
      rows: [{ firstName: "Unknown Key Person", row: 2, companyId: "00000000-0000-0000-0000-000000000000" }],
    } as never).then(
      () => null,
      (e: unknown) => e,
    );
    expect(personIssue).toBeInstanceOf(ValidationError);
    expect(
      (personIssue as ValidationError).issues.some((i) => i.code === "unrecognized_keys" && i.path.join(".") === "rows.0"),
    ).toBe(true);
    expect(await companyCount(admin.tenantId)).toBe(cBefore);
    expect(await personCount(admin.tenantId)).toBe(pBefore);
  });

  it("a duplicate-only chunk writes no audit row and no outbox event", async () => {
    await createCompany(m1, { name: "DupOnly Existing", domain: "dup-only.example" });
    const eventsBefore = (await events(admin.tenantId, "directory.company.created")).length;
    const auditBefore = (await withTenant(admin.tenantId, (tx) => tx.select({ n: count() }).from(auditLog)))[0]!.n;
    const r = await importCompanies(admin, { rows: [{ name: "DupOnly Skipped", domain: "dup-only.example", row: 2 }] });
    expect(r).toEqual({ created: 0, duplicateRows: [2], unlinkedRows: [] });
    expect((await events(admin.tenantId, "directory.company.created")).length).toBe(eventsBefore);
    expect((await withTenant(admin.tenantId, (tx) => tx.select({ n: count() }).from(auditLog)))[0]!.n).toBe(auditBefore);
    expect((await listCompanies(admin, { q: "DupOnly Skipped" })).items).toHaveLength(0);
  });

  it("importPeople: an email only on a person the member cannot read is created (no existence oracle)", async () => {
    await createPerson(m2, { firstName: "Hidden Email", email: "hidden-email@x.com" });
    const ownRead = { ...m1, grants: [{ permission: "directory.*", scope: "own" as const }] };
    const r = await importPeople(ownRead, { rows: [{ firstName: "Not A Dup Person", email: "hidden-email@x.com", row: 2 }] });
    expect(r).toEqual({ created: 1, duplicateRows: [], unlinkedRows: [] });
    const items = (await listPeople(ownRead, { q: "Not A Dup Person" })).items;
    expect(items).toHaveLength(1);
    expect(items[0]!.ownerId).toBe("imp-m1");
  });

  it("a create-only caller without read grants imports rows with no dedupe or link signal", async () => {
    await createCompany(m2, { name: "NoRead Hidden", domain: "no-read-hidden.example" });
    const createOnly = {
      ...m1,
      grants: [
        { permission: "directory.company.create", scope: "own" as const },
        { permission: "directory.person.create", scope: "own" as const },
      ],
    };
    const c = await importCompanies(createOnly, {
      rows: [{ name: "NoRead Company", domain: "no-read-hidden.example", row: 2 }],
    });
    expect(c).toEqual({ created: 1, duplicateRows: [], unlinkedRows: [] });
    const p = await importPeople(createOnly, {
      rows: [{ firstName: "NoRead Person", companyDomain: "no-read-hidden.example", row: 2 }],
    });
    expect(p).toEqual({ created: 1, duplicateRows: [], unlinkedRows: [2] });
    expect((await listPeople(admin, { q: "NoRead Person" })).items[0]?.companyId).toBeNull();
  });

  it("in-chunk duplicate emails: first created, later rows reported", async () => {
    const r = await importPeople(admin, {
      rows: [
        { firstName: "Email First", email: "In-Chunk.Email@X.com", row: 2 },
        { firstName: "Email Second", email: "in-chunk.email@x.com", row: 3 },
      ],
    });
    expect(r).toEqual({ created: 1, duplicateRows: [3], unlinkedRows: [] });
    expect((await listPeople(admin, { q: "Email First" })).items).toHaveLength(1);
  });

  it("required person custom field raises ValidationError on customFields; nothing written", async () => {
    const before = await personCount(requiredAdmin.tenantId);
    const paths = await errPaths(importPeople(requiredAdmin, { rows: [{ firstName: "Blocked By Person Custom Field", row: 2 }] }));
    expect(paths.some((p) => p.startsWith("customFields"))).toBe(true);
    expect(await personCount(requiredAdmin.tenantId)).toBe(before);
  });
});

describe("people import links by company name", () => {
  const linkedTo = async (firstNames: string[]) => {
    const rows = await withTenant(admin.tenantId, (tx) => tx.select({ n: people.firstName, c: people.companyId }).from(people));
    return Object.fromEntries(rows.filter((r) => firstNames.includes(r.n)).map((r) => [r.n, r.c]));
  };

  it("links the one active company the caller may read, ignoring case and spaces; a domain wins", async () => {
    const mine = await createCompany(m1, { name: "ByName   Solo" });
    const byDomain = await createCompany(m1, { name: "ByName Domain Co", domain: "by-name-domain.example" });
    const shared = await createCompany(m1, { name: "ByName Shared" });
    await createCompany(m2, { name: "byname shared" });
    await createCompany(m2, { name: "ByName Hidden" });
    await createCompany(m1, { name: "ByName Twice" });
    await createCompany(m1, { name: "byname twice" });
    const ownRead = { ...m1, grants: [{ permission: "directory.*", scope: "own" as const }] };
    const gone = await createCompany(m1, { name: "ByName Gone" });
    await archiveCompany(m1, { id: gone.id });

    const r = await importPeople(ownRead, {
      rows: [
        { firstName: "BnSolo", companyName: " byname \u00a0 SOLO ", row: 2 },
        { firstName: "BnDomain", companyName: "ByName Solo", companyDomain: "by-name-domain.example", row: 3 },
        { firstName: "BnBadDomain", companyName: "ByName Solo", companyDomain: "nothing-here.example", row: 4 },
        { firstName: "BnShared", companyName: "ByName Shared", row: 5 },
        { firstName: "BnHidden", companyName: "ByName Hidden", row: 7 },
        { firstName: "BnTwice", companyName: "ByName Twice", row: 8 },
        { firstName: "BnGone", companyName: "ByName Gone", row: 9 },
        { firstName: "BnNone", companyName: "ByName Nobody", row: 10 },
        { firstName: "BnBlank", row: 11 },
      ],
    });
    // A company the caller cannot read is reported exactly like one that does not exist.
    expect(r).toEqual({ created: 9, duplicateRows: [], unlinkedRows: [4, 7, 8, 9, 10] });
    expect(await linkedTo(["BnSolo", "BnDomain", "BnBadDomain", "BnShared", "BnHidden", "BnTwice"])).toEqual({
      BnSolo: mine.id,
      BnDomain: byDomain.id,
      BnBadDomain: null,
      BnShared: shared.id,
      BnHidden: null,
      BnTwice: null,
    });
  });
});

describe("import check (read only)", () => {
  const ownRead = () => ({ ...m1, grants: [{ permission: "directory.*", scope: "own" as const }] });
  const writes = () =>
    withTenant(admin.tenantId, async (tx) => [
      (await tx.select({ n: count() }).from(auditLog))[0]!.n,
      (await tx.select({ n: count() }).from(outboxEvents))[0]!.n,
      (await tx.select({ n: count() }).from(companies))[0]!.n,
      (await tx.select({ n: count() }).from(people))[0]!.n,
    ]);

  it("companies: counts readable domain matches, and name matches of rows without a domain", async () => {
    await createCompany(m1, { name: "Check Mine", domain: "check-mine.example" });
    await createCompany(m1, { name: "Check   Named" });
    await createCompany(m2, { name: "Check Theirs", domain: "check-theirs.example" });
    const before = await writes();
    const r = await previewImport(ownRead(), "companies", [
      { name: "Anything", domain: "check-mine.example", row: 2 },
      { name: "check named", row: 3 },
      { name: "Check Theirs", domain: "check-theirs.example", row: 4 },
      { name: "Check Theirs", row: 6 },
      { name: "Check Mine", domain: "check-new.example", row: 7 },
    ]);
    const nameKeys = [{ row: 3, key: "check named" }, { row: 6, key: "check theirs" }];
    expect(r).toEqual({ existingRows: [2], nameExistsRows: [3], unlinkedRows: [], nameKeys });
    expect(await writes()).toEqual(before);
  });

  it("people: counts readable email matches and the rows that will not be linked, as the import does", async () => {
    await createCompany(m1, { name: "Check Employer" });
    await createCompany(m2, { name: "Check Secret Employer" });
    await createPerson(m1, { firstName: "Old", email: "check-old@x.example" });
    await createPerson(m2, { firstName: "Other", email: "check-other@x.example" });
    const rows = [
      { firstName: "Ck1", email: "check-old@x.example", companyName: "Check Nobody", row: 2 },
      { firstName: "Ck2", email: "check-other@x.example", companyName: "check employer", row: 3 },
      { firstName: "Ck3", companyName: "Check Secret Employer", row: 4 },
    ];
    const before = await writes();
    expect(await previewImport(ownRead(), "people", rows)).toEqual({ existingRows: [2], nameExistsRows: [], unlinkedRows: [4], nameKeys: [] });
    expect(await writes()).toEqual(before);
    expect(await importPeople(ownRead(), { rows })).toEqual({ created: 2, duplicateRows: [2], unlinkedRows: [4] });
  });

  it("needs the import permission and refuses unknown keys", async () => {
    await expect(previewImport(viewer, "companies", [{ name: "X", row: 2 }])).rejects.toBeInstanceOf(ForbiddenError);
    expect(await errPaths(previewImport(admin, "companies", [{ name: "X", row: 2, ownerId: "x" }]))).toContain("rows.0");
  });
});

describe("company names are lower-cased by the database on both sides", () => {
  const names = ["\u0130stanbul G\u0131da", "\u0391\u0393\u039f\u03a1\u0391 \u03a3\u039f\u03a6\u039f\u03a3", "Narrow\u202fSpace\u00a0Trading"];

  it("links and warns for dotted capital I, final capital sigma and special spaces", async () => {
    const ids = [];
    for (const name of names) ids.push((await createCompany(admin, { name })).id);
    const sent = [names[0]!, names[1]!, "narrow space trading"];
    const rows = sent.map((companyName, i) => ({ firstName: `Lc${i}`, companyName, row: i + 2 }));
    expect((await previewImport(admin, "people", rows)).unlinkedRows).toEqual([]);
    expect((await previewImport(admin, "companies", sent.map((name, i) => ({ name, row: i + 2 })))).nameExistsRows).toEqual([2, 3, 4]);
    expect((await importPeople(admin, { rows })).unlinkedRows).toEqual([]);
    const linked = await withTenant(admin.tenantId, (tx) => tx.select({ n: people.firstName, c: people.companyId }).from(people));
    expect(sent.map((_, i) => linked.find((p) => p.n === `Lc${i}`)?.c)).toEqual(ids);
  });

  it("gives names of one file the same form that it compares with existing records", async () => {
    // JavaScript would keep these two apart: it lower-cases the last capital sigma differently.
    const sent = ["\u03a3\u039f\u03a6\u039f\u03a3", "\u03c3\u03bf\u03c6\u03bf\u03c3"];
    const { nameKeys } = await previewImport(admin, "companies", sent.map((name, i) => ({ name, row: i + 2 })));
    expect(new Set(nameKeys.map((n) => n.key)).size).toBe(1);
  });
});

describe("import check with required custom fields", () => {
  it("refuses like the import does, for both kinds", async () => {
    expect(await errPaths(previewImport(requiredAdmin, "companies", [{ name: "X", row: 2 }]))).toContain("customFields.import_code");
    expect((await errPaths(previewImport(requiredAdmin, "people", [{ firstName: "X", row: 2 }])))[0]).toMatch(/^customFields\./);
  });
});

describe("import row limit", () => {
  const LIMIT = 50_000;
  const rows = (n: number, tag: string) => Array.from({ length: n }, (_, i) => ({ row: i + 2, name: `Limit ${tag} ${i}` }));
  const counter = (c: RequestContext) => sql`user_id = ${c.userId} and action = 'directory.import'`;
  const setUsed = (c: RequestContext, used: number) =>
    withTenant(c.tenantId, (tx) =>
      tx.execute(sql`insert into usage_counters (tenant_id, user_id, action, window_start, used) values (${c.tenantId}, ${c.userId}, 'directory.import', now(), ${used})
        on conflict (tenant_id, user_id, action) do update set window_start = excluded.window_start, used = excluded.used`),
    );
  const used = (c: RequestContext) =>
    withTenant(c.tenantId, async (tx) => ((await tx.execute(sql`select used from usage_counters where ${counter(c)}`)).rows[0] as { used: number } | undefined)?.used ?? 0);

  it("counts the rows of companies and people together, and refuses a chunk that would pass the limit", async () => {
    await setUsed(m1, LIMIT - 3);
    await importCompanies(m1, { rows: rows(2, "a") });
    expect(await used(m1)).toBe(LIMIT - 1);
    const before = await companyCount(m1.tenantId);
    await expect(importCompanies(m1, { rows: rows(2, "b") })).rejects.toBeInstanceOf(UsageLimitError);
    await expect(importPeople(m1, { rows: [{ row: 2, firstName: "A" }, { row: 3, firstName: "B" }] })).rejects.toBeInstanceOf(UsageLimitError);
    expect(await companyCount(m1.tenantId)).toBe(before);
    expect(await used(m1)).toBe(LIMIT - 1);
    await importPeople(m1, { rows: [{ row: 2, firstName: "Last" }] });
    expect(await used(m1)).toBe(LIMIT);
  });

  it("checking a file uses nothing", async () => {
    await setUsed(m1, LIMIT);
    await previewImport(m1, "companies", rows(3, "preview"));
    await previewImport(m1, "people", [{ row: 2, firstName: "A" }]);
    expect(await used(m1)).toBe(LIMIT);
  });

  it("a failed chunk uses nothing", async () => {
    await expect(importCompanies(requiredAdmin, { rows: rows(5, "failed") })).rejects.toBeInstanceOf(ValidationError);
    await expect(importCompanies(viewer, { rows: rows(5, "viewer") })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await used(requiredAdmin)).toBe(0);
    expect(await used(viewer)).toBe(0);
  });

  it("refuses a second chunk of the same user while one runs, and no one else's", async () => {
    await setUsed(m1, 0);
    await withTenant(m1.tenantId, async (tx) => {
      await lockUsage(tx, m1, "directory.import");
      await expect(importCompanies(m1, { rows: rows(1, "busy") })).rejects.toBeInstanceOf(UsageBusyError);
      await expect(importPeople(m1, { rows: [{ row: 2, firstName: "Busy" }] })).rejects.toBeInstanceOf(UsageBusyError);
      await importCompanies(m2, { rows: rows(1, "m2") });
    });
    expect(await used(m1)).toBe(0);
  });

  it("parallel chunks cannot pass the limit together", async () => {
    await setUsed(m1, LIMIT - 10);
    const results = await Promise.allSettled(Array.from({ length: 4 }, (_, i) => importCompanies(m1, { rows: rows(6, `par${i}`) })));
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await used(m1)).toBe(LIMIT - 4);
  });

  describe("a part of a file sent again within the hour", () => {
    const sent = (tag: string) => [
      { row: 2, name: `Again ${tag} One` },
      { row: 3, name: `Again ${tag} Two` },
    ];
    const skipped = { created: 0, duplicateRows: [2, 3], unlinkedRows: [] };
    const named = async (tag: string, c: RequestContext = admin) => (await listCompanies(c, { q: `Again ${tag} ` })).items.length;

    it("two tabs save the file once, for companies and for people without email", async () => {
      await setUsed(m1, 0);
      const parts = [sent("TabA"), sent("TabB").map((r) => ({ ...r, row: r.row + 2 }))];
      // Tab two gets in between the chunks of tab one: A1, A1, B1, B1.
      for (const rows of parts) {
        expect((await importCompanies(m1, { rows })).created).toBe(2);
        expect(await importCompanies(m1, { rows })).toEqual({ created: 0, duplicateRows: rows.map((r) => r.row), unlinkedRows: [] });
      }
      expect([await named("TabA"), await named("TabB")]).toEqual([2, 2]);

      const rows = [{ row: 3, firstName: "AgainPerson", lastName: "B" }, { row: 2, firstName: "AgainPerson", lastName: "A", companyName: "Again Nowhere" }];
      expect(await importPeople(m1, { rows })).toEqual({ created: 2, duplicateRows: [], unlinkedRows: [2] });
      expect(await importPeople(m1, { rows })).toEqual(skipped);
      expect((await listPeople(admin, { q: "AgainPerson" })).items).toHaveLength(2);
      // Skipped rows do not count against the hourly limit.
      expect(await used(m1)).toBe(6);
    });

    it("two sends in parallel save it once", async () => {
      const rows = sent("Parallel");
      const results = await Promise.allSettled([importCompanies(m1, { rows }), importCompanies(m1, { rows })]);
      for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(UsageBusyError);
      expect(results.reduce((n, r) => n + (r.status === "fulfilled" ? r.value.created : 0), 0)).toBe(2);
      // The lock alone refuses the second send; only the mark stops it from saving once it is sent again.
      expect((await importCompanies(m1, { rows })).created).toBe(0);
      expect(await named("Parallel")).toBe(2);
    });

    it("does not affect another user or another organization", async () => {
      const rows = sent("Others");
      await importCompanies(m1, { rows });
      expect((await importCompanies(m2, { rows })).created).toBe(2);
      expect((await importCompanies(other, { rows })).created).toBe(2);
      expect([await named("Others"), await named("Others", other)]).toEqual([4, 2]);
    });

    it("keeps companies and people apart, and equal rows at other places of the file", async () => {
      // The strict row schemas allow no row that is valid as both, so the two kinds can never share a fingerprint.
      expect((await importCompanies(m2, { rows: sent("Kind") })).created).toBe(2);
      expect((await importPeople(m2, { rows: [{ row: 2, firstName: "Again Kind" }] })).created).toBe(1);
      expect((await importCompanies(m2, { rows: sent("Kind").map((r) => ({ ...r, row: r.row + 100 })) })).created).toBe(2);
    });

    it("leaves no mark when the chunk fails or passes the limit", async () => {
      const rows = sent("Failed");
      await setUsed(m1, LIMIT - 1);
      await expect(importCompanies(m1, { rows })).rejects.toBeInstanceOf(UsageLimitError);
      await setUsed(m1, 0);
      expect((await importCompanies(m1, { rows })).created).toBe(2);

      // Refused after the mark was set: the required custom field.
      for (let i = 0; i < 2; i++) {
        await expect(importCompanies(requiredAdmin, { rows })).rejects.toBeInstanceOf(ValidationError);
      }
    });

    it("is still skipped at the limit, and imported again after an hour", async () => {
      const rows = sent("Old");
      await setUsed(m1, 0);
      await importCompanies(m1, { rows });
      await setUsed(m1, LIMIT);
      expect(await importCompanies(m1, { rows })).toEqual(skipped);
      await setUsed(m1, 0);
      await withTenant(m1.tenantId, (tx) =>
        tx.execute(sql`update usage_counters set window_start = now() - interval '61 minutes' where user_id = ${m1.userId} and action like 'directory.import:%'`),
      );
      expect((await importCompanies(m1, { rows })).created).toBe(2);
      expect(await named("Old")).toBe(4);
      expect(await importCompanies(m1, { rows })).toEqual(skipped);
    });

    it("is not marked by the check step", async () => {
      const rows = sent("Checked");
      await previewImport(m1, "companies", rows);
      expect((await importCompanies(m1, { rows })).created).toBe(2);
    });
  });
});
