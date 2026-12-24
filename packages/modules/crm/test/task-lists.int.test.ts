import { ValidationError, type RequestContext, type Scope } from "@orbit/core";
import { createCompany } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archiveTask, createTask, getTaskCalendar, listTasks, setTaskDone, type Task } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let tenantId: string;
let companyId: string;
let today: string;

const MEMBERS = ["crm-l-page", "crm-l-other", "crm-l-team", "crm-l-tz", "crm-l-hid", "crm-l-cal", "crm-l-big"];
const USERS = ["crm-l-owner", ...MEMBERS];
const member = (u: string, teamUserIds: string[] = []) => mk(u, tenantId, "member", teamUserIds);

const withGrant = (ctx: RequestContext, permission: string, scope: Scope): RequestContext => ({
  ...ctx,
  grants: [...ctx.grants.filter((g) => g.permission !== permission), { permission, scope }],
});

const rows = (sql: string, params: unknown[] = []) => asTenant(env.owner, tenantId, async (c) => (await c.query(sql, params)).rows);
/** today + n days, computed by the database in the tenant time zone. */
const day = async (n: number): Promise<string> =>
  (await rows("select ((now() at time zone 'Pacific/Auckland')::date + $1::int)::text as d", [n]))[0]!.d as string;

const task = (ctx: RequestContext, dueDate: string, title = "T", subjectId = companyId) =>
  createTask(ctx, { subjectType: "company", subjectId, title, dueDate });

async function all(ctx: RequestContext, input: Record<string, unknown>): Promise<Task[]> {
  const out: Task[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await listTasks(ctx, { ...input, ...(cursor ? { cursor } : {}) });
    out.push(...page.items);
    if (!page.nextCursor) return out;
    cursor = page.nextCursor;
  }
  throw new Error("too many pages");
}

beforeAll(async () => {
  env = await startEnv(USERS);
  const t = await createOrganization({ userId: "crm-l-owner", name: "CRM L A" });
  tenantId = t.tenantId;
  for (const u of MEMBERS) await addMember(env.owner, tenantId, u);
  await env.owner.query("update tenants set time_zone = 'Pacific/Auckland' where id = $1", [tenantId]);
  owner = mk("crm-l-owner", tenantId, "owner");
  companyId = (await createCompany(owner, { name: "List Co" })).id;
  today = await day(0);
});

afterAll(() => stopEnv(env));

describe("listTasks", () => {
  it("listTasks owner=me status=open orders by due date then id and pages without gaps", async () => {
    const me = member("crm-l-page");
    const dates = [await day(3), await day(1), await day(1), await day(-2), await day(5), await day(1), await day(0)];
    const created: Task[] = [];
    for (const d of dates) created.push(await task(me, d));
    await setTaskDone(me, { id: (await task(me, await day(2), "done")).id, done: true }); // not open
    await task(member("crm-l-other"), await day(1), "someone else's");
    const expected = created
      .map((t) => [t.dueDate, t.id] as const)
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1))
      .map(([, id]) => id);
    const first = await listTasks(me, { limit: 3 });
    expect(first.items).toHaveLength(3);
    expect(first.today).toBe(today);
    expect(first.nextCursor).not.toBeNull();
    const got = await all(me, { limit: 3 });
    expect(got.map((t) => t.id)).toEqual(expected);
    expect(got.find((t) => t.dueDate === dates[3])!.overdue).toBe(true);
    expect(got.find((t) => t.dueDate === today)!.overdue).toBe(false);
    expect((await all(me, { status: "done" })).map((t) => t.title)).toEqual(["done"]);
    expect((await all(me, { status: "any" })).length).toBe(8);
  });

  it("owner=team does not widen an own-scope reader", async () => {
    const mine = await task(member("crm-l-team"), await day(1), "team mine");
    await task(member("crm-l-other"), await day(1), "teammate's");
    const own = withGrant(member("crm-l-team", ["crm-l-other"]), "crm.task.read", "own");
    for (const ownerFilter of ["me", "team", "any"]) {
      expect((await all(own, { owner: ownerFilter })).map((t) => t.id)).toEqual([mine.id]);
    }
    // a team-scope reader sees the teammate's tasks with owner=team, and owner=me narrows back
    const team = withGrant(member("crm-l-team", ["crm-l-other"]), "crm.task.read", "team");
    const teamTitles = (await all(team, { owner: "team" })).map((t) => t.title);
    expect(teamTitles).toEqual(expect.arrayContaining(["team mine", "teammate's"]));
    expect(teamTitles.every((x) => x !== "T")).toBe(true); // crm-l-page's tasks stay out
    expect((await all(team, { owner: "me" })).map((t) => t.id)).toEqual([mine.id]);
  });

  it("due=overdue|today|next7 follow the tenant time zone", async () => {
    const me = member("crm-l-tz");
    const [y, t0, t6, t7, y2] = [await day(-1), today, await day(6), await day(7), await day(-2)];
    await task(me, y, "yesterday");
    await task(me, t0, "today");
    await task(me, t6, "plus6");
    await task(me, t7, "plus7");
    await setTaskDone(me, { id: (await task(me, y2, "done late")).id, done: true });
    const titles = async (due: string, status = "open") => (await all(me, { due, status })).map((t) => t.title);
    expect(await titles("overdue")).toEqual(["yesterday"]);
    expect(await titles("overdue", "any")).toEqual(["yesterday"]); // overdue means open
    expect(await titles("today")).toEqual(["today"]);
    expect(await titles("next7")).toEqual(["today", "plus6"]);
    expect(await titles("any")).toEqual(["yesterday", "today", "plus6", "plus7"]);
    const page = await listTasks(me, { due: "overdue" });
    expect(page.today).toBe(today);
    expect(page.items[0]!.overdue).toBe(true);
  });

  it("garbage cursor is ValidationError on cursor", async () => {
    const me = member("crm-l-page");
    for (const cursor of ["garbage", Buffer.from(JSON.stringify(["2026-13-01", "x"])).toString("base64url"), Buffer.from("[1]").toString("base64url"), Buffer.from(JSON.stringify(["0000-01-01", "0190f100-0000-7000-8000-00000000000a"])).toString("base64url")]) {
      const e = await listTasks(me, { cursor }).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).issues[0]?.path[0]).toBe("cursor");
    }
  });
});

describe("subject readability and calendar", () => {
  it("a task whose subject the caller cannot read is dropped from listTasks and getTaskCalendar", async () => {
    const me = member("crm-l-hid");
    const own = (await createCompany(me, { name: "Mine" })).id;
    const visible = await task(me, today, "visible", own);
    await task(me, today, "hidden", companyId); // company owned by the tenant owner
    const narrowed = withGrant(me, "directory.company.read", "own");
    expect((await all(me, {})).length).toBe(2);
    expect((await all(narrowed, {})).map((t) => t.id)).toEqual([visible.id]);
    const cal = await getTaskCalendar(narrowed, { from: today, to: today });
    expect(cal.items.map((t) => t.id)).toEqual([visible.id]);
    expect(cal.items[0]!.subjectName).toBe("Mine");
  });

  it("getTaskCalendar returns tasks in range only, archived excluded, truncated at 500", async () => {
    const me = member("crm-l-cal");
    const [from, to] = [await day(10), await day(16)];
    const before = await task(me, await day(9), "before");
    const first = await task(me, from, "first");
    const done = await task(me, from, "done first day");
    await setTaskDone(me, { id: done.id, done: true });
    const last = await task(me, to, "last");
    await task(me, await day(17), "after");
    const gone = await task(me, await day(12), "archived");
    await archiveTask(me, { id: gone.id });
    const cal = await getTaskCalendar(me, { from, to });
    expect(cal.items.map((t) => t.title)).toEqual(["first", "done first day", "last"]);
    expect(cal).toMatchObject({ today, truncated: false });
    expect(cal.items.some((t) => t.id === before.id)).toBe(false);
    expect(cal.items.at(-1)!.id).toBe(last.id);
    expect(cal.items[0]!.id).toBe(first.id);

    // 501 tasks in range: raw insert (fast), the calendar caps at 500.
    await rows(
      `insert into activities (id, tenant_id, subject_type, subject_id, kind, body, owner_id, actor_user_id, title, due_date)
       select gen_random_uuid(), $1, 'company', $2, 'task', '{}', 'crm-l-big', 'crm-l-big', 'bulk ' || g, $3::date + (g % 7)
       from generate_series(1, 501) g`,
      [tenantId, companyId, from],
    );
    const big = await getTaskCalendar(member("crm-l-big"), { from, to });
    expect(big.items).toHaveLength(500);
    expect(big.truncated).toBe(true);
    expect((await getTaskCalendar(member("crm-l-big"), { from, to: from })).truncated).toBe(false);
  });
});
