import type { RequestContext, Scope } from "@orbit/core";
import { createCompany, createPerson } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal, createTask, getTaskCalendar, listTasks } from "../src/service";
import { addMember, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let member: RequestContext;
let other: RequestContext;

const DUE = "2030-05-10";
const limited = (ctx: RequestContext, permission: string, scope?: Scope): RequestContext => ({
  ...ctx,
  grants: [...ctx.grants.filter((g) => g.permission !== permission), ...(scope ? [{ permission, scope }] : [])],
});
/** Titles found by the list, after checking that the calendar finds the same. */
async function found(ctx: RequestContext, q: string): Promise<string[]> {
  const titles = (await listTasks(ctx, { owner: "any", q })).items.map((t) => t.title).sort();
  const cal = await getTaskCalendar(ctx, { from: DUE, to: DUE, owner: "any", q });
  expect(cal.items.map((t) => t.title).sort()).toEqual(titles);
  return titles;
}

beforeAll(async () => {
  env = await startEnv(["crm-s-owner", "crm-s-member", "crm-s-other"]);
  const { tenantId } = await createOrganization({ userId: "crm-s-owner", name: "CRM S A" });
  await addMember(env.owner, tenantId, "crm-s-member");
  await env.owner.query(`update "user" set name = 'Mona Member' where id = 'crm-s-member'`);
  owner = mk("crm-s-owner", tenantId, "owner");
  member = mk("crm-s-member", tenantId, "member");
  other = mk("crm-s-other", (await createOrganization({ userId: "crm-s-other", name: "CRM S B" })).tenantId, "owner");

  const task = (ctx: RequestContext, subjectType: string, subjectId: string, title: string, extra: object = {}) =>
    createTask(ctx, { subjectType, subjectId, title, dueDate: DUE, ...extra });
  const company = (await createCompany(owner, { name: "Initech" })).id;
  const person = (await createPerson(owner, { firstName: "Asha", lastName: "Rao" })).id;
  const deal = (await createDeal(owner, { name: "Big expansion" })).id;
  await task(owner, "company", company, "Call 100%");
  await task(owner, "person", person, "Send_offer");
  await task(owner, "deal", deal, "Prepare demo");
  await task(owner, "company", company, "Delegated", { ownerId: "crm-s-member" });
  const foreign = (await createCompany(other, { name: "Initech" })).id;
  await task(other, "company", foreign, "Foreign call");
}, 60_000);

afterAll(() => stopEnv(env));

describe("task search", () => {
  it.each([
    ["the title", "CALL", ["Call 100%"]],
    ["the assignee", "mona", ["Delegated"]],
    ["the company", "initech", ["Call 100%", "Delegated"]],
    ["the person, first and last name", "asha rao", ["Send_offer"]],
    ["the deal", "expansion", ["Prepare demo"]],
    ["% as text", "%", ["Call 100%"]],
    ["_ as text", "_", ["Send_offer"]],
    ["nothing", "zzz", []],
  ])("matches %s", async (_what, q, titles) => {
    expect(await found(owner, q)).toEqual(titles);
  });

  it("ignores surrounding spaces; only spaces is no search", async () => {
    expect(await found(owner, "  demo ")).toEqual(["Prepare demo"]);
    expect(await found(owner, "   ")).toHaveLength(4);
  });

  it("stays within the organization", async () => {
    expect(await found(other, "initech")).toEqual(["Foreign call"]);
  });

  it("only narrows the tasks the caller may read", async () => {
    const own = limited(member, "crm.task.read", "own");
    expect(await found(own, "initech")).toEqual(["Delegated"]);
  });

  it.each([
    ["directory.company.read", "initech", "call"],
    ["directory.person.read", "asha", "send"],
    ["crm.deal.read", "expansion", "demo"],
  ])("a linked record hidden by %s matches neither by its name nor by the title", async (permission, name, title) => {
    expect(await found(member, name)).not.toEqual([]);
    for (const ctx of [limited(member, permission, "own"), limited(member, permission)]) {
      for (const q of [name, title]) {
        expect(await found(ctx, q)).toEqual([]);
        // The cursor must not tell either: a dropped row after the page query would still give one.
        expect((await listTasks(ctx, { owner: "any", q, limit: 1 })).nextCursor).toBeNull();
      }
    }
  });

  it("pages with a search, without gaps", async () => {
    const first = await listTasks(owner, { owner: "any", q: "initech", limit: 1 });
    expect(first.items).toHaveLength(1);
    const second = await listTasks(owner, { owner: "any", q: "initech", limit: 1, cursor: first.nextCursor! });
    expect([...first.items, ...second.items].map((t) => t.title).sort()).toEqual(["Call 100%", "Delegated"]);
    expect(second.nextCursor).toBeNull();
  });
});
