import { fileURLToPath } from "node:url";
import { appDb, companies, people, type Db } from "@orbit/db";
import { defaultRoleGrants, lockUsage, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { createFieldDefinition } from "@orbit/core/custom-fields";
import { t } from "@orbit/core/i18n";
import { toRawRows, validateRows } from "@orbit/module-directory/csv";
import { createOrganization } from "@orbit/module-org/service";
import { count, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ ctx: undefined as unknown }));
vi.mock("../../../../../lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
// The root vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("@/lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
vi.mock("@/lib/action-result", () => import("../../../../../lib/action-result"));
vi.mock("@/lib/shown-org", () => import("../../../../../lib/shown-org"));
vi.mock("@/lib/settings-guard", () => import("../../../../../lib/settings-guard"));
vi.mock("@/components/directory/import/import-wizard", () => ({ ImportWizard: () => null }));

const { importCompaniesChunkAction, importPeopleChunkAction, previewCompaniesChunkAction, previewPeopleChunkAction } = await import("./actions");
const { default: ImportPage } = await import("./page");

process.loadEnvFile(fileURLToPath(new URL("../../../../../../../../.env", import.meta.url)));

let db: Db;
let owner: RequestContext;
let viewer: RequestContext;
let switched: RequestContext; // the same user after switching to a second organization

beforeAll(async () => {
  process.env.__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS = "true"; // what experimental.authInterrupts sets
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  const userId = `imp-page-${Date.now()}`;
  await db.$client.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [userId, `${userId}@x.com`]);
  const { tenantId } = await createOrganization({ userId, name: `Org ${userId}` });
  owner = { userId, tenantId, grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
  viewer = { ...owner, grants: defaultRoleGrants("viewer") };
  switched = { ...owner, tenantId: (await createOrganization({ userId, name: `Second ${userId}` })).tenantId };
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

const saved = (tenantId = owner.tenantId) =>
  withTenant(tenantId, async (tx) => ({
    companies: (await tx.select({ n: count() }).from(companies))[0]!.n,
    people: (await tx.select({ n: count() }).from(people))[0]!.n,
  }));

const page = (kind: string) => ImportPage({ params: Promise.resolve({ kind }) });

// As the wizard does on a page that shows the owner's organization.
const importCompaniesRows = (rows: unknown) => importCompaniesChunkAction(owner.tenantId, rows);
const importPeopleRows = (rows: unknown) => importPeopleChunkAction(owner.tenantId, rows);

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
    for (const kind of ["companies", "people"]) {
      const element = await page(kind);
      expect(element.props).toMatchObject({ kind, importChunk: expect.any(Function), backHref: `/directory/${kind}` });
      expect(element.key).toBe(`${owner.tenantId}:${kind}`);
    }
  });
});

describe("import chunk actions", () => {
  it("saves and compares nothing when the page shows another organization", async () => {
    session.ctx = switched;
    const before = [await saved(), await saved(switched.tenantId)];
    const failed = { ok: false, orgSwitched: true, toast: t("directory.import.orgSwitched") };
    expect(await importCompaniesRows([{ name: "Stray", row: 2 }])).toEqual(failed);
    expect(await importPeopleRows([{ firstName: "Stray", row: 2 }])).toEqual(failed);
    expect(await previewCompaniesChunkAction(owner.tenantId, [{ name: "Stray", row: 2 }])).toEqual(failed);
    expect(await previewPeopleChunkAction(owner.tenantId, [{ firstName: "Stray", row: 2 }])).toEqual(failed);
    // The shown organization is client input: it is only compared, never used as the tenant.
    expect(await importCompaniesChunkAction({ toString: () => switched.tenantId }, [{ name: "Stray", row: 2 }])).toEqual(failed);
    expect([await saved(), await saved(switched.tenantId)]).toEqual(before);
  });

  it("refuses without the create permission", async () => {
    session.ctx = viewer;
    const before = await saved();
    expect(await importCompaniesRows([{ name: "Nope", row: 2 }])).toMatchObject({ ok: false, toast: expect.any(String) });
    expect(await importPeopleRows([{ firstName: "Nope", row: 2 }])).toMatchObject({ ok: false, toast: expect.any(String) });
    expect(await saved()).toEqual(before);
  });

  const tooMany = (row: object) => Array.from({ length: 1001 }, (_, i) => ({ ...row, row: i + 2 }));

  // Separate rows per kind, so the only thing wrong with them is the thing named.
  it.each([
    ["not an array", "rows", "rows"],
    ["missing", undefined, undefined],
    ["more than 1,000 rows", tooMany({ name: "A" }), tooMany({ firstName: "A" })],
    ["an unknown key", [{ name: "A", row: 2, ownerId: "x" }], [{ firstName: "A", row: 2, ownerId: "x" }]],
  ])("returns a failed result and saves nothing when rows are %s", async (_label, companyRows, personRows) => {
    session.ctx = owner;
    const before = await saved();
    expect(await importCompaniesRows(companyRows)).toMatchObject({ ok: false });
    expect(await importPeopleRows(personRows)).toMatchObject({ ok: false });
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
    expect(await importCompaniesRows(companyRows)).toEqual({ ok: true, data: { created: 1, duplicateRows: [], unlinkedRows: [] } });

    const personRows = validateRows(
      "people",
      toRawRows(
        { headers: [], rows: [["Ann", "Ann@Acme.test", "acme.test"], ["Bob", "", "nowhere.test"]] },
        ["firstName", "email", "companyDomain"],
      ),
    ).valid;
    expect(await importPeopleRows(personRows)).toEqual({ ok: true, data: { created: 2, duplicateRows: [], unlinkedRows: [3] } });
    expect(await saved()).toEqual({ companies: before.companies + 1, people: before.people + 2 });
  });

  // Last: the required fields stay on this tenant.
  it("says why when the tenant has a required custom field", async () => {
    session.ctx = owner;
    await createFieldDefinition(owner, { objectType: "company", label: "Code", type: "text", required: true });
    await createFieldDefinition(owner, { objectType: "person", label: "Code", type: "text", required: true });
    const failed = { ok: false, toast: t("directory.import.requiredCustomField") };
    expect(await importCompaniesRows([{ name: "Acme", row: 2 }])).toMatchObject(failed);
    expect(await importPeopleRows([{ firstName: "Ann", row: 2 }])).toMatchObject(failed);
  });
});

describe("import page with required custom fields", () => {
  it("names them to the wizard, per kind, and ignores optional ones", async () => {
    await createFieldDefinition(switched, { objectType: "company", label: "Account code", type: "text", required: true });
    await createFieldDefinition(switched, { objectType: "company", label: "Optional note", type: "text" });
    session.ctx = switched;
    expect((await page("companies")).props).toMatchObject({ requiredFields: ["Account code"] });
    expect((await page("people")).props).toMatchObject({ requiredFields: [] });
    // Without the read permission the fields are not listed; the import itself still refuses.
    session.ctx = { ...switched, grants: [{ permission: "directory.company.create", scope: "all" }] };
    expect((await page("companies")).props).toMatchObject({ requiredFields: [] });
  });
});

describe("import limits", () => {
  it("answers busy while another chunk of the user runs", async () => {
    session.ctx = owner;
    await withTenant(owner.tenantId, async (tx) => {
      await lockUsage(tx, owner, "directory.import");
      expect(await importCompaniesRows([{ row: 2, name: "Busy" }])).toEqual({ ok: false, busy: true, toast: t("directory.import.busy") });
    });
  });

  it("says when to try again once the hourly limit is reached", async () => {
    session.ctx = owner;
    await withTenant(owner.tenantId, (tx) =>
      tx.execute(sql`insert into usage_counters (tenant_id, user_id, action, window_start, used) values (${owner.tenantId}, ${owner.userId}, 'directory.import', now() - interval '30 minutes', 50000)
        on conflict (tenant_id, user_id, action) do update set window_start = excluded.window_start, used = excluded.used`),
    );
    const before = await saved();
    expect(await importPeopleRows([{ row: 2, firstName: "Late" }])).toEqual({ ok: false, toast: t("directory.import.limitReached", { count: 30, limit: "50,000" }) });
    expect(await saved()).toEqual(before);
  });
});
