import pg from "pg";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let app: pg.Pool;
let worker: pg.Pool;
let a: RequestContext;

const U = "crm-af-owner";
const SUBJECT = "0190a000-0000-7000-8000-0000000000af";

type Row = { kind?: string; subjectType?: string; title?: string | null; dueDate?: string | null; body?: string };
/** Raw orbit_app insert of one activity in tenant A; defaults to a valid note. */
const insert = (r: Row = {}) =>
  asTenant(app, a.tenantId, (c) =>
    c.query(
      "insert into activities (id, tenant_id, subject_type, subject_id, kind, body, owner_id, title, due_date) values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)",
      [a.tenantId, r.subjectType ?? "company", SUBJECT, r.kind ?? "note", r.body ?? '{"text":"n"}', U, r.title ?? null, r.dueDate ?? null],
    ),
  );

beforeAll(async () => {
  env = await startEnv([U]);
  app = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_APP });
  worker = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_WORKER });
  const t = await createOrganization({ userId: U, name: "CRM AF" });
  a = mk(U, t.tenantId, "owner");
});

afterAll(async () => {
  await app.end();
  await worker.end();
  await stopEnv(env);
});

describe("activities: grants and constraints (0020)", () => {
  it("valid note and task rows insert", async () => {
    await insert();
    await insert({ kind: "task", subjectType: "deal", title: "Call", dueDate: "2026-12-24", body: "{}" });
  });

  it("orbit_app cannot delete activities", async () => {
    await expect(asTenant(app, a.tenantId, (c) => c.query("delete from activities"))).rejects.toMatchObject({ code: "42501" });
  });

  it("orbit_worker cannot write activities", async () => {
    await expect(
      worker.query(
        "insert into activities (id, tenant_id, subject_type, subject_id, kind, body, owner_id) values (gen_random_uuid(), $1, 'company', $2, 'note', '{}', $3)",
        [a.tenantId, SUBJECT, U],
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query("update activities set updated_at = now()")).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query("delete from activities")).rejects.toMatchObject({ code: "42501" });
  });

  it("task without due_date violates activities_shape_chk; note with a title violates it", async () => {
    await expect(insert({ kind: "task", title: "Call" })).rejects.toMatchObject({ code: "23514", constraint: "activities_shape_chk" });
    await expect(insert({ kind: "task", dueDate: "2026-12-24" })).rejects.toMatchObject({ code: "23514", constraint: "activities_shape_chk" });
    await expect(insert({ title: "Nope" })).rejects.toMatchObject({ code: "23514", constraint: "activities_shape_chk" });
  });

  it("unknown kind and unknown subject_type are rejected", async () => {
    await expect(insert({ kind: "call" })).rejects.toMatchObject({ code: "23514", constraint: "activities_kind_chk" });
    await expect(insert({ subjectType: "invoice" })).rejects.toMatchObject({ code: "23514", constraint: "activities_subject_type_chk" });
  });

  it("task title must be 1..200 characters", async () => {
    await expect(insert({ kind: "task", title: "", dueDate: "2026-12-24" })).rejects.toMatchObject({ code: "23514", constraint: "activities_title_chk" });
    await expect(insert({ kind: "task", title: "x".repeat(201), dueDate: "2026-12-24" })).rejects.toMatchObject({
      code: "23514",
      constraint: "activities_title_chk",
    });
  });

  it("body must be an object of at most 40000 bytes", async () => {
    await expect(insert({ body: JSON.stringify({ text: "x".repeat(40_000) }) })).rejects.toMatchObject({ code: "23514", constraint: "activities_body_chk" });
    await expect(insert({ body: '"text"' })).rejects.toMatchObject({ code: "23514", constraint: "activities_body_chk" });
  });

  it("member default grants: read all, write own; viewer holds only the two reads", () => {
    const member = defaultRoleGrants("member").filter((g) => /^crm\.(note|task)\./.test(g.permission));
    expect(member).toEqual(
      expect.arrayContaining([
        { permission: "crm.note.read", scope: "all" },
        { permission: "crm.task.read", scope: "all" },
        ...["note", "task"].flatMap((r) => ["create", "update", "archive"].map((x) => ({ permission: `crm.${r}.${x}`, scope: "own" }))),
      ]),
    );
    expect(member).toHaveLength(8);
    const viewer = defaultRoleGrants("viewer").filter((g) => /^crm\.(note|task)\./.test(g.permission));
    expect(viewer.sort((x, y) => x.permission.localeCompare(y.permission))).toEqual([
      { permission: "crm.note.read", scope: "all" },
      { permission: "crm.task.read", scope: "all" },
    ]);
  });

  it("member holds exactly 12 crm.* grants and viewer exactly 3 (a new crm permission must update this)", () => {
    const crm = (role: "member" | "viewer") => defaultRoleGrants(role).filter((g) => g.permission.startsWith("crm."));
    expect(crm("member")).toHaveLength(12); // deal, note, task: read all + create/update/archive own
    expect(crm("viewer")).toHaveLength(3); // crm.deal.read, crm.note.read, crm.task.read
  });
});
