import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DealDetails, type DealForm } from "./deal-details";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
vi.mock("@/components/shell/shown-org", () => import("../../../../../components/shell/shown-org"));
// The unit project has no "@/" alias, so point the real modules at their files.
vi.mock("@/components/crm/money", () => import("../../../../../components/crm/money"));
vi.mock("@/components/module/record-activity", () => import("../../../../../components/module/record-activity"));
vi.mock("@/components/custom-fields/values", () => import("../../../../../components/custom-fields/values"));
vi.mock("@/components/custom-fields/custom-field-input", () => ({ CustomFieldInputs: () => null }));
vi.mock("@/components/custom-fields/custom-field-value", () => ({ CustomFieldValues: () => null }));
vi.mock("./actions", () => ({ saveDealAction: null, moveStageAction: null }));
vi.mock("../deal-links", () => ({ DealLinks: () => null }));
vi.mock("@/components/crm/link-options", () => import("../../../../../components/crm/link-options"));

const none = { id: null, name: null, archived: false };
const render = (deal: Partial<DealForm> = {}) =>
  renderToStaticMarkup(
    createElement(DealDetails, {
      deal: { id: "d", name: "Deal", amount: 100n, currency: "USD", expectedCloseDate: "2027-01-20", stageId: "s", open: true, company: none, person: none, companyHidden: false, ...deal },
      today: "2027-01-20",
      canCreateLinks: { company: false, person: false },
      stages: [],
      ownerName: null,
      currencies: ["USD"],
      custom: { fields: { defs: [], currencies: { base: null, codes: [] }, timeZone: "UTC" }, form: {}, texts: {} },
      canEdit: false,
    }),
  );

it("shows the expected close date like the deals list", () => {
  const html = render();
  expect(html).toContain("Jan 20, 2027");
  expect(html).not.toContain("2027-01-20");
});

it("links the company and the person once, and marks the archived ones", () => {
  const html = render({ company: { id: "c", name: "Acme", archived: false }, person: { id: "p", name: "Ann Lee", archived: true } });
  expect(html).toContain('href="/directory/companies/c"');
  expect(html).toContain('href="/directory/people/p"');
  expect(html).toContain("Person");
  expect(html).not.toContain("Contact");
  expect(html.match(/Archived/g)).toHaveLength(1);
});

it("marks an open deal past due after its date, in the organization's time zone", () => {
  expect(render()).not.toContain("Past due");
  expect(render({ expectedCloseDate: "2027-01-19" })).toContain("Past due");
  expect(render({ expectedCloseDate: "2027-01-19", open: false })).not.toContain("Past due");
});
