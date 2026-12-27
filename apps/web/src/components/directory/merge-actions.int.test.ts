import { fileURLToPath } from "node:url";
import { appDb, type Db } from "@orbit/db";
import { defaultRoleGrants, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { t } from "@orbit/core/i18n";
import { createCompany, createPerson, getCompanyMerge, getPersonMerge } from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ ctx: undefined as unknown }));
// The root vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("../../lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
vi.mock("@/lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
vi.mock("@/lib/action-result", () => import("../../lib/action-result"));
vi.mock("@/lib/shown-org", () => import("../../lib/shown-org"));
vi.mock("@/components/custom-fields/errors", () => import("../custom-fields/errors"));

const companyActions = await import("../../app/(app)/directory/companies/actions");
const personActions = await import("../../app/(app)/directory/people/actions");

process.loadEnvFile(fileURLToPath(new URL("../../../../../.env", import.meta.url)));

let db: Db;
let owner: RequestContext;

beforeAll(async () => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  const userId = `merge-${Date.now()}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [userId, `${userId}@x.com`]);
  const { tenantId } = await createOrganization({ userId, name: "Merge actions" });
  owner = { userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

const forbidden = { ok: false, toast: t("errors.forbidden") };
const switched = { ok: false, orgSwitched: true, toast: t("errors.orgSwitched") };

describe.each([
  ["company", () => createCompany(owner, { name: "Acme" }), getCompanyMerge, companyActions.mergeCompaniesAction, companyActions.undoCompanyMergeAction],
  ["person", () => createPerson(owner, { firstName: "Ada" }), getPersonMerge, personActions.mergePeopleAction, personActions.undoPersonMergeAction],
] as const)("%s merge actions", (_kind, create, info, merge, undo) => {
  it("refuse a Member and another shown organization, for merge and undo", async () => {
    const [kept, merged] = [(await create()).id, (await create()).id];
    const asMember = () => (session.ctx = { ...owner, grants: defaultRoleGrants("member") });
    const state = async () => !!(await info(owner, { id: merged }));
    const refusals = async (action: typeof merge, merged_: boolean) => {
      asMember();
      expect(await action(owner.tenantId, kept, merged)).toMatchObject(forbidden);
      session.ctx = owner;
      expect(await action("00000000-0000-0000-0000-000000000000", kept, merged)).toEqual(switched);
      expect(await state()).toBe(merged_);
    };

    await refusals(merge, false);
    expect(await merge(owner.tenantId, kept, merged)).toMatchObject({ ok: true });
    await refusals(undo, true);
    expect(await undo(owner.tenantId, kept, merged)).toMatchObject({ ok: true });
    expect(await state()).toBe(false);
  });
});
