import { fileURLToPath } from "node:url";
import { count } from "drizzle-orm";
import { appDb, auditLog, memberships, type Db } from "@orbit/db";
import { defaultRoleGrants, withTenant, type RequestContext } from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { t } from "@orbit/core/i18n";
import { createDeal, listPipelines } from "@orbit/module-crm/service";
import { createCompany } from "@orbit/module-directory/service";
import { createOrganization, listRoles } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "./action-result";

const session = vi.hoisted(() => ({ ctx: undefined as unknown }));
vi.mock("./request-context", () => ({ getRequestContext: async () => session.ctx }));
// The root vitest config has no "@/" alias, so each aliased import is pointed at its real file here.
vi.mock("@/lib/request-context", () => ({ getRequestContext: async () => session.ctx }));
vi.mock("@/lib/action-result", () => import("./action-result"));
vi.mock("@/lib/shown-org", () => import("./shown-org"));
vi.mock("@/lib/tax-percent", () => import("./tax-percent"));
vi.mock("@/lib/invite-mail", () => ({ sendInviteEmail: async () => {} }));
vi.mock("@/lib/mailer", () => ({ sendMail: async () => {} }));
vi.mock("@/components/custom-fields/errors", () => import("../components/custom-fields/errors"));
vi.mock("@/components/directory/parse-view", () => import("../components/directory/parse-view"));

const { createDealAction } = await import("../app/(app)/crm/deals/actions");
const { archiveDealAction, saveDealAction } = await import("../app/(app)/crm/deals/[id]/actions");
const { createNoteAction, createTaskAction } = await import("../app/(app)/crm/tasks/actions");
const { bulkSetCompanyOwnerAction, createCompanyAction } = await import("../app/(app)/directory/companies/actions");
const { addPersonAction, saveCompanyAction } = await import("../app/(app)/directory/companies/[id]/actions");
const { createPersonAction } = await import("../app/(app)/directory/people/actions");
const { saveViewAction } = await import("../app/(app)/directory/views-actions");
const { setCurrencyEnabledAction } = await import("../app/(app)/settings/currencies/actions");
const { createFieldAction } = await import("../app/(app)/settings/custom-fields/actions");
const { changeMemberRoleAction, inviteMemberAction, removeMemberAction } = await import("../app/(app)/settings/members/actions");
const { updateOrganizationAction } = await import("../app/(app)/settings/organization/actions");
const { createPipelineAction, saveStageAction } = await import("../app/(app)/settings/pipelines/actions");
const { saveTaxRateAction } = await import("../app/(app)/settings/tax-rates/actions");
const { createTeamAction } = await import("../app/(app)/settings/teams/actions");

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let db: Db;
/** The session's organization; the page may still show `shown`, where the same user and colleague are members too. */
let active: RequestContext;
let shown: string;
let colleague: string;
let companyId: string;
let dealId: string;
let pipelineId: string;
let roleId: string;

beforeAll(async () => {
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  const userId = `shown-${Date.now()}`;
  colleague = `${userId}-2`;
  for (const id of [userId, colleague]) await db.$client.query(`insert into "user" (id, name, email) values ($1, 'U', $2)`, [id, `${id}@x.com`]);
  const newOrg = async (name: string) => {
    const { tenantId } = await createOrganization({ userId, name });
    await withTenant(tenantId, (tx) => tx.insert(memberships).values({ tenantId, userId: colleague }));
    return tenantId;
  };
  shown = await newOrg("Shown");
  active = { userId, tenantId: await newOrg("Active"), grants: defaultRoleGrants("owner"), teamUserIds: [], via: "ui" };
  session.ctx = active;
  companyId = (await createCompany(active, { name: "Subject" })).id;
  dealId = (await createDeal(active, { name: "Deal" })).id;
  pipelineId = (await listPipelines(active, {}))[0]!.id;
  roleId = (await listRoles(active, {})).find((r) => r.key === "member")!.id;
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
});

/** Every mutation writes an audit entry, so equal counts mean that nothing was written. */
const writes = () =>
  Promise.all([shown, active.tenantId].map((id) => withTenant(id, async (tx) => (await tx.select({ n: count() }).from(auditLog))[0]!.n)));

const person = { firstName: "Ann", lastName: "", email: "", jobTitle: "", customFields: {} };
const taxRate = { name: "Sales tax", rate: "7.25", inclusive: false, compound: false, reverseCharge: false, regionTag: "" };

// All input is valid in the active organization, so only the shown organization can be the reason for a refusal.
const ACTIONS: [string, (org: string) => Promise<ActionResult<unknown>>][] = [
  ["a company", (org) => createCompanyAction(org, { name: "Stray", domain: "", website: "", phone: "", industry: "", customFields: {}, ownerId: null })],
  ["a person", (org) => createPersonAction(org, { ...person, phone: "", companyId: null })],
  ["a person of a company", (org) => addPersonAction(org, { ...person, companyId })],
  [
    "a deal",
    (org) => createDealAction(org, { name: "Stray", amount: null, currency: null, pipelineId: null, stageId: null, companyId: null, personId: null, expectedCloseDate: "", customFields: {} }),
  ],
  ["a note", (org) => createNoteAction(org, { subjectType: "company", subjectId: companyId, text: "Stray" })],
  ["a task", (org) => createTaskAction(org, { subjectType: "company", subjectId: companyId, title: "Stray", dueDate: "2027-01-01" })],
  ["a saved view", (org) => saveViewAction(org, "companies", "Stray", false, "q=a")],
  ["a custom field", (org) => createFieldAction(org, { objectType: "company", type: "text", label: "Stray", helpText: null, required: false })],
  ["a pipeline", (org) => createPipelineAction(org, "Stray")],
  ["a stage", (org) => saveStageAction(org, { pipelineId, name: "Stray", probability: "10", kind: "open" })],
  ["a tax rate", (org) => saveTaxRateAction(org, taxRate)],
  ["a team", (org) => createTeamAction(org, "Stray")],
  ["an invitation", (org) => inviteMemberAction(org, { email: `stray-${Date.now()}@x.com`, roleId })],
  ["a currency, named by its code", (org) => setCurrencyEnabledAction(org, "JPY", true)],
  ["the organization profile", (org) => updateOrganizationAction(org, { name: "Renamed", baseCurrency: "USD", timeZone: "UTC", fiscalYearStartMonth: 4 })],
  // Records of the active organization: a page can show them under the header of the other one.
  ["a company's fields", (org) => saveCompanyAction(org, companyId, { phone: "+44 1" })],
  ["a company's owner, in bulk", (org) => bulkSetCompanyOwnerAction(org, [companyId], colleague)],
  ["a deal's fields", (org) => saveDealAction(org, dealId, { name: "Changed" })],
  ["a deal's archive", (org) => archiveDealAction(org, dealId)],
  ["a member's role", (org) => changeMemberRoleAction(org, colleague, roleId)],
  ["a membership, named by the user", (org) => removeMemberAction(org, colleague, active.userId!)],
];

describe("a page that shows another organization than the active one", () => {
  it.each(ACTIONS)("cannot write %s", async (_label, act) => {
    const before = await writes();
    expect(await act(shown)).toEqual({ ok: false, orgSwitched: true, toast: t("errors.orgSwitched") });
    expect(await writes()).toEqual(before);

    expect(await act(active.tenantId)).toMatchObject({ ok: true });
    const after = await writes();
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBeGreaterThan(before[1]!);
  });
});
