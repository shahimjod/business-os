import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import DealPage from "./page";

const deal = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

const archivedAt = vi.hoisted(() => ({ company: null as Date | null, person: null as Date | null }));
vi.mock("@orbit/module-directory/service", () => ({ getCompany: async () => ({ archivedAt: archivedAt.company }), getPerson: async () => ({ archivedAt: archivedAt.person }) }));
vi.mock("next/navigation", () => ({ notFound: () => {} }));
vi.mock("@orbit/module-crm/service", () => ({ getDeal: async () => deal.current, getRecordActivities: async () => null }));
vi.mock("@orbit/module-crm/timeline", () => ({ getDealTimeline: async () => ({ items: [] }) }));
vi.mock("@/lib/settings-guard", () => ({ guardPage: async () => ({ ctx: { grants: new Map() }, can: () => false }) }));
vi.mock("@/lib/directory", () => ({ loadMemberOptions: async () => [] }));
vi.mock("@/components/directory/members", () => ({ memberNameMap: () => new Map() }));
vi.mock("@/components/crm/link-options", () => import("../../../../../components/crm/link-options"));
vi.mock("@/components/crm/money", () => import("../../../../../components/crm/money"));
vi.mock("@/components/module/record-page", () => import("../../../../../components/module/record-page"));
vi.mock("@/components/module/record-activity", () => ({ RecordActivity: () => null }));
vi.mock("@/components/crm/record-notes", () => ({ RecordNotes: () => null }));
vi.mock("@/components/crm/record-tasks", () => ({ RecordTasks: () => null }));
vi.mock("../load", () => ({ loadCurrencies: async () => ({ codes: ["USD"] }) }));
vi.mock("./deal-actions", () => ({ DealActions: () => null }));
vi.mock("@/components/custom-fields/load", () => ({ loadCustomFieldsAndLabels: async () => ({ fields: { defs: [] }, labels: {} }), recordCustomFields: () => ({}) }));
type Linked = { name: string | null; archived: boolean };
vi.mock("./deal-details", () => ({
  DealDetails: ({ deal: d }: { deal: { company: Linked; person: Linked; companyHidden: boolean } }) => (d.companyHidden ? "hidden company" : "") + [d.company, d.person].map((l) => (l.archived ? `Archived ${l.name}` : "")).join(),
}));

const stage = { id: "s", name: "Lost" };
const base = {
  id: "d", name: "Deal", amount: 100n, currency: "USD", expectedCloseDate: null, stageId: "s", stage, pipeline: { stages: [stage] },
  ownerId: "u", status: "lost", lostReason: null, archivedAt: null, canChange: true,
  companyId: null, companyName: null, companyHidden: false, personId: null, personName: null, today: "2027-01-02",
};

const render = async () => renderToStaticMarkup(createElement(Fragment, null, await DealPage({ params: Promise.resolve({ id: "d" }) })));

beforeEach(() => {
  deal.current = { ...base };
  Object.assign(archivedAt, { company: null, person: null });
});

it("shows the lost reason of a lost deal as text, keeping its lines", async () => {
  deal.current.lostReason = "Price too high\n<b>chose a rival</b>";
  const html = await render();
  expect(html).toContain("Lost reason");
  expect(html).toContain("Price too high\n&lt;b&gt;chose a rival&lt;/b&gt;");
  expect(html).toContain("whitespace-pre-wrap");
});

it("shows no lost reason block without a reason or on a deal that is not lost", async () => {
  expect(await render()).not.toContain("Lost reason");
  Object.assign(deal.current, { status: "open", lostReason: "stale" });
  expect(await render()).not.toContain("stale");
});

it("marks an archived company and person, and only those", async () => {
  Object.assign(deal.current, { companyId: "c", companyName: "Acme", personId: "p", personName: "Pat" });
  expect(await render()).not.toContain("Archived");
  archivedAt.company = new Date();
  expect((await render()).match(/Archived/g)).toHaveLength(1);
  archivedAt.person = new Date();
  expect((await render()).match(/Archived/g)).toHaveLength(2);
});

it("tells only a caller who may edit the deal that a company is linked they cannot see", async () => {
  deal.current.companyHidden = true;
  expect(await render()).toContain("hidden company");
  deal.current.canChange = false;
  expect(await render()).not.toContain("hidden company");
});
