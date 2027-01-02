import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Sheet } from "@orbit/ui";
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
vi.mock("@/components/finance/changed-fields", () => import("../finance/changed-fields"));
vi.mock("@/components/toaster", () => ({ useToast: () => () => {} }));
vi.mock("@/components/use-return-focus", () => import("../use-return-focus"));

const { diffTaxRate, TaxRateForm, taxRateForm } = await import("./tax-rates-view");
const { saveTaxRateAction } = await import("../../app/(app)/settings/tax-rates/actions");

const stored = { id: "r1", name: "Export of goods 0%", rateBps: 0, inclusive: false, compound: false, reverseCharge: false, regionTag: null, category: "zero" as const, exemptionCode: "VATEX-SA-32", archivedAt: null };
beforeEach(() => vi.clearAllMocks());

const sent = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[0]![1] as Record<string, unknown>;
/** Edits a stored rate the way the form does. */
async function edit(over: Partial<Parameters<typeof toTaxRateRow>[0]>, change: Partial<ReturnType<typeof taxRateForm>>) {
  const base = taxRateForm(toTaxRateRow({ ...stored, ...over }));
  await saveTaxRateAction("org", diffTaxRate(base, { ...base, ...change }));
  return JSON.parse(JSON.stringify(sent(service.updateTaxRate))) as unknown; // drops undefined, which the service ignores
}

describe("editing a tax rate", () => {
  it("sends only the name when only the name changed, so category and code stay as stored", async () => {
    expect(await edit({}, { name: "Export" })).toEqual({ id: "r1", name: "Export" });
  });
  it("sends one changed value of each kind", async () => {
    expect(await edit({}, { inclusive: true, regionTag: "EU" })).toEqual({ id: "r1", inclusive: true, regionTag: "EU" });
    vi.clearAllMocks();
    expect(await edit({}, {})).toEqual({ id: "r1" });
  });
  it("clears what the user emptied", async () => {
    expect(await edit({}, { category: "", exemptionCode: "" })).toEqual({ id: "r1", category: null, exemptionCode: null });
  });
  it("sends category and code with a rate changed to 0 %", async () => {
    expect(await edit({ rateBps: 1500, category: "standard", exemptionCode: null }, { rate: "0" })).toEqual({ id: "r1", rateBps: 0, category: null, exemptionCode: null });
  });
  it("sends neither above 0 %, where the service decides", async () => {
    expect(await edit({}, { rate: "15" })).toEqual({ id: "r1", rateBps: 1500 });
    // Picked while 0 was typed, then the old rate was typed again: both fields are hidden by now.
    vi.clearAllMocks();
    expect(await edit({ rateBps: 1500, category: "standard", exemptionCode: null }, { category: "zero", exemptionCode: "X" })).toEqual({ id: "r1" });
  });
  it("refuses a rate that is not a number", async () => {
    expect(await saveTaxRateAction("org", { id: "r1", rate: "x" })).toMatchObject({ ok: false, fieldErrors: { rateBps: t("tax.rateInvalid") } });
  });
});

describe("category and exemption code of a tax rate", () => {
  it("are not sent for a new rate above 0 %", async () => {
    await saveTaxRateAction("org", { ...taxRateForm(null), name: "VAT", rate: "15", category: "zero", exemptionCode: "X" });
    expect(sent(service.createTaxRate)).toMatchObject({ rateBps: 1500, inclusive: false, category: undefined, exemptionCode: undefined });
  });
  it("are shown only at 0 %", () => {
    const render = (rateBps: number) => renderToStaticMarkup(createElement(Sheet, { open: true }, createElement(TaxRateForm, { rate: toTaxRateRow({ ...stored, rateBps }), readOnly: false, onSaved: () => {}, onError: () => {} })));
    expect(render(0)).toContain('value="VATEX-SA-32"');
    expect(render(0)).toContain(t("tax.category"));
    expect(render(1500)).not.toContain(t("tax.category"));
    expect(render(1500)).not.toContain("VATEX");
  });
});
