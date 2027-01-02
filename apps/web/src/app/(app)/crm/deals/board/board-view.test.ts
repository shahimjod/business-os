import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { BoardView } from "./board-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
// The unit project has no "@/" alias, so point the real modules at their files.
vi.mock("@/components/crm/link-options", () => import("../../../../../components/crm/link-options"));
vi.mock("@/components/crm/money", () => import("../../../../../components/crm/money"));
vi.mock("@/components/crm/board-state", () => import("../../../../../components/crm/board-state"));
vi.mock("@/components/custom-fields/custom-filters", () => import("../../../../../components/custom-fields/custom-filters"));
vi.mock("@/components/custom-fields/values", () => import("../../../../../components/custom-fields/values"));
vi.mock("@/components/directory/parse-view", () => import("../../../../../components/directory/parse-view"));
vi.mock("@/components/directory/use-list-view", () => import("../../../../../components/directory/use-list-view"));
vi.mock("@/components/shell/shown-org", () => import("../../../../../components/shell/shown-org"));
vi.mock("@/components/use-return-focus", () => import("../../../../../components/use-return-focus"));
vi.mock("./actions", () => ({ moveDealAction: () => {} }));
vi.mock("../new-deal-dialog", () => ({ NewDealDialog: () => null }));

const board = {
  pipeline: { id: "p1", name: "Sales" },
  pipelines: [{ id: "p1", name: "Sales" }],
  columns: [{ id: "s1", name: "Lead", position: 0, probabilityBps: 1000, kind: "open" as const, count: 30, totals: [], cards: [] }],
  today: "2027-01-02",
};
const render = (type: "text" | "boolean", cf?: string[], newDeal?: { pipelines: []; currencies: { base: null; codes: [] }; canCreateLinks: { company: boolean; person: boolean } }) =>
  renderToStaticMarkup(
    createElement(BoardView, {
      board,
      newDeal,
      pipeline: undefined,
      cf,
      fields: { defs: [{ key: "vip", label: "VIP", type, helpText: null, required: false, options: null }], currencies: { base: null, codes: [] }, timeZone: "UTC" },
    }),
  );

it("the View all link carries the filter", () => {
  expect(render("boolean", ["vip:true"])).toContain('href="/crm/deals?stage=s1&amp;cf=vip%3Atrue"');
  expect(render("boolean")).toContain('href="/crm/deals?stage=s1"');
});

it("shows the filter group only when a field can be filtered", () => {
  expect(render("boolean")).toContain("<fieldset");
  expect(render("text")).not.toContain("<fieldset");
});

// A link to the list would drop the board's filters: the dialog opens on the board itself.
it("New deal is a button on the board, not a link to the list", () => {
  const html = render("boolean", ["vip:true"], { pipelines: [], currencies: { base: null, codes: [] }, canCreateLinks: { company: false, person: false } });
  expect(html).toContain("New deal");
  expect(html).not.toContain("new=1");
  expect(render("boolean")).not.toContain("New deal");
});
