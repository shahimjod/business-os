import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { appDb, auditLog, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createOrganization } from "@orbit/module-org/service";
import { createCompany, createPerson } from "@orbit/module-directory/service";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { toSearchParams } from "../../../components/directory/parse-view";
import { exportCompanies, exportPeople } from "../../../lib/directory-export";

// As directory-export.int.test.ts: only the session is faked.
const state = vi.hoisted(() => ({ ctx: undefined as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../../../lib/auth", () => ({ auth: { api: { getSession: async () => null } } }));
vi.mock("../../../lib/request-context", () => ({ getRequestContext: async () => state.ctx }));

process.loadEnvFile(fileURLToPath(new URL("../../../../../../.env", import.meta.url)));

let db: Db;
beforeAll(() => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
});
afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

async function tenant(): Promise<RequestContext> {
  const userId = `sel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, 'Selector', $2)`, [userId, `${userId}@x.com`]);
  const { tenantId } = await createOrganization({ userId, name: `Org ${userId}` });
  return { userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
}

/** First cells of the file the "Export selected" button asks for. */
async function selected(ctx: RequestContext, kind: "companies" | "people", ids: string[]) {
  state.ctx = ctx;
  const query = toSearchParams({ archived: false, sort: "name", dir: "asc", ids }, {});
  const res = await (kind === "companies" ? exportCompanies : exportPeople)(new Request(`http://app.test/directory/${kind}/export?${query}&org=${ctx.tenantId}`));
  return { status: res.status, names: (await res.text()).split("\r\n").slice(1).filter(Boolean).map((l) => l.split(",")[0]) };
}

it("exports only the chosen records that the caller may read, and audits them", async () => {
  const ctx = await tenant();
  const other = await tenant();
  const acme = await createCompany(ctx, { name: "Acme" });
  await createCompany(ctx, { name: "Beta" });
  const mate = await createCompany({ ...ctx, userId: other.userId }, { name: "Of a mate" });
  const foreign = await createCompany(other, { name: "Foreign" });
  const ann = await createPerson(ctx, { firstName: "Ann" });
  await createPerson(ctx, { firstName: "Bob" });
  const eve = await createPerson(other, { firstName: "Eve" });

  const ids = [acme.id, mate.id, foreign.id];
  expect(await selected(ctx, "companies", ids)).toEqual({ status: 200, names: ["Acme", "Of a mate"] });
  expect(await selected({ ...ctx, grants: [{ permission: "directory.company.read", scope: "own" }] }, "companies", ids)).toEqual({ status: 200, names: ["Acme"] });
  expect((await selected({ ...ctx, grants: [] }, "companies", ids)).status).toBe(403);
  expect(await selected(ctx, "companies", ["nope"])).toEqual({ status: 200, names: [] });
  expect(await selected(ctx, "people", [ann.id, eve.id])).toEqual({ status: 200, names: ["Ann"] });

  const entries = await withTenant(ctx.tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, "person.exported")));
  expect(entries.map((e) => e.after)).toMatchObject([{ count: 1, view: { ids: [ann.id, eve.id] } }]);
});
