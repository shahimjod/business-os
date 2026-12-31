import { ConflictError, ForbiddenError, NotFoundError, ValidationError, type RequestContext } from "@orbit/core";
import { createCompany } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archiveTask, createDeal, createTask, getRecordActivities, setTaskDone, updateTask } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let m2: RequestContext;
let companyId: string;

const USERS = ["crm-t-owner", "crm-t-m1", "crm-t-m2", "crm-t-gone", "crm-t-stranger"];

async function expectInvalid(p: Promise<unknown>, path: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ValidationError);
  expect((e as ValidationError).issues[0]?.path[0]).toBe(path);
}

const rows = (sql: string, params: unknown[]) => asTenant(env.owner, owner.tenantId, async (c) => (await c.query(sql, params)).rows);
const actions = async (id: string) => (await rows("select action from audit_log where entity_id = $1 order by created_at, id", [id])).map((r) => r.action);
const events = async (id: string) =>
  (await rows("select type from outbox_events where payload->>'activityId' = $1 order by created_at, id", [id])).map((r) => r.type);

const task = (ctx: RequestContext, extra: Record<string, unknown> = {}) =>
  createTask(ctx, { subjectType: "company", subjectId: companyId, title: "Call back", dueDate: "2026-12-24", ...extra });

beforeAll(async () => {
  env = await startEnv(USERS);
  const t = await createOrganization({ userId: "crm-t-owner", name: "CRM T A" });
  for (const u of ["crm-t-m1", "crm-t-m2"]) await addMember(env.owner, t.tenantId, u);
  await asTenant(env.owner, t.tenantId, (c) =>
    c.query("insert into memberships (id, tenant_id, user_id, status) values (gen_random_uuid(), $1, 'crm-t-gone', 'removed')", [t.tenantId]),
  );
  owner = mk("crm-t-owner", t.tenantId, "owner");
  m1 = mk("crm-t-m1", t.tenantId, "member");
  m2 = mk("crm-t-m2", t.tenantId, "member");
  companyId = (await createCompany(owner, { name: "Tasks Co" })).id;
});

afterAll(() => stopEnv(env));

describe("createTask", () => {
  it("createTask defaults owner to caller; audit task.created; event crm.task.created", async () => {
    const t = await task(m1, { text: "  ring them  " });
    expect(t).toMatchObject({
      subjectType: "company",
      subjectId: companyId,
      subjectName: "Tasks Co",
      title: "Call back",
      text: "ring them",
      dueDate: "2026-12-24",
      completedAt: null,
      ownerId: "crm-t-m1",
      ownerName: "U",
      canChange: true,
      canArchive: true,
    });
    expect(await actions(t.id)).toEqual(["task.created"]);
    expect(await events(t.id)).toEqual(["crm.task.created"]);
    const [row] = await rows("select kind, actor_user_id, body from activities where id = $1", [t.id]);
    expect(row).toEqual({ kind: "task", actor_user_id: "crm-t-m1", body: { text: "ring them" } });
    expect((await task(m1)).text).toBeNull();
  });

  it("member creating a task for m2 is ForbiddenError; admin can; an inactive member is ValidationError on ownerId", async () => {
    await expect(task(m1, { ownerId: "crm-t-m2" })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await task(m1, { ownerId: "crm-t-m1" })).ownerId).toBe("crm-t-m1"); // self explicitly is fine
    const t = await task(owner, { ownerId: "crm-t-m2" });
    expect(t).toMatchObject({ ownerId: "crm-t-m2", canChange: true });
    expect((await rows("select actor_user_id from activities where id = $1", [t.id]))[0]!.actor_user_id).toBe("crm-t-owner");
    await expectInvalid(task(owner, { ownerId: "crm-t-gone" }), "ownerId");
    await expectInvalid(task(owner, { ownerId: "crm-t-stranger" }), "ownerId");
  });

  it("unreadable or foreign subject is ValidationError on subjectId; bad dueDate on dueDate", async () => {
    await expectInvalid(task(m1, { subjectType: "deal" }), "subjectId");
    await expectInvalid(task(m1, { dueDate: "2026-02-30" }), "dueDate");
  });

  it("a real record outside the caller's read scope or of another organization is ValidationError on subjectId", async () => {
    const hidden = await createCompany(m2, { name: "M2 only" });
    const narrowed: RequestContext = {
      ...m1,
      grants: [...m1.grants.filter((g) => g.permission !== "directory.company.read"), { permission: "directory.company.read", scope: "own" }],
    };
    await expectInvalid(task(narrowed, { subjectId: hidden.id }), "subjectId");
    const other = await createOrganization({ userId: "crm-t-stranger", name: "CRM T B" });
    const foreign = await createCompany(mk("crm-t-stranger", other.tenantId, "owner"), { name: "Foreign" });
    await expectInvalid(task(owner, { subjectId: foreign.id }), "subjectId");
  });
});

describe("setTaskDone", () => {
  it("setTaskDone true twice writes one audit row and one event", async () => {
    const t = await task(m1);
    const a = await setTaskDone(m1, { id: t.id, done: true });
    expect(a.completedAt).toBeInstanceOf(Date);
    expect(a.overdue).toBe(false);
    const b = await setTaskDone(m1, { id: t.id, done: true });
    expect(b.completedAt).toEqual(a.completedAt);
    expect(await actions(t.id)).toEqual(["task.created", "task.completed"]);
    expect(await events(t.id)).toEqual(["crm.task.created", "crm.task.completed"]);
  });

  it("setTaskDone false reopens: completedAt null, crm.task.reopened", async () => {
    const t = await task(m1);
    await setTaskDone(m1, { id: t.id, done: true });
    const r = await setTaskDone(m1, { id: t.id, done: false });
    expect(r.completedAt).toBeNull();
    expect(await actions(t.id)).toEqual(["task.created", "task.completed", "task.reopened"]);
    expect(await events(t.id)).toEqual(["crm.task.created", "crm.task.completed", "crm.task.reopened"]);
  });

  it("member cannot complete a task assigned to m2: NotFoundError", async () => {
    const t = await task(m2);
    await expect(setTaskDone(m1, { id: t.id, done: true })).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateTask(m1, { id: t.id, title: "Mine now" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveTask(m1, { id: t.id })).rejects.toBeInstanceOf(NotFoundError);
    expect(await actions(t.id)).toEqual(["task.created"]);
  });
});

describe("updateTask / archiveTask", () => {
  it("a task whose subject the caller can no longer read cannot be changed: NotFoundError(task)", async () => {
    const t = await task(m1); // company owned by the tenant owner
    const narrowed: RequestContext = {
      ...m1,
      grants: [...m1.grants.filter((g) => g.permission !== "directory.company.read"), { permission: "directory.company.read", scope: "own" }],
    };
    // one at a time: starting all three at once leaves the later rejections unhandled while the first is awaited
    for (const call of [() => setTaskDone(narrowed, { id: t.id, done: true }), () => archiveTask(narrowed, { id: t.id }), () => updateTask(narrowed, { id: t.id, title: "x" })]) {
      const e = await call().catch((x: unknown) => x);
      expect(e).toBeInstanceOf(NotFoundError);
      expect((e as Error).message).toBe("task");
    }
    expect(await actions(t.id)).toEqual(["task.created"]);
  });

  it("update strips unknown keys (kind, subjectId)", async () => {
    const t = await task(m1);
    const other = await createDeal(m1, { name: "Other subject" });
    const u = await updateTask(m1, { id: t.id, title: "New title", kind: "note", subjectId: other.id, subjectType: "deal" });
    expect(u).toMatchObject({ title: "New title", subjectType: "company", subjectId: companyId });
    const [row] = await rows("select kind, subject_type, subject_id from activities where id = $1", [t.id]);
    expect(row).toEqual({ kind: "task", subject_type: "company", subject_id: companyId });
  });

  it("update changes fields, clears text with null, audits task.updated; owner-only change is task.owner_changed", async () => {
    const t = await task(m1, { text: "desc" });
    const u = await updateTask(m1, { id: t.id, dueDate: "2027-01-05", text: null });
    expect(u).toMatchObject({ dueDate: "2027-01-05", text: null });
    expect(await updateTask(m1, { id: t.id, dueDate: "2027-01-05", ownerId: "crm-t-m1" })).toMatchObject({ dueDate: "2027-01-05" }); // no-op
    await expect(updateTask(m1, { id: t.id, ownerId: "crm-t-m2" })).rejects.toBeInstanceOf(ForbiddenError);
    await expectInvalid(updateTask(owner, { id: t.id, ownerId: "crm-t-gone" }), "ownerId");
    const moved = await updateTask(owner, { id: t.id, ownerId: "crm-t-m2" });
    expect(moved.ownerId).toBe("crm-t-m2");
    expect(await actions(t.id)).toEqual(["task.created", "task.updated", "task.owner_changed"]);
    expect(await events(t.id)).toEqual(["crm.task.created", "crm.task.updated", "crm.task.updated"]);
  });

  it("archive writes task.archived; archived tasks reject further changes and leave the record sections", async () => {
    const co = (await createCompany(owner, { name: "Archive Co" })).id;
    const t = await createTask(m1, { subjectType: "company", subjectId: co, title: "Gone", dueDate: "2026-12-24" });
    const keep = await createTask(m1, { subjectType: "company", subjectId: co, title: "Kept", dueDate: "2026-12-25" });
    await archiveTask(m1, { id: t.id });
    expect(await actions(t.id)).toEqual(["task.created", "task.archived"]);
    expect(await events(t.id)).toEqual(["crm.task.created", "crm.task.archived"]);
    await expect(setTaskDone(m1, { id: t.id, done: true })).rejects.toBeInstanceOf(ConflictError);
    const r = await getRecordActivities(m1, { subjectType: "company", subjectId: co });
    expect(r.tasks).toMatchObject({ openCount: 1, items: [{ id: keep.id, subjectName: "Archive Co" }] });
  });
});
