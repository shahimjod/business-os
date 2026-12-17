import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { currencies, taxRates, tenantCurrencies, tenants } from "@orbit/db";
import { ConflictError, defineMutation, defineQuery, NotFoundError, ValidationError, type AppTx } from "@orbit/core";
import { z } from "zod";
import {
  ORG_CURRENCY_DISABLED,
  ORG_CURRENCY_ENABLED,
  ORG_SETTINGS_UPDATED,
  ORG_TAX_RATE_ARCHIVED,
  ORG_TAX_RATE_CREATED,
  ORG_TAX_RATE_RESTORED,
  ORG_TAX_RATE_UPDATED,
} from "./events";
import {
  createTaxRateInput,
  listTaxRatesInput,
  setCurrencyEnabledInput,
  taxRateIdInput,
  updateOrganizationInput,
  updateTaxRateInput,
} from "./schemas";

const invalid = (path: string, message: string) =>
  new ValidationError([{ code: "custom", path: [path], message, input: undefined }]);

async function requireCurrency(tx: AppTx, code: string, path: string): Promise<void> {
  const [c] = await tx.select({ code: currencies.code }).from(currencies).where(eq(currencies.code, code));
  if (!c) throw invalid(path, `unknown currency ${code}`);
}

/** Upsert the tenant's currency row to enabled/disabled. */
async function setEnabled(tx: AppTx, tenantId: string, code: string, enabled: boolean): Promise<string> {
  const [row] = await tx
    .insert(tenantCurrencies)
    .values({ tenantId, code, enabled })
    .onConflictDoUpdate({ target: [tenantCurrencies.tenantId, tenantCurrencies.code], set: { enabled } })
    .returning({ id: tenantCurrencies.id });
  return row!.id;
}

export const getOrganization = defineQuery({
  name: "org.getOrganization",
  permission: "org.settings.read",
  input: z.object({}),
  run: async ({ tx, ctx }) => {
    const [t] = await tx.select().from(tenants).where(eq(tenants.id, ctx.tenantId));
    if (!t) throw new NotFoundError("organization");
    return t;
  },
});

export const updateOrganization = defineMutation({
  name: "org.updateOrganization",
  permission: "org.settings.update",
  input: updateOrganizationInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const [before] = await tx.select().from(tenants).where(eq(tenants.id, ctx.tenantId));
    if (!before) throw new NotFoundError("organization");
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as typeof input;
    if (patch.baseCurrency) {
      await requireCurrency(tx, patch.baseCurrency, "baseCurrency");
      // Phase 2 concern: existing amounts are NOT converted when the base currency changes (none exist yet).
      await setEnabled(tx, ctx.tenantId, patch.baseCurrency, true);
    }
    const keys = Object.keys(patch);
    if (!keys.length) return before;
    const [after] = await tx.update(tenants).set(patch).where(eq(tenants.id, ctx.tenantId)).returning();
    audit({ action: "tenant.updated", entityType: "tenant", entityId: ctx.tenantId, before, after });
    emit(ORG_SETTINGS_UPDATED, { tenantId: ctx.tenantId, changed: keys });
    return after!;
  },
});

export const listCurrencies = defineQuery({
  name: "org.listCurrencies",
  permission: "org.settings.read",
  input: z.object({}),
  run: async ({ tx }) => {
    const rows = await tx
      .select({ code: currencies.code, name: currencies.name, exponent: currencies.exponent, enabled: tenantCurrencies.enabled })
      .from(currencies)
      .leftJoin(tenantCurrencies, eq(tenantCurrencies.code, currencies.code))
      .orderBy(asc(currencies.code));
    return rows.map((r) => ({ ...r, enabled: r.enabled ?? false }));
  },
});

export const setCurrencyEnabled = defineMutation({
  name: "org.setCurrencyEnabled",
  permission: "org.currency.manage",
  input: setCurrencyEnabledInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    await requireCurrency(tx, input.code, "code");
    const [t] = await tx.select({ baseCurrency: tenants.baseCurrency }).from(tenants).where(eq(tenants.id, ctx.tenantId));
    if (!input.enabled && t?.baseCurrency === input.code) throw new ConflictError("base_currency");
    const [prev] = await tx.select().from(tenantCurrencies).where(eq(tenantCurrencies.code, input.code));
    const rowId = await setEnabled(tx, ctx.tenantId, input.code, input.enabled);
    audit({
      action: "currency.updated",
      entityType: "tenant_currency",
      entityId: rowId,
      before: { code: input.code, enabled: prev?.enabled ?? false },
      after: { code: input.code, enabled: input.enabled },
    });
    emit(input.enabled ? ORG_CURRENCY_ENABLED : ORG_CURRENCY_DISABLED, { tenantId: ctx.tenantId, code: input.code });
    return { code: input.code, enabled: input.enabled };
  },
});

export const listTaxRates = defineQuery({
  name: "org.listTaxRates",
  permission: "org.settings.read",
  input: listTaxRatesInput,
  run: async ({ tx, input }) =>
    tx
      .select()
      .from(taxRates)
      .where(input.includeArchived ? undefined : isNull(taxRates.archivedAt))
      .orderBy(asc(taxRates.name)),
});

async function getRate(tx: AppTx, id: string) {
  const [r] = await tx.select().from(taxRates).where(eq(taxRates.id, id));
  if (!r) throw new NotFoundError("tax rate"); // RLS hides other tenants' rows
  return r;
}


// Backstop for the check-then-write race: the unique index (migration 0009) rejects the loser.
const nameRace = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    const c = (e as { cause?: { code?: string; constraint?: string } }).cause;
    if (c?.code === "23505" && c.constraint === "tax_rates_tenant_name_active_uq") throw new ConflictError("tax_rate_name_taken");
    throw e;
  }
};

async function assertNameFree(tx: AppTx, name: string, exceptId?: string): Promise<void> {
  const rows = await tx
    .select({ id: taxRates.id })
    .from(taxRates)
    .where(and(isNull(taxRates.archivedAt), sql`lower(${taxRates.name}) = lower(${name})`));
  if (rows.some((r) => r.id !== exceptId)) throw new ConflictError("tax_rate_name_taken");
}

export const createTaxRate = defineMutation({
  name: "org.createTaxRate",
  permission: "org.tax.manage",
  input: createTaxRateInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    await assertNameFree(tx, input.name);
    const [row] = await nameRace(
      tx
        .insert(taxRates)
        .values({ tenantId: ctx.tenantId, ...input, regionTag: input.regionTag ?? null })
        .returning(),
    );
    audit({ action: "tax_rate.created", entityType: "tax_rate", entityId: row!.id, after: row });
    emit(ORG_TAX_RATE_CREATED, { tenantId: ctx.tenantId, taxRateId: row!.id });
    return row!;
  },
});

export const updateTaxRate = defineMutation({
  name: "org.updateTaxRate",
  permission: "org.tax.manage",
  input: updateTaxRateInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const { id, ...rest } = input;
    const before = await getRate(tx, id);
    if (before.archivedAt) throw new ConflictError("archived");
    const patch = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) as typeof rest;
    // The refine only sees the patch; re-check the merged result.
    if ((patch.inclusive ?? before.inclusive) && (patch.compound ?? before.compound)) {
      throw invalid("compound", "inclusive and compound cannot both be true");
    }
    if (patch.name) await assertNameFree(tx, patch.name, id);
    if (!Object.keys(patch).length) return before;
    const [after] = await nameRace(tx.update(taxRates).set(patch).where(eq(taxRates.id, id)).returning());
    audit({ action: "tax_rate.updated", entityType: "tax_rate", entityId: id, before, after });
    emit(ORG_TAX_RATE_UPDATED, { tenantId: ctx.tenantId, taxRateId: id });
    return after!;
  },
});

export const archiveTaxRate = defineMutation({
  name: "org.archiveTaxRate",
  permission: "org.tax.manage",
  input: taxRateIdInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const before = await getRate(tx, input.id);
    if (before.archivedAt) throw new ConflictError("archived");
    const [after] = await tx.update(taxRates).set({ archivedAt: new Date() }).where(eq(taxRates.id, input.id)).returning();
    audit({ action: "tax_rate.archived", entityType: "tax_rate", entityId: input.id, before, after });
    emit(ORG_TAX_RATE_ARCHIVED, { tenantId: ctx.tenantId, taxRateId: input.id });
    return after!;
  },
});

export const restoreTaxRate = defineMutation({
  name: "org.restoreTaxRate",
  permission: "org.tax.manage",
  input: taxRateIdInput,
  run: async ({ tx, ctx, input, emit, audit }) => {
    const before = await getRate(tx, input.id);
    if (!before.archivedAt) throw new ConflictError("not_archived");
    await assertNameFree(tx, before.name, input.id);
    const [after] = await nameRace(tx.update(taxRates).set({ archivedAt: null }).where(eq(taxRates.id, input.id)).returning());
    audit({ action: "tax_rate.restored", entityType: "tax_rate", entityId: input.id, before, after });
    emit(ORG_TAX_RATE_RESTORED, { tenantId: ctx.tenantId, taxRateId: input.id });
    return after!;
  },
});
