import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DealDetails } from "./deal-details";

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
vi.mock("../actions", () => ({}));
vi.mock("../../../directory/people/actions", () => ({}));

it("shows the expected close date like the deals list", () => {
  const html = renderToStaticMarkup(
    createElement(DealDetails, {
      deal: { id: "d", name: "Deal", amount: 100n, currency: "USD", expectedCloseDate: "2027-01-20", stageId: "s", company: { id: null, name: null }, person: { id: null, name: null } },
      stages: [],
      ownerName: null,
      currencies: ["USD"],
      custom: { fields: { defs: [], currencies: { base: null, codes: [] }, timeZone: "UTC" }, form: {}, texts: {} },
      canEdit: false,
    }),
  );
  expect(html).toContain("Jan 20, 2027");
  expect(html).not.toContain("2027-01-20");
});
