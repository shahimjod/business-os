import { ForbiddenError, UsageLimitError, type RequestContext } from "@orbit/core";
import { consumeExport, createCompany, createPerson } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, expect, it } from "vitest";
import { countDealExport, createDeal, DEAL_EXPORT_LIMITS, dealViewQuery, getBoard, getDeal, listDeals, recordDealExport } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let member: RequestContext;
let outsider: RequestContext;
const view = dealViewQuery.parse({});
const ownReads = (ctx: RequestContext): RequestContext => ({
  ...ctx,
  grants: ctx.grants.map((g) => (g.permission.endsWith(".read") ? { ...g, scope: "own" as const } : g)),
});

beforeAll(async () => {
  env = await startEnv(["crm-x-owner", "crm-x-member", "crm-x-out"]);
  const a = await createOrganization({ userId: "crm-x-owner", name: "CRM X A" });
  const b = await createOrganization({ userId: "crm-x-out", name: "CRM X B" });
  await addMember(env.owner, a.tenantId, "crm-x-member");
  owner = mk("crm-x-owner", a.tenantId, "owner");
  member = mk("crm-x-member", a.tenantId, "member");
  outsider = mk("crm-x-out", b.tenantId, "owner");
});
afterAll(() => stopEnv(env));

const audits = (tenantId: string) =>
  asTenant(env.owner, tenantId, async (c) => (await c.query("select after, tenant_id from audit_log where action = 'deal.exported'")).rows);

it("counting and recording an export need crm.deal.read; the entry stays in the caller's organization", async () => {
  // The owner role holds "*", so the grants are replaced, not filtered.
  const blind: RequestContext = { ...owner, grants: [{ permission: "directory.company.read", scope: "all" }] };
  await expect(countDealExport(blind, {})).rejects.toBeInstanceOf(ForbiddenError);
  await expect(recordDealExport(blind, { count: 1, view })).rejects.toBeInstanceOf(ForbiddenError);

  await recordDealExport(owner, { count: 3, view: { ...view, q: "x" } });
  const mine = await audits(owner.tenantId);
  expect(mine).toHaveLength(1);
  expect(mine[0].after).toMatchObject({ count: 3, view: { q: "x" } });
  expect(await audits(outsider.tenantId)).toEqual([]);
});

it("deals, companies and people share one hourly export limit per user", async () => {
  await consumeExport(owner, "companies");
  for (let i = 1; i < DEAL_EXPORT_LIMITS.exportsPerHour; i++) await countDealExport(owner, {});
  await expect(countDealExport(owner, {})).rejects.toBeInstanceOf(UsageLimitError);
  await countDealExport(outsider, {});
});

it("today is the organization's date, also where it is not the UTC date", async () => {
  const dayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  // UTC+14 and UTC-11: at every moment at least one of them has another date than UTC.
  const zones = ["Pacific/Kiritimati", "Pacific/Pago_Pago"];
  expect(zones.some((z) => dayIn(z) !== dayIn("UTC"))).toBe(true);
  const deal = await createDeal(outsider, { name: "Zone" });
  for (const zone of zones) {
    await env.owner.query("update tenants set time_zone = $1 where id = $2", [zone, outsider.tenantId]);
    expect((await listDeals(outsider, {})).today).toBe(dayIn(zone));
    expect((await getBoard(outsider, {})).today).toBe(dayIn(zone));
    expect((await getDeal(outsider, { id: deal.id })).today).toBe(dayIn(zone));
  }
});

it("the list names the person only for a caller who may read them, and every read carries the organization's date", async () => {
  const person = await createPerson(owner, { firstName: "Ann", lastName: "Lee" });
  const company = await createCompany(owner, { name: "Hidden Co" });
  const linked = await createDeal(owner, { name: "Linked", personId: person.id, companyId: company.id });
  const day = /^\d{4}-\d{2}-\d{2}$/;

  const page = await listDeals(owner, {});
  expect(page.items.find((d) => d.id === linked.id)).toMatchObject({ personId: person.id, personName: "Ann Lee" });
  expect(page.today).toMatch(day);
  expect((await getBoard(owner, {})).today).toBe(page.today);
  expect(await getDeal(owner, { id: linked.id })).toMatchObject({ companyHidden: false, today: page.today });

  // Sees every deal, but only own companies and people.
  const narrow = { ...ownReads(member), grants: [...ownReads(member).grants.filter((g) => g.permission !== "crm.deal.read"), { permission: "crm.deal.read", scope: "all" as const }] };
  expect((await listDeals(narrow, {})).items.find((d) => d.id === linked.id)).toMatchObject({ personId: null, personName: null });
  // The company's id as a filter does not tell which deals belong to it.
  expect((await listDeals(owner, { company: company.id })).items).toHaveLength(1);
  expect((await listDeals(narrow, { company: company.id })).items).toEqual([]);
  expect(await getDeal(narrow, { id: linked.id })).toMatchObject({ companyId: null, companyName: null, companyHidden: true });
});
