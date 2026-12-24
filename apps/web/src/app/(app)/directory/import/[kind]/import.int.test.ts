import { fileURLToPath } from "node:url";
import { appDb, companies, people, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createFieldDefinition } from "@orbit/core/custom-fields";
import { t } from "@orbit/core/i18n";
import { toRawRows, validateRows } from "@orbit/module-directory/csv";
import { createOrganization } from "@orbit/module-org/service";
import { count } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ ctx: undefined as unknown }));
vi.mock("../../../../../lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
// The root vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("@/lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
vi.mock("@/lib/action-result", () => import("../../../../../lib/action-result"));
vi.mock("@/lib/settings-guard", () => import("../../../../../lib/settings-guard"));
vi.mock("@/components/directory/import/import-wizard", () => ({ ImportWizard: () => null }));

const { importCompaniesChunkAction, importPeopleChunkAction } = await import("./actions");
const { default: ImportPage } = await import("./page");

process.loadEnvFile(fileURLToPath(new URL("../../../../../../../../.env", import.meta.url)));

let db: Db;
let owner: RequestContext;
let viewer: RequestContext;

beforeAll(async () => {
  process.env.__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS = "true"; // what experimental.authInterrupts sets
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  const userId = `imp-page-${Date.now()}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [userId, `${userId}@x.com`]);
  const { tenantId } = await createOrganization({ userId, name: `Org ${userId}` });
  owner = { userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
  viewer = { ...owner, grants: defaultRoleGrants("viewer") };
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

const saved = () =>
  withTenant(owner.tenantId, async (tx) => ({
    companies: (await tx.select({ n: count() }).from(companies))[0]!.n,
    people: (await tx.select({ n: count() }).from(people))[0]!.n,
  }));

const page = (kind: string) => ImportPage({ params: Promise.resolve({ kind }) });

describe("import page", () => {
  it("is not found for an unknown kind", async () => {
    session.ctx = owner;
    await expect(page("deals")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  it("is forbidden without the create permission", async () => {
    session.ctx = viewer;
    for (const kind of ["companies", "people"]) {
      await expect(page(kind)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;403" });
    }
  });

  it("renders the wizard with the kind's action and list", async () => {
    session.ctx = owner;
    expect((await page("companies")).props).toMatchObject({ kind: "companies", importChunk: importCompaniesChunkAction, backHref: "/directory/companies" });
    expect((await page("people")).props).toMatchObject({ kind: "people", importChunk: importPeopleChunkAction, backHref: "/directory/people" });
  });
});

describe("import chunk actions", () => {
  it("refuses without the create permission", async () => {
    session.ctx = viewer;
    const before = await saved();
    expect(await importCompaniesChunkAction([{ name: "Nope", row: 2 }])).toMatchObject({ ok: false, toast: expect.any(String) });
    expect(await importPeopleChunkAction([{ firstName: "Nope", row: 2 }])).toMatchObject({ ok: false, toast: expect.any(String) });
    expect(await saved()).toEqual(before);
  });

  it.each([
    ["not an array", "rows"],
    ["missing", undefined],
    ["more than 1,000 rows", Array.from({ length: 1001 }, (_, i) => ({ name: "A", firstName: "A", row: i + 2 }))],
    ["an unknown key", [{ name: "A", firstName: "A", row: 2, ownerId: "someone" }]],
  ])("returns a failed result and saves nothing when rows are %s", async (_label, rows) => {
    session.ctx = owner;
    const before = await saved();
    expect(await importCompaniesChunkAction(rows)).toMatchObject({ ok: false });
    expect(await importPeopleChunkAction(rows)).toMatchObject({ ok: false });
    expect(await saved()).toEqual(before);
  });

  // Uses the client's own validateRows output, so what the wizard sends must pass the server schema again.
  it("saves a valid chunk and returns the counts", async () => {
    session.ctx = owner;
    const before = await saved();
    const companyRows = validateRows(
      "companies",
      toRawRows(
        {
          headers: [],
          rows: [["Acme", "Acme.test", "https://acme.test", "+44 1", "Retail", "1 High St", "Unit 2", "Leeds", "Yorks", "LS1", "GB"]],
        },
        ["name", "domain", "website", "phone", "industry", "addressLine1", "addressLine2", "city", "region", "postalCode", "country"],
      ),
    ).valid;
    expect(await importCompaniesChunkAction(companyRows)).toEqual({ ok: true, data: { created: 1, duplicateRows: [], unlinkedRows: [] } });

    const personRows = validateRows(
      "people",
      toRawRows(
        { headers: [], rows: [["Ann", "Ann@Acme.test", "acme.test"], ["Bob", "", "nowhere.test"]] },
        ["firstName", "email", "companyDomain"],
      ),
    ).valid;
    expect(await importPeopleChunkAction(personRows)).toEqual({ ok: true, data: { created: 2, duplicateRows: [], unlinkedRows: [3] } });
    expect(await saved()).toEqual({ companies: before.companies + 1, people: before.people + 2 });
  });

  // Last: the required fields stay on this tenant.
  it("says why when the tenant has a required custom field", async () => {
    session.ctx = owner;
    await createFieldDefinition(owner, { objectType: "company", label: "Code", type: "text", required: true });
    await createFieldDefinition(owner, { objectType: "person", label: "Code", type: "text", required: true });
    const failed = { ok: false, toast: t("directory.import.requiredCustomField") };
    expect(await importCompaniesChunkAction([{ name: "Acme", row: 2 }])).toMatchObject(failed);
    expect(await importPeopleChunkAction([{ firstName: "Ann", row: 2 }])).toMatchObject(failed);
  });
});
