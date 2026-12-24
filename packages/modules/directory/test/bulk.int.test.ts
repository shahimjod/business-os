import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq, inArray } from "drizzle-orm";
import { appDb, auditLog, outboxEvents, type Db } from "@orbit/db";
import { defaultRoleGrants, ForbiddenError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveCompany,
  archivePerson,
  bulkArchiveCompanies,
  bulkArchivePeople,
  bulkRestoreCompanies,
  bulkRestorePeople,
  bulkSetCompanyOwner,
  bulkSetPersonOwner,
  createCompany,
  createPerson,
  getCompany,
  getPerson,
  restoreCompany,
  restorePerson,
  setCompanyOwner,
} from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let admin: RequestContext; // tenant A owner
let m1: RequestContext; // tenant A member
let m2: RequestContext; // tenant A member
let other: RequestContext; // tenant B owner

const USERS = ["bk-owner", "bk-m1", "bk-m2", "bk-other"];
const MISSING = "0190d000-0000-7000-8000-00000000dead";
const mk = (userId: string, tenantId: string, role: "owner" | "member"): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds: [],
  via: "ui",
});
const scoped = (ctx: RequestContext, scope: "own" | "team", teamUserIds: string[] = []): RequestContext => ({
  ...ctx,
  grants: [{ permission: "directory.*", scope }],
  teamUserIds,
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

const auditFor = (tenantId: string, ids: string[]) =>
  withTenant(tenantId, (tx) => tx.select().from(auditLog).where(inArray(auditLog.entityId, ids)));
const eventsFor = async (tenantId: string, type: string, key: string, ids: string[]) =>
  (await withTenant(tenantId, (tx) => tx.select().from(outboxEvents).where(eq(outboxEvents.type, type)))).filter((e) =>
    ids.includes((e.payload as Record<string, string>)[key]!),
  );

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of USERS) await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  const a = await createOrganization({ userId: "bk-owner", name: "Bulk A" });
  const b = await createOrganization({ userId: "bk-other", name: "Bulk B" });
  for (const u of ["bk-m1", "bk-m2"]) await addMember(a.tenantId, u);
  admin = mk("bk-owner", a.tenantId, "owner");
  m1 = mk("bk-m1", a.tenantId, "member");
  m2 = mk("bk-m2", a.tenantId, "member");
  other = mk("bk-other", b.tenantId, "owner");
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("bulk archive and restore", () => {
  it("mixed batch changes only allowed rows", async () => {
    const own = scoped(m2, "own");
    const active = await createCompany(own, { name: "Bulk active" });
    const hidden = await createCompany(m1, { name: "Bulk hidden" });
    const archived = await createCompany(own, { name: "Bulk archived" });
    await archiveCompany(own, { id: archived.id });
    const r = await bulkArchiveCompanies(own, { ids: [active.id, hidden.id, archived.id] });
    expect(r).toEqual({ changed: [active.id], skipped: 2 });
    const rows = await auditFor(admin.tenantId, [active.id, hidden.id, archived.id]);
    expect(rows.filter((x) => x.action === "company.archived").map((x) => x.entityId).sort()).toEqual([active.id, archived.id].sort());
    expect(rows.filter((x) => x.entityId === hidden.id).map((x) => x.action)).toEqual(["company.created"]);
    expect((await getCompany(admin, { id: hidden.id })).archivedAt).toBeNull();
  });

  it("missing, foreign-tenant and hidden ids are skipped alike, never thrown", async () => {
    const foreign = await createCompany(other, { name: "Bulk foreign" });
    const mine = await createCompany(m1, { name: "Bulk mine" });
    expect(await bulkArchiveCompanies(m1, { ids: [MISSING, foreign.id, mine.id] })).toEqual({ changed: [mine.id], skipped: 2 });
    expect((await getCompany(other, { id: foreign.id })).archivedAt).toBeNull();
  });

  it("101 ids is a ValidationError; 0 ids too", async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `0190d000-0000-7000-8000-${String(i).padStart(12, "0")}`);
    await expect(bulkArchiveCompanies(admin, { ids })).rejects.toBeInstanceOf(ValidationError);
    await expect(bulkArchiveCompanies(admin, { ids: [] })).rejects.toBeInstanceOf(ValidationError);
    expect(await bulkArchiveCompanies(admin, { ids: ids.slice(0, 100) })).toEqual({ changed: [], skipped: 100 });
  });

  it("duplicate ids count once", async () => {
    const a = await createCompany(m1, { name: "Bulk dup a" });
    const b = await createCompany(m1, { name: "Bulk dup b" });
    const r = await bulkArchiveCompanies(m1, { ids: [a.id, a.id, b.id, b.id] });
    expect([...r.changed].sort()).toEqual([a.id, b.id].sort());
    expect(r.skipped).toBe(0);
    expect((await auditFor(m1.tenantId, [a.id])).filter((x) => x.action === "company.archived")).toHaveLength(1);
  });

  it("one event per changed row; restore skips active rows", async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await createCompany(m1, { name: `Bulk ev ${i}` })).id);
    await bulkArchiveCompanies(m1, { ids });
    expect(await eventsFor(m1.tenantId, "directory.company.archived", "companyId", ids)).toHaveLength(3);
    const fresh = await createCompany(m1, { name: "Bulk ev active" });
    const r = await bulkRestoreCompanies(m1, { ids: [...ids, fresh.id] });
    expect({ changed: [...r.changed].sort(), skipped: r.skipped }).toEqual({ changed: [...ids].sort(), skipped: 1 });
    expect(await eventsFor(m1.tenantId, "directory.company.restored", "companyId", ids)).toHaveLength(3);
    expect((await auditFor(m1.tenantId, ids)).filter((x) => x.action === "company.restored")).toHaveLength(3);
  });

  it("people: archive and restore share the rules", async () => {
    const mine = await createPerson(m1, { firstName: "Bulkp" });
    const theirs = await createPerson(m2, { firstName: "Bulkp" });
    expect(await bulkArchivePeople(m1, { ids: [mine.id, theirs.id] })).toEqual({ changed: [mine.id], skipped: 1 });
    expect((await getPerson(admin, { id: theirs.id })).archivedAt).toBeNull();
    await archivePerson(m2, { id: theirs.id });
    expect(await bulkRestorePeople(m1, { ids: [mine.id, theirs.id] })).toEqual({ changed: [mine.id], skipped: 1 });
    expect(await eventsFor(m1.tenantId, "directory.person.archived", "personId", [mine.id])).toHaveLength(1);
  });
});

describe("bulk set owner", () => {
  it("bulkSetCompanyOwner applies the setOwner rule per row", async () => {
    const team = scoped(m2, "team", ["bk-m1"]);
    const teammates = await createCompany(m1, { name: "Bulk own team" });
    const outside = await createCompany(admin, { name: "Bulk own outside" });
    const archived = await createCompany(m1, { name: "Bulk own archived" });
    await archiveCompany(m1, { id: archived.id });
    // new owner outside the caller's team: Forbidden like single setOwner (depends on caller and owner only, not the ids)
    await expect(bulkSetCompanyOwner(team, { ids: [teammates.id], ownerId: "bk-owner" })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getCompany(admin, { id: teammates.id })).ownerId).toBe("bk-m1");
    // teammate as new owner: only the visible active row changes; already-owned rows count as skipped
    expect(await bulkSetCompanyOwner(team, { ids: [teammates.id, outside.id, archived.id], ownerId: "bk-m2" })).toEqual({
      changed: [teammates.id],
      skipped: 2,
    });
    expect(await bulkSetCompanyOwner(team, { ids: [teammates.id], ownerId: "bk-m2" })).toEqual({ changed: [], skipped: 1 });
    expect((await auditFor(admin.tenantId, [teammates.id, outside.id])).filter((x) => x.action === "company.owner_changed").map((x) => x.entityId)).toEqual([
      teammates.id,
    ]);
    expect(await eventsFor(admin.tenantId, "directory.company.updated", "companyId", [teammates.id])).toHaveLength(1);
  });

  it("own scope is Forbidden; a non-member or over-long owner is a ValidationError", async () => {
    const c = await createCompany(m1, { name: "Bulk own scope" });
    await expect(bulkSetCompanyOwner(m1, { ids: [c.id], ownerId: "bk-m1" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(bulkSetCompanyOwner(admin, { ids: [c.id], ownerId: "x".repeat(65) })).rejects.toBeInstanceOf(ValidationError);
    await expect(bulkSetCompanyOwner(admin, { ids: [c.id], ownerId: "bk-other" })).rejects.toBeInstanceOf(ValidationError);
    expect(await bulkSetCompanyOwner(admin, { ids: [c.id, MISSING], ownerId: "bk-m2" })).toEqual({ changed: [c.id], skipped: 1 });
  });

  it("bulkSetPersonOwner", async () => {
    const p = await createPerson(m1, { firstName: "Bulkowner" });
    expect(await bulkSetPersonOwner(admin, { ids: [p.id], ownerId: "bk-m2" })).toEqual({ changed: [p.id], skipped: 0 });
    expect((await getPerson(admin, { id: p.id })).ownerId).toBe("bk-m2");
  });


  it("concurrent single archive and restore: exactly one wins each time", async () => {
    const c = await createCompany(admin, { name: "Race Co" });
    const p = await createPerson(admin, { firstName: "Race" });
    for (let i = 0; i < 5; i++) {
      for (const run of [archiveCompany, restoreCompany, archivePerson, restorePerson]) {
        const id = run === archiveCompany || run === restoreCompany ? c.id : p.id;
        const r = await Promise.allSettled([run(admin, { id }), run(admin, { id })]);
        expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      }
    }
  });

  it("single set owner locks the new owner's membership before the record, so it cannot deadlock with removeMember", async () => {
    const c = await createCompany(admin, { name: "Order Co" });
    // The blocker takes removeMember's locks in removeMember's order: the membership first, the record second.
    const blocker = await owner.connect();
    try {
      await blocker.query("begin");
      await blocker.query("select set_config('app.tenant_id', $1, true)", [admin.tenantId]);
      await blocker.query("select id from memberships where user_id = 'bk-m1' for update");
      const pid = (await blocker.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
      const set = setCompanyOwner(admin, { id: c.id, ownerId: "bk-m1" }).then(
        (r) => r.ownerId,
        (e: unknown) => e,
      );
      await expect
        .poll(async () => (await owner.query("select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid])).rowCount)
        .toBe(1);
      // Deadlocks here if set owner already holds the record.
      await blocker.query("update companies set updated_at = now() where id = $1", [c.id]);
      await blocker.query("commit");
      expect(await set).toBe("bk-m1");
    } finally {
      await blocker.query("rollback");
      blocker.release();
    }
  });
});
