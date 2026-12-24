import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import DealPage from "./page";

const deal = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({ notFound: () => {} }));
vi.mock("@orbit/module-crm/service", () => ({ getDeal: async () => deal.current, getRecordActivities: async () => null }));
vi.mock("@orbit/module-crm/timeline", () => ({ getDealTimeline: async () => ({ items: [] }) }));
vi.mock("@/lib/settings-guard", () => ({ guardPage: async () => ({ ctx: { grants: new Map() }, can: () => false }) }));
vi.mock("@/lib/directory", () => ({ loadMemberOptions: async () => [] }));
vi.mock("@/components/directory/members", () => ({ memberNameMap: () => new Map() }));
vi.mock("@/components/crm/money", () => import("../../../../../components/crm/money"));
vi.mock("@/components/module/record-page", () => import("../../../../../components/module/record-page"));
vi.mock("@/components/module/record-activity", () => ({ RecordActivity: () => null }));
vi.mock("@/components/crm/record-notes", () => ({ RecordNotes: () => null }));
vi.mock("@/components/crm/record-tasks", () => ({ RecordTasks: () => null }));
vi.mock("../load", () => ({ loadCurrencies: async () => ({ codes: ["USD"] }) }));
vi.mock("./deal-actions", () => ({ DealActions: () => null }));
vi.mock("./deal-details", () => ({ DealDetails: () => null }));

const stage = { id: "s", name: "Lost" };
const base = {
  id: "d", name: "Deal", amount: 100n, currency: "USD", expectedCloseDate: null, stageId: "s", stage, pipeline: { stages: [stage] },
  ownerId: "u", status: "lost", lostReason: null, archivedAt: null, canChange: true,
  companyId: null, companyName: null, personId: null, personName: null,
};

const render = async () => renderToStaticMarkup(createElement(Fragment, null, await DealPage({ params: Promise.resolve({ id: "d" }) })));

beforeEach(() => {
  deal.current = { ...base };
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
