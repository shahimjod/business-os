import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { t } from "@orbit/core/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toTaxRateRow } from "./rows";

const service = vi.hoisted(() => ({ createTaxRate: vi.fn(async () => ({ id: "r1" })), updateTaxRate: vi.fn(async () => ({ id: "r1" })), archiveTaxRate: vi.fn(), restoreTaxRate: vi.fn() }));
vi.mock("@orbit/module-org/service", () => service);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/settings/tax-rates" }));
vi.mock("../../lib/request-context", () => ({ getRequestContext: async () => ({ tenantId: "org" }) }));
vi.mock("@/lib/action-result", () => import("../../lib/action-result"));
vi.mock("@/lib/shown-org", () => import("../../lib/shown-org"));
vi.mock("@/lib/tax-percent", () => import("../../lib/tax-percent"));
vi.mock("@/app/(app)/settings/tax-rates/actions", () => import("../../app/(app)/settings/tax-rates/actions"));
vi.mock("@/components/shell/shown-org", () => import("../shell/shown-org"));
vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
vi.mock("@/components/use-return-focus", () => import("../use-return-focus"));

const { TaxRateForm, taxRateForm } = await import("./tax-rates-view");
const { saveTaxRateAction } = await import("../../app/(app)/settings/tax-rates/actions");

const stored = { id: "r1", name: "Export of goods 0%", rateBps: 0, inclusive: false, compound: false, reverseCharge: false, regionTag: null, category: "zero" as const, exemptionCode: "VATEX-SA-32", archivedAt: null };
beforeEach(() => vi.clearAllMocks());

describe("category and exemption code of a tax rate", () => {
  it("are kept when only the name of a stored rate is edited", async () => {
    await saveTaxRateAction("org", { ...taxRateForm(toTaxRateRow(stored)), name: "Export" });
    expect(service.updateTaxRate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "r1", name: "Export", category: "zero", exemptionCode: "VATEX-SA-32" }));
  });
  it("stay empty for an old rate of 0 % without them", async () => {
    await saveTaxRateAction("org", taxRateForm(toTaxRateRow({ ...stored, category: null, exemptionCode: null })));
    expect(service.updateTaxRate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ category: null, exemptionCode: null }));
  });
  it("are not sent above 0 %, where the service decides", async () => {
    await saveTaxRateAction("org", { ...taxRateForm(null), name: "VAT", rate: "15", category: "zero", exemptionCode: "X" });
    expect(service.createTaxRate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ rateBps: 1500, category: undefined, exemptionCode: undefined }));
  });
  it("stay as stored when the caller does not send them", async () => {
    await saveTaxRateAction("org", { ...taxRateForm(toTaxRateRow(stored)), category: undefined, exemptionCode: undefined });
    expect(service.updateTaxRate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ category: undefined, exemptionCode: undefined }));
  });
  it("start empty when a standard rate is changed to 0 %", async () => {
    await saveTaxRateAction("org", { ...taxRateForm(toTaxRateRow({ ...stored, rateBps: 1500, category: "standard", exemptionCode: null })), rate: "0" });
    expect(service.updateTaxRate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ rateBps: 0, category: null }));
  });
  it("are shown only at 0 %", () => {
    const render = (rateBps: number) => renderToStaticMarkup(createElement(TaxRateForm, { rate: toTaxRateRow({ ...stored, rateBps }), readOnly: false, onSaved: () => {}, onError: () => {} }));
    expect(render(0)).toContain('value="VATEX-SA-32"');
    expect(render(0)).toContain(t("tax.category"));
    expect(render(1500)).not.toContain(t("tax.category"));
    expect(render(1500)).not.toContain("VATEX");
  });
});
