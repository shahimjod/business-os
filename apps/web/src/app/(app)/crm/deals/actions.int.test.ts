import { fileURLToPath } from "node:url";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createDeal } from "@orbit/module-crm/service";
import { archiveCompany, createCompany, createPerson } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ ctx: undefined as unknown }));
vi.mock("../../../../lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
// The vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("@/lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
vi.mock("@/lib/action-result", () => import("../../../../lib/action-result"));
vi.mock("@/lib/shown-org", () => import("../../../../lib/shown-org"));
vi.mock("@/components/custom-fields/errors", () => import("../../../../components/custom-fields/errors"));
const { loadMoreDealsAction, searchPeopleAction } = await import("./actions");

process.loadEnvFile(fileURLToPath(new URL("../../../../../../../.env", import.meta.url)));
let db: Db;
beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});
afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

it("a person brings their company along, but not an archived one: the company picker does not offer it either", async () => {
  const userId = `fill-${Date.now()}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [userId, `${userId}@x.com`]);
  const ctx: RequestContext = { userId, tenantId: (await createOrganization({ userId, name: "Fill" })).tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
  const [acme, old] = [await createCompany(ctx, { name: "Acme" }), await createCompany(ctx, { name: "Old" })];
  const ann = await createPerson(ctx, { firstName: "Ann", companyId: acme.id });
  const bob = await createPerson(ctx, { firstName: "Bob", companyId: old.id });
  await archiveCompany(ctx, { id: old.id });
  session.ctx = ctx;
  expect(await searchPeopleAction("ann")).toEqual([{ value: ann.id, label: "Ann", company: { value: acme.id, label: "Acme" } }]);
  expect(await searchPeopleAction("bob")).toEqual([{ value: bob.id, label: "Bob" }]);
});

it("Load more adds no deals of another organization than the one on the page", async () => {
  const userId = `more-${Date.now()}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [userId, `${userId}@x.com`]);
  const shown = (await createOrganization({ userId, name: "Shown" })).tenantId;
  const ctx: RequestContext = { userId, tenantId: (await createOrganization({ userId, name: "Active" })).tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
  await createDeal(ctx, { name: "Active deal" });
  session.ctx = ctx;
  expect(await loadMoreDealsAction(shown, {}, undefined as never)).toMatchObject({ ok: false, orgSwitched: true });
  const own = await loadMoreDealsAction(ctx.tenantId, {}, undefined as never);
  expect(own).toMatchObject({ ok: true, data: { items: [{ name: "Active deal" }], nextCursor: null } });
});
