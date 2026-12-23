import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { sql } from "drizzle-orm";
import { appDb, type Db } from "@orbit/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityReadFilter, ACTIVITY_READ, readRecordTimeline, withTenant, type Grant, type RequestContext, type Timeline } from "../src";
import { setAppDb } from "../src/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190a000-0000-7000-8000-0000000000f1";
const B = "0190a000-0000-7000-8000-0000000000f2";
const ALICE = "rt-alice";
const BOB = "rt-bob";
const CAROL = "rt-carol";

const ALL: Grant[] = [
  { permission: "crm.note.read", scope: "all" },
  { permission: "crm.task.read", scope: "all" },
];
const ctxOf = (grants: Grant[], userId: string | null = ALICE, teamUserIds: string[] = [], tenantId = A): RequestContext => ({
  userId,
  tenantId,
  grants,
  teamUserIds,
  via: "ui",
});
const admin = ctxOf([...ALL, { permission: "org.audit.values", scope: "all" }]);

let owner: pg.Pool;
let db: Db;

const read = (ctx: RequestContext, entityType: string, entityId: string, cursor?: string): Promise<Timeline> =>
  withTenant(ctx.tenantId, (tx) => readRecordTimeline(tx, ctx, { entityType, entityId, cursor }));

/** One audit row as orbit_app; returns its id. */
async function audit(entityType: string, entityId: string, createdAt: string, tenantId = A): Promise<string> {
  const id = randomUUID();
  await withTenant(tenantId, (tx) =>
    tx.execute(sql`insert into audit_log (id, tenant_id, created_at, actor_user_id, via, action, entity_type, entity_id, before, after)
      values (${id}, ${tenantId}, ${createdAt}::timestamptz, ${ALICE}, 'ui', ${`${entityType}.updated`}, ${entityType}, ${entityId},
        '{"name":"Old"}'::jsonb, '{"name":"New"}'::jsonb)`),
  );
  return id;
}

type Act = { kind: "note" | "task"; createdAt: string; owner?: string; archived?: boolean; completed?: boolean; subjectType?: string; tenantId?: string };
/** One activity row as orbit_app, satisfying the 0020 CHECKs; returns its id. */
async function activity(entityId: string, a: Act): Promise<string> {
  const id = randomUUID();
  const tenantId = a.tenantId ?? A;
  const task = a.kind === "task";
  await withTenant(tenantId, (tx) =>
    tx.execute(sql`insert into activities (id, tenant_id, created_at, subject_type, subject_id, kind, body, actor_user_id, owner_id, title, due_date,
        completed_at, archived_at)
      values (${id}, ${tenantId}, ${a.createdAt}::timestamptz, ${a.subjectType ?? "company"}, ${entityId}, ${a.kind},
        ${JSON.stringify({ text: task ? "Bring slides" : "Called them" })}::jsonb, ${ALICE}, ${a.owner ?? ALICE},
        ${task ? "Send deck" : null}, ${task ? "2026-03-01" : null}::date,
        ${a.completed ? sql`'2026-02-20T10:00:00Z'::timestamptz` : null}, ${a.archived ? sql`now()` : null})`),
  );
  return id;
}

const cursorOf = (createdAtMicros: string, id: string) => Buffer.from(JSON.stringify([createdAtMicros, id])).toString("base64url");

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'RT A', 'rt-a'), ('${B}', 'RT B', 'rt-b') on conflict do nothing`);
  for (const u of [ALICE, BOB, CAROL]) await owner.query(`insert into "user" (id, name, email) values ($1, $2, $3) on conflict do nothing`, [u, `Name ${u}`, `${u}@x.com`]);
  db = appDb(process.env.DATABASE_URL_TEST_APP!);
  setAppDb(db);
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("readRecordTimeline", () => {
  it("merges audit and activity rows newest first", async () => {
    const e = randomUUID();
    const a1 = await audit("company", e, "2026-02-01T10:00:00Z");
    const n = await activity(e, { kind: "note", createdAt: "2026-02-02T10:00:00Z" });
    const a2 = await audit("company", e, "2026-02-03T10:00:00Z");
    const t = await activity(e, { kind: "task", createdAt: "2026-02-04T10:00:00Z" });
    const { items, nextCursor } = await read(admin, "company", e);
    expect(nextCursor).toBeNull();
    expect(items.map((i) => i.id)).toEqual([t, a2, n, a1]);
    expect(items.map((i) => i.source)).toEqual(["activity", "audit", "activity", "audit"]);
    expect(items.map((i) => i.action)).toEqual(["task.created", "company.updated", "note.created", "company.updated"]);
    expect(items.every((i) => i.createdAt instanceof Date && i.actorName === `Name ${ALICE}`)).toBe(true);
  });

  it("pages across both sources without gaps or repeats", async () => {
    const e = randomUUID();
    const tie = "2026-02-10T12:00:00.123456Z";
    const ids: { id: string; at: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const at = i < 2 ? tie : `2026-02-${String(i + 1).padStart(2, "0")}T08:00:00.000001Z`;
      ids.push({ id: await audit("company", e, at), at });
    }
    for (let i = 0; i < 13; i++) {
      const at = i < 2 ? tie : `2026-02-${String(i + 1).padStart(2, "0")}T09:00:00.000001Z`;
      ids.push({ id: await activity(e, { kind: i % 2 ? "task" : "note", createdAt: at }), at });
    }
    const expected = [...ids].sort((x, y) => (x.at === y.at ? (x.id < y.id ? 1 : -1) : x.at < y.at ? 1 : -1)).map((r) => r.id);
    const p1 = await read(admin, "company", e);
    expect(p1.items).toHaveLength(20);
    expect(p1.nextCursor).toEqual(expect.any(String));
    const p2 = await read(admin, "company", e, p1.nextCursor!);
    expect(p2.items).toHaveLength(5);
    expect(p2.nextCursor).toBeNull();
    expect([...p1.items, ...p2.items].map((i) => i.id)).toEqual(expected);
  });

  it("a cursor ending on the tie group continues inside it", async () => {
    const e = randomUUID();
    const tie = "2026-02-11T12:00:00.654321Z";
    const rows = [await audit("company", e, tie), await audit("company", e, tie), await activity(e, { kind: "note", createdAt: tie }), await activity(e, { kind: "note", createdAt: tie })];
    const expected = [...rows].sort().reverse();
    const firstTwo = (await read(admin, "company", e)).items.slice(0, 2);
    expect(firstTwo.map((i) => i.id)).toEqual(expected.slice(0, 2));
    const rest = await read(admin, "company", e, cursorOf(tie, expected[1]!));
    expect(rest.items.map((i) => i.id)).toEqual(expected.slice(2));
  });

  it("an audit-only cursor from before the change still works", async () => {
    const e = randomUUID();
    const a1 = await audit("company", e, "2026-02-01T10:00:00Z");
    const n = await activity(e, { kind: "note", createdAt: "2026-02-02T10:00:00Z" });
    const a2 = await audit("company", e, "2026-02-03T10:00:00.000000Z");
    await activity(e, { kind: "task", createdAt: "2026-02-04T10:00:00Z" });
    // The exact cursor shape readAuditTimeline produced: base64url JSON [createdAt with microseconds, id].
    const { items, nextCursor } = await read(admin, "company", e, cursorOf("2026-02-03T10:00:00.000000Z", a2));
    expect(items.map((i) => i.id)).toEqual([n, a1]);
    expect(nextCursor).toBeNull();
  });

  it("archived activities are excluded", async () => {
    const e = randomUUID();
    const kept = await activity(e, { kind: "note", createdAt: "2026-02-01T10:00:00Z" });
    await activity(e, { kind: "note", createdAt: "2026-02-02T10:00:00Z", archived: true });
    await activity(e, { kind: "task", createdAt: "2026-02-03T10:00:00Z", archived: true });
    expect((await read(admin, "company", e)).items.map((i) => i.id)).toEqual([kept]);
  });

  it("without crm.task.read tasks are excluded and notes shown", async () => {
    const e = randomUUID();
    const n = await activity(e, { kind: "note", createdAt: "2026-02-01T10:00:00Z" });
    await activity(e, { kind: "task", createdAt: "2026-02-02T10:00:00Z" });
    const a = await audit("company", e, "2026-02-03T10:00:00Z");
    const notesOnly = ctxOf([{ permission: "crm.note.read", scope: "all" }]);
    expect((await read(notesOnly, "company", e)).items.map((i) => i.id)).toEqual([a, n]);
    expect((await read(ctxOf([]), "company", e)).items.map((i) => i.id)).toEqual([a]);
  });

  it("crm.note.read own shows only own notes; team adds teammates; no user sees none", async () => {
    const e = randomUUID();
    const mine = await activity(e, { kind: "note", createdAt: "2026-02-01T10:00:00Z", owner: ALICE });
    const bobs = await activity(e, { kind: "note", createdAt: "2026-02-02T10:00:00Z", owner: BOB });
    await activity(e, { kind: "note", createdAt: "2026-02-03T10:00:00Z", owner: CAROL });
    const own = ctxOf([{ permission: "crm.note.read", scope: "own" }], ALICE, [BOB]); // a team must not widen own
    expect((await read(own, "company", e)).items.map((i) => i.id)).toEqual([mine]);
    const team = ctxOf([{ permission: "crm.note.read", scope: "team" }], ALICE, [BOB]);
    expect((await read(team, "company", e)).items.map((i) => i.id)).toEqual([bobs, mine]);
    const anonymous = ctxOf([{ permission: "crm.note.read", scope: "team" }], null, [BOB]);
    expect((await read(anonymous, "company", e)).items).toEqual([]);
  });

  it("another tenant's activities and other subject types on the same id are invisible", async () => {
    const e = randomUUID();
    await owner.query(`insert into "user" (id, name, email) values ('rt-b-user', 'B', 'rt-b@x.com') on conflict do nothing`);
    await activity(e, { kind: "note", createdAt: "2026-02-01T10:00:00Z", tenantId: B, owner: "rt-b-user" });
    await activity(e, { kind: "note", createdAt: "2026-02-02T10:00:00Z", subjectType: "person" });
    await audit("company", e, "2026-02-03T10:00:00Z", B);
    expect((await read(admin, "company", e)).items).toEqual([]);
  });

  it("activity items carry text, title, dueDate, completedAt, ownerName and never before/after, even with org.audit.values", async () => {
    const e = randomUUID();
    await activity(e, { kind: "note", createdAt: "2026-02-01T10:00:00Z", owner: BOB });
    await activity(e, { kind: "task", createdAt: "2026-02-02T10:00:00Z", owner: CAROL, completed: true });
    await audit("company", e, "2026-02-03T10:00:00Z");
    const [a, task, note] = (await read(admin, "company", e)).items;
    expect(a).toMatchObject({ source: "audit", via: "ui", changedFields: ["name"], before: { name: "Old" }, after: { name: "New" } });
    expect(a).not.toHaveProperty("activity");
    expect(task).toMatchObject({
      source: "activity",
      action: "task.created",
      changedFields: [],
      activity: { kind: "task", text: "Bring slides", title: "Send deck", dueDate: "2026-03-01", ownerId: CAROL, ownerName: `Name ${CAROL}` },
    });
    expect(task!.activity!.completedAt).toEqual(new Date("2026-02-20T10:00:00Z"));
    expect(note).toMatchObject({
      source: "activity",
      action: "note.created",
      activity: { kind: "note", text: "Called them", title: null, dueDate: null, completedAt: null, ownerId: BOB, ownerName: `Name ${BOB}` },
    });
    for (const i of [task, note]) {
      expect(i).not.toHaveProperty("before");
      expect(i).not.toHaveProperty("after");
      expect(i).not.toHaveProperty("via");
    }
  });
});

describe("activityReadFilter", () => {
  it("maps every kind to its crm read permission", () => {
    expect(ACTIVITY_READ).toEqual({ note: "crm.note.read", task: "crm.task.read" });
  });

  it("no readable kind matches nothing", async () => {
    const e = randomUUID();
    await activity(e, { kind: "note", createdAt: "2026-02-01T10:00:00Z" });
    const n = await withTenant(A, (tx) =>
      tx.execute<{ n: number }>(sql`select count(*)::int as n from activities where subject_id = ${e} and ${activityReadFilter(ctxOf([]))}`),
    );
    expect(n.rows[0]!.n).toBe(0);
  });
});
