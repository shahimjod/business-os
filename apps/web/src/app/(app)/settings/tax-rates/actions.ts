"use server";
import { t } from "@orbit/core/i18n";
import { archiveTaxRate, createTaxRate, restoreTaxRate, updateTaxRate } from "@orbit/module-org/service";
import { done, runAction, type ActionResult } from "@/lib/action-result";
import { inShownOrg } from "@/lib/shown-org";
import { percentToBps } from "@/lib/tax-percent";

/** A new rate needs every field. With `id`, a missing field stays as stored. */
export type TaxRateInput = {
  id?: string;
  name?: string;
  /** Percent as typed, e.g. "7.25"; stored as basis points. */
  rate?: string;
  inclusive?: boolean;
  compound?: boolean;
  reverseCharge?: boolean;
  regionTag?: string;
  /** Both count at 0 % only. Blank means not set. */
  category?: string;
  exemptionCode?: string;
};

export async function saveTaxRateAction(shownOrg: unknown, f: TaxRateInput): Promise<ActionResult<{ id: string }>> {
  return inShownOrg(shownOrg, async (ctx) => {
    const rateBps = f.rate === undefined ? undefined : percentToBps(String(f.rate));
    if (rateBps === null) return { ok: false, fieldErrors: { rateBps: t("tax.rateInvalid") } };
    const input = {
      name: f.name,
      rateBps,
      inclusive: f.inclusive,
      compound: f.compound,
      reverseCharge: f.reverseCharge,
      regionTag: f.regionTag === undefined ? undefined : String(f.regionTag ?? "").trim() || null,
      // Above 0 % the service makes every rate "standard" without a code.
      category: rateBps ? undefined : f.category === "" ? null : f.category,
      exemptionCode: rateBps ? undefined : f.exemptionCode === "" ? null : f.exemptionCode,
    };
    const r = await runAction(() => (f.id ? updateTaxRate(ctx, { id: f.id, ...input }) : createTaxRate(ctx, input)));
    return r.ok ? { ok: true, data: { id: r.data.id } } : r;
  });
}

export async function archiveTaxRateAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => archiveTaxRate(ctx, { id }))));
}

export async function restoreTaxRateAction(shownOrg: unknown, id: string): Promise<ActionResult> {
  return inShownOrg(shownOrg, async (ctx) => done(await runAction(() => restoreTaxRate(ctx, { id }))));
}
