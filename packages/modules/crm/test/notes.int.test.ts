import { ConflictError, NotFoundError, ValidationError, type RequestContext, type Scope } from "@orbit/core";
import { createCompany, createPerson } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archiveNote, createDeal, createNote, getRecordActivities, updateNote } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let viewer: RequestContext;
let outsider: RequestContext;

const USERS = ["crm-n-owner", "crm-n-m1", "crm-n-m2", "crm-n-viewer", "crm-n-out"];

/** ctx with `permission` set to `scope` (null removes it). */
const withGrant = (ctx: RequestContext, permission: string, scope: Scope | null): RequestContext => ({
  ...ctx,
  grants: [...ctx.grants.filter((g) => g.permission !== permission), ...(scope ? [{ permission, scope }] : [])],
});

async function expectInvalid(p: Promise<unknown>, path: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  expect((e as ValidationError).issues[0]?.path[0]).toBe(path);
}

const rows = (sql: string, params: unknown[]) => asTenant(env.owner, owner.tenantId, async (c) => (await c.query(sql, params)).rows);

beforeAll(async () => {
  env = await startEnv(USERS);
  const t = await createOrganization({ userId: "crm-n-owner", name: "CRM N A" });
  const tb = await createOrganization({ userId: "crm-n-out", name: "CRM N B" });
  for (const u of ["crm-n-m1", "crm-n-m2", "crm-n-viewer"]) await addMember(env.owner, t.tenantId, u);
  owner = mk("crm-n-owner", t.tenantId, "owner");
  m1 = mk("crm-n-m1", t.tenantId, "member");
  m2 = mk("crm-n-m2", t.tenantId, "member");
  viewer = mk("crm-n-viewer", t.tenantId, "viewer");
  outsider = mk("crm-n-out", tb.tenantId, "owner");
});

afterAll(() => stopEnv(env));

describe("createNote", () => {
  it("createNote on a company, a person and a deal writes one note.created audit row and one crm.note.created event each", async () => {
    const co = await createCompany(m1, { name: "Acme" });
    const pe = await createPerson(m1, { firstName: "Ada", lastName: "L" });
    const de = await createDeal(m1, { name: "Big deal" });
    for (const [subjectType, subjectId] of [
      ["company", co.id],
      ["person", pe.id],
      ["deal", de.id],
    ] as const) {
      const n = await createNote(m1, { subjectType, subjectId, text: `  on ${subjectType}  ` });
      expect(n).toMatchObject({ subjectType, subjectId, text: `on ${subjectType}`, ownerId: "crm-n-m1", ownerName: "U", canChange: true, canArchive: true });
      const audit = await rows("select action, entity_type from audit_log where entity_id = $1", [n.id]);
      expect(audit).toEqual([{ action: "note.created", entity_type: "note" }]);
      const events = await rows("select type, payload from outbox_events where payload->>'activityId' = $1", [n.id]);
      expect(events).toEqual([
        { type: "crm.note.created", payload: { tenantId: owner.tenantId, activityId: n.id, kind: "note", subjectType, subjectId } },
      ]);
    }
  });

  it("subject in another tenant is ValidationError on subjectId", async () => {
    const foreign = await createCompany(outsider, { name: "Foreign" });
    await expectInvalid(createNote(owner, { subjectType: "company", subjectId: foreign.id, text: "x" }), "subjectId");
  });

  it("deal id sent as subjectType company is ValidationError on subjectId", async () => {
    const de = await createDeal(m1, { name: "Typed" });
    await expectInvalid(createNote(m1, { subjectType: "company", subjectId: de.id, text: "x" }), "subjectId");
    await expectInvalid(createNote(m1, { subjectType: "invoice", subjectId: de.id, text: "x" }), "subjectType");
  });

  it("member cannot create a note on a company outside their company read scope", async () => {
    const co = await createCompany(m2, { name: "M2 only" });
    const narrowed = withGrant(m1, "directory.company.read", "own");
    await expectInvalid(createNote(narrowed, { subjectType: "company", subjectId: co.id, text: "x" }), "subjectId");
    await expect(getRecordActivities(narrowed, { subjectType: "company", subjectId: co.id })).rejects.toBeInstanceOf(NotFoundError);
    expect((await rows("select count(*)::int as n from activities where subject_id = $1", [co.id]))[0]!.n).toBe(0);
  });

  it("viewer cannot create a note", async () => {
    const co = await createCompany(m1, { name: "Viewer co" });
    await expect(createNote(viewer, { subjectType: "company", subjectId: co.id, text: "x" })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("updateNote / archiveNote", () => {
  it("member cannot update or archive m2's note: NotFoundError", async () => {
    const co = await createCompany(m2, { name: "Shared" });
    const n = await createNote(m2, { subjectType: "company", subjectId: co.id, text: "mine" });
    await expect(updateNote(m1, { id: n.id, text: "hijack" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveNote(m1, { id: n.id })).rejects.toBeInstanceOf(NotFoundError);
    const [row] = await rows("select body, archived_at from activities where id = $1", [n.id]);
    expect(row).toEqual({ body: { text: "mine" }, archived_at: null });
  });

  it("update writes note.updated and crm.note.updated; same text is a no-op", async () => {
    const co = await createCompany(m1, { name: "Upd" });
    const n = await createNote(m1, { subjectType: "company", subjectId: co.id, text: "v1" });
    const u = await updateNote(m1, { id: n.id, text: "v2" });
    expect(u.text).toBe("v2");
    expect(await updateNote(m1, { id: n.id, text: "v2" })).toMatchObject({ text: "v2" });
    const audit = await rows("select action from audit_log where entity_id = $1 order by created_at", [n.id]);
    expect(audit.map((r) => r.action)).toEqual(["note.created", "note.updated"]);
    const events = await rows("select type from outbox_events where payload->>'activityId' = $1 order by created_at", [n.id]);
    expect(events.map((r) => r.type)).toEqual(["crm.note.created", "crm.note.updated"]);
  });

  it("admin can archive m2's note; update after archive raises ConflictError(activity_archived)", async () => {
    const co = await createCompany(m2, { name: "Arch" });
    const n = await createNote(m2, { subjectType: "company", subjectId: co.id, text: "bye" });
    await archiveNote(owner, { id: n.id });
    const audit = await rows("select action from audit_log where entity_id = $1 order by created_at", [n.id]);
    expect(audit.map((r) => r.action)).toEqual(["note.created", "note.archived"]);
    const events = await rows("select type from outbox_events where payload->>'activityId' = $1 order by created_at", [n.id]);
    expect(events.map((r) => r.type)).toEqual(["crm.note.created", "crm.note.archived"]);
    const e = await updateNote(m2, { id: n.id, text: "again" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ConflictError);
    expect((e as Error).message).toBe("activity_archived");
    await expect(archiveNote(owner, { id: n.id })).rejects.toBeInstanceOf(ConflictError);
  });

  it("a note whose subject became unreadable cannot be changed: NotFoundError", async () => {
    const co = await createCompany(m2, { name: "Hidden later" });
    const n = await createNote(m1, { subjectType: "company", subjectId: co.id, text: "x" });
    const narrowed = withGrant(m1, "directory.company.read", "own");
    // Same error as a missing note: the subject type is not revealed.
    for (const p of [updateNote(narrowed, { id: n.id, text: "y" }), archiveNote(narrowed, { id: n.id })]) {
      const e = await p.catch((x: unknown) => x);
      expect(e).toBeInstanceOf(NotFoundError);
      expect((e as Error).message).toBe("note");
    }
  });
});

describe("getRecordActivities", () => {
  it("getRecordActivities returns the 5 newest notes and the full count; notes is null without crm.note.read", async () => {
    const co = await createCompany(m1, { name: "Busy" });
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push((await createNote(i % 2 ? m2 : m1, { subjectType: "company", subjectId: co.id, text: `n${i}` })).id);
    await archiveNote(m1, { id: ids[0]! });
    const r = await getRecordActivities(m1, { subjectType: "company", subjectId: co.id });
    expect(r.notes!.count).toBe(6);
    expect(r.notes!.items.map((n) => n.text)).toEqual(["n6", "n5", "n4", "n3", "n2"]);
    expect(r.notes!.items.map((n) => n.canChange)).toEqual([true, false, true, false, true]);
    expect(r.tasks).toEqual({ openCount: 0, items: [] });
    expect(r.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const noRead = await getRecordActivities(withGrant(m1, "crm.note.read", null), { subjectType: "company", subjectId: co.id });
    expect(noRead.notes).toBeNull();
    // own-scope note reader counts only own notes
    const own = await getRecordActivities(withGrant(m1, "crm.note.read", "own"), { subjectType: "company", subjectId: co.id });
    expect(own.notes!.count).toBe(3);
  });

  it("getRecordActivities on an unreadable subject is NotFoundError", async () => {
    const foreign = await createCompany(outsider, { name: "Elsewhere" });
    await expect(getRecordActivities(owner, { subjectType: "company", subjectId: foreign.id })).rejects.toBeInstanceOf(NotFoundError);
    const de = await createDeal(m2, { name: "M2 deal" });
    await expect(getRecordActivities(withGrant(m1, "crm.deal.read", "own"), { subjectType: "deal", subjectId: de.id })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(getRecordActivities(owner, { subjectType: "deal", subjectId: "not-a-uuid" })).rejects.toBeInstanceOf(ValidationError);
  });
});
