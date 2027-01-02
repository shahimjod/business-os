import { fileURLToPath } from "node:url";
import pg from "pg";
import { eq } from "drizzle-orm";
import { appDb, auditLog, outboxEvents, taxRates, type Db } from "@orbit/db";
import {
  ConflictError,
  defaultRoleGrants,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  withTenant,
  type RequestContext,
} from "@orbit/core";
import { setAppDb } from "@orbit/core/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  archiveTaxRate,
  createOrganization,
  createTaxRate,
  getOrganization,
  listCurrencies,
  listTaxRates,
  restoreTaxRate,
  setCurrencyEnabled,
  timeZones,
  updateOrganization,
  updateTaxRate,
} from "../src/service";

process.loadEnvFile(fileURLToPath(new URL("../../../../.env", import.meta.url)));

let owner: pg.Pool;
let db: Db;
let ctx: RequestContext;
let viewer: RequestContext;
let other: RequestContext;

const mkCtx = (userId: string, tenantId: string, role: "owner" | "viewer"): RequestContext => ({
  userId,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds: [],
  via: "ui",
});
const rate = { name: "VAT 20", rateBps: 2000, inclusive: false, compound: false, reverseCharge: false };
const auditsFor = (tenantId: string, action: string) =>
  withTenant(tenantId, (tx) => tx.select().from(auditLog).where(eq(auditLog.action, action)));
const eventTypes = (tenantId: string) =>
  withTenant(tenantId, async (tx) => (await tx.select().from(outboxEvents)).map((e) => e.type));

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  db = appDb(process.env.DATABASE_URL_TEST_APP);
  setAppDb(db);
  for (const u of ["set-a", "set-b"]) {
    await owner.query(`insert into "user" (id, name, email) values ($1, 'U', $2) on conflict do nothing`, [u, `${u}@x.com`]);
  }
  const a = await createOrganization({ userId: "set-a", name: "Settings A" });
  const b = await createOrganization({ userId: "set-b", name: "Settings B" });
  ctx = mkCtx("set-a", a.tenantId, "owner");
  viewer = mkCtx("set-a", a.tenantId, "viewer");
  other = mkCtx("set-b", b.tenantId, "owner");
});

afterAll(async () => {
  setAppDb(undefined);
  await db.$client.end();
  await owner.end();
});

describe("organization", () => {
  it("rejects invalid time zone, month and unknown currency", async () => {
    await expect(updateOrganization(ctx, { timeZone: "Mars/Base" })).rejects.toBeInstanceOf(ValidationError);
    await expect(updateOrganization(ctx, { fiscalYearStartMonth: 13 })).rejects.toBeInstanceOf(ValidationError);
    await expect(updateOrganization(ctx, { baseCurrency: "ZZZ" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("offers only time zones that Postgres knows, each of them a zone Node knows too", async () => {
    const { rows } = await owner.query(`select z from unnest($1::text[]) z where z not in (select name from pg_timezone_names)`, [timeZones]);
    expect(rows.map((r: { z: string }) => r.z)).toEqual([]);
    await owner.query(`select now() at time zone z from unnest($1::text[]) z`, [timeZones]);
    expect(new Set(timeZones).size).toBe(timeZones.length);
    const nodeName = (z: string) => new Intl.DateTimeFormat("en", { timeZone: z }).resolvedOptions().timeZone;
    expect(timeZones.map(nodeName).sort()).toEqual([...new Set(["UTC", ...Intl.supportedValuesOf("timeZone")])].sort()); // none lost, none mapped to another zone
  });

  it("saves an organization that still holds an old zone name under the current one", async () => {
    await owner.query(`update tenants set time_zone = 'Asia/Calcutta' where id = $1`, [other.tenantId]);
    const old = await getOrganization(other, {});
    expect((await updateOrganization(other, { name: old.name, timeZone: old.timeZone })).timeZone).toBe("Asia/Kolkata");
  });

  it("updates profile, auto-enables new base currency, audits before/after, emits event", async () => {
    const t = await updateOrganization(ctx, { name: "Settings A2", baseCurrency: "EUR", timeZone: "Europe/Berlin", fiscalYearStartMonth: 4 });
    expect(t).toMatchObject({ name: "Settings A2", baseCurrency: "EUR", timeZone: "Europe/Berlin", fiscalYearStartMonth: 4 });
    expect((await getOrganization(ctx, {})).baseCurrency).toBe("EUR");
    expect((await listCurrencies(ctx, {})).find((c) => c.code === "EUR")?.enabled).toBe(true);
    const [a] = await auditsFor(ctx.tenantId, "tenant.updated");
    expect(a!.before).toMatchObject({ name: "Settings A", baseCurrency: "USD" });
    expect(a!.after).toMatchObject({ name: "Settings A2", baseCurrency: "EUR" });
    expect(await eventTypes(ctx.tenantId)).toContain("org.settings.updated");
    expect((await getOrganization(other, {})).name).toBe("Settings B");
  });

  it("viewer can read but not update", async () => {
    expect((await getOrganization(viewer, {})).id).toBe(ctx.tenantId);
    await expect(updateOrganization(viewer, { name: "x" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("currencies", () => {
  it("lists with enabled flag; toggles with audit and events; refuses base currency", async () => {
    await setCurrencyEnabled(ctx, { code: "GBP", enabled: true });
    expect((await listCurrencies(ctx, {})).find((c) => c.code === "GBP")?.enabled).toBe(true);
    await setCurrencyEnabled(ctx, { code: "GBP", enabled: false });
    expect((await listCurrencies(ctx, {})).find((c) => c.code === "GBP")?.enabled).toBe(false);
    const audits = await auditsFor(ctx.tenantId, "currency.updated");
    expect(audits.map((x) => [x.before, x.after])).toEqual(
      expect.arrayContaining([[{ code: "GBP", enabled: false }, { code: "GBP", enabled: true }], [{ code: "GBP", enabled: true }, { code: "GBP", enabled: false }]]),
    );
    expect(await eventTypes(ctx.tenantId)).toEqual(expect.arrayContaining(["org.currency.enabled", "org.currency.disabled"]));
    const base = (await getOrganization(ctx, {})).baseCurrency;
    await expect(setCurrencyEnabled(ctx, { code: base, enabled: false })).rejects.toMatchObject({ message: "base_currency" });
    await expect(setCurrencyEnabled(ctx, { code: base, enabled: false })).rejects.toBeInstanceOf(ConflictError);
    await expect(setCurrencyEnabled(ctx, { code: "ZZZ", enabled: true })).rejects.toBeInstanceOf(ValidationError);
    await expect(setCurrencyEnabled(viewer, { code: "GBP", enabled: true })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("tax rates", () => {
  it("validates input", async () => {
    await expect(createTaxRate(ctx, { ...rate, rateBps: 100001 })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTaxRate(ctx, { ...rate, rateBps: -1 })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTaxRate(ctx, { ...rate, rateBps: 1.5 })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTaxRate(ctx, { ...rate, inclusive: true, compound: true })).rejects.toBeInstanceOf(ValidationError);
    expect((await createTaxRate(ctx, { ...rate, name: "Max", rateBps: 100000 })).rateBps).toBe(100000);
    expect((await createTaxRate(ctx, { ...rate, name: "Zero", rateBps: 0 })).rateBps).toBe(0);
  });

  it("create/update/archive/restore are audited with before/after and emit events", async () => {
    const r = await createTaxRate(ctx, { ...rate, name: "GST", regionTag: "AU" });
    expect(r).toMatchObject({ name: "GST", rateBps: 2000, regionTag: "AU", archivedAt: null });
    const u = await updateTaxRate(ctx, { id: r.id, rateBps: 1000 });
    expect(u.rateBps).toBe(1000);
    await expect(updateTaxRate(ctx, { id: r.id, inclusive: true, compound: true })).rejects.toBeInstanceOf(ValidationError);
    await updateTaxRate(ctx, { id: r.id, compound: true });
    await expect(updateTaxRate(ctx, { id: r.id, inclusive: true })).rejects.toBeInstanceOf(ValidationError);
    await updateTaxRate(ctx, { id: r.id, compound: false });

    const arch = await archiveTaxRate(ctx, { id: r.id });
    expect(arch.archivedAt).toBeInstanceOf(Date);
    await expect(archiveTaxRate(ctx, { id: r.id })).rejects.toMatchObject({ message: "archived" });
    await expect(updateTaxRate(ctx, { id: r.id, rateBps: 5 })).rejects.toMatchObject({ message: "archived" });
    expect((await listTaxRates(ctx, {})).some((x) => x.id === r.id)).toBe(false);
    expect((await listTaxRates(ctx, { includeArchived: true })).some((x) => x.id === r.id)).toBe(true);

    expect((await restoreTaxRate(ctx, { id: r.id })).archivedAt).toBeNull();
    await expect(restoreTaxRate(ctx, { id: r.id })).rejects.toMatchObject({ message: "not_archived" });

    const forRate = async (action: string) =>
      (await auditsFor(ctx.tenantId, action)).filter((a) => a.entityId === r.id);
    expect((await forRate("tax_rate.created"))[0]).toMatchObject({ before: null, after: { name: "GST", rateBps: 2000 } });
    const upd = (await forRate("tax_rate.updated")).find((a) => (a.before as { rateBps: number }).rateBps === 2000)!;
    expect(upd.before).toMatchObject({ rateBps: 2000 });
    expect(upd.after).toMatchObject({ rateBps: 1000 });
    expect((await forRate("tax_rate.archived"))[0]!.before).toMatchObject({ archivedAt: null });
    expect((await forRate("tax_rate.archived"))[0]!.after).not.toMatchObject({ archivedAt: null });
    expect((await forRate("tax_rate.restored"))[0]!.after).toMatchObject({ archivedAt: null });
    expect(await eventTypes(ctx.tenantId)).toEqual(
      expect.arrayContaining(["org.tax_rate.created", "org.tax_rate.updated", "org.tax_rate.archived", "org.tax_rate.restored"]),
    );
  });

  it("category and exemption code: free at 0 %, always standard above 0 %", async () => {
    const zero = await createTaxRate(ctx, { ...rate, name: "Export", rateBps: 0, category: "zero", exemptionCode: "VATEX-SA-32" });
    expect(zero).toMatchObject({ category: "zero", exemptionCode: "VATEX-SA-32" });
    expect(await createTaxRate(ctx, { ...rate, name: "Plain zero", rateBps: 0 })).toMatchObject({ category: null, exemptionCode: null });
    expect(await createTaxRate(ctx, { ...rate, name: "Plain 20" })).toMatchObject({ category: "standard", exemptionCode: null });
    await expect(createTaxRate(ctx, { ...rate, name: "Bad", category: "exempt" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTaxRate(ctx, { ...rate, name: "Bad", exemptionCode: "X" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTaxRate(ctx, { ...rate, name: "Bad", rateBps: 0, category: "standard" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTaxRate(ctx, { ...rate, name: "Bad", rateBps: 0, category: "other" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("category follows the percentage on update", async () => {
    const r = await createTaxRate(ctx, { ...rate, name: "Moving", rateBps: 0, category: "exempt", exemptionCode: "VATEX-SA-29" });
    expect(await updateTaxRate(ctx, { id: r.id, name: "Moving on" })).toMatchObject({ category: "exempt", exemptionCode: "VATEX-SA-29" });
    await expect(updateTaxRate(ctx, { id: r.id, rateBps: 500, category: "exempt" })).rejects.toBeInstanceOf(ValidationError);
    expect(await updateTaxRate(ctx, { id: r.id, rateBps: 500 })).toMatchObject({ category: "standard", exemptionCode: null });
    await expect(updateTaxRate(ctx, { id: r.id, category: "zero" })).rejects.toBeInstanceOf(ValidationError);
    expect(await updateTaxRate(ctx, { id: r.id, rateBps: 0 })).toMatchObject({ category: null, exemptionCode: null });
    expect(await updateTaxRate(ctx, { id: r.id, category: "zero", exemptionCode: "VATEX-SA-33" })).toMatchObject({ category: "zero", exemptionCode: "VATEX-SA-33" });
    expect(await updateTaxRate(ctx, { id: r.id, exemptionCode: null })).toMatchObject({ category: "zero", exemptionCode: null });
  });

  it("name unique case-insensitively among non-archived rates", async () => {
    const r = await createTaxRate(ctx, { ...rate, name: "Sales Tax" });
    await expect(createTaxRate(ctx, { ...rate, name: "sales tax" })).rejects.toMatchObject({ message: "tax_rate_name_taken" });
    const o = await createTaxRate(ctx, { ...rate, name: "Other" });
    await expect(updateTaxRate(ctx, { id: o.id, name: "SALES TAX" })).rejects.toBeInstanceOf(ConflictError);
    await archiveTaxRate(ctx, { id: r.id });
    const again = await createTaxRate(ctx, { ...rate, name: "sales tax" });
    await expect(restoreTaxRate(ctx, { id: r.id })).rejects.toMatchObject({ message: "tax_rate_name_taken" });
    expect(again.id).not.toBe(r.id);
    // the same name is fine in another tenant
    await createTaxRate(other, { ...rate, name: "Sales Tax" });
  });

  it("viewer cannot write; other tenant's rate is not found", async () => {
    await expect(createTaxRate(viewer, rate)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await listTaxRates(viewer, {})).toBeInstanceOf(Array);
    const theirs = await createTaxRate(other, { ...rate, name: "Theirs" });
    await expect(updateTaxRate(ctx, { id: theirs.id, rateBps: 1 })).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveTaxRate(ctx, { id: theirs.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(restoreTaxRate(ctx, { id: theirs.id })).rejects.toBeInstanceOf(NotFoundError);
    expect((await listTaxRates(ctx, { includeArchived: true })).some((x) => x.id === theirs.id)).toBe(false);
  });
});

describe("tax rate name uniqueness (db index)", () => {
  const settle = (ps: Promise<unknown>[]) => Promise.allSettled(ps);

  it("concurrent creates differing only by case: one wins, other tax_rate_name_taken", async () => {
    const r = await settle([createTaxRate(ctx, { ...rate, name: "RaceVAT" }), createTaxRate(ctx, { ...rate, name: "racevat" })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const bad = r.find((x): x is PromiseRejectedResult => x.status === "rejected")!;
    expect(bad.reason).toBeInstanceOf(ConflictError);
    expect(String(bad.reason.message)).toMatch(/tax_rate_name_taken/);
  });

  it("deterministic: create whose pre-check misses an uncommitted twin maps 23505 to tax_rate_name_taken", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let inserted!: () => void;
    const hasInserted = new Promise<void>((r) => (inserted = r));
    // tx A inserts but stays open, so B's pre-check cannot see the row; B's insert then waits on A's index entry.
    const a = withTenant(ctx.tenantId, async (tx) => {
      await tx.insert(taxRates).values({ tenantId: ctx.tenantId, name: "DetVAT", rateBps: 1, regionTag: null });
      inserted();
      await gate;
    });
    await hasInserted;
    const b = createTaxRate(ctx, { ...rate, name: "detvat" });
    const settled = b.then(() => "ok", (e: unknown) => e);
    await new Promise((r) => setTimeout(r, 300));
    release();
    await a;
    const err = await settled;
    expect(err).toBeInstanceOf(ConflictError);
    expect(String((err as Error).message)).toMatch(/tax_rate_name_taken/);
  });

  it("same name allowed in another tenant; archived name reusable; restore into taken name conflicts", async () => {
    await createTaxRate(other, { ...rate, name: "Reuse" });
    const a = await createTaxRate(ctx, { ...rate, name: "Reuse" });
    await archiveTaxRate(ctx, { id: a.id });
    await createTaxRate(ctx, { ...rate, name: "reuse" });
    await expect(restoreTaxRate(ctx, { id: a.id })).rejects.toThrow(/tax_rate_name_taken/);
  });

  it("db index maps a racing restore/rename to tax_rate_name_taken", async () => {
    const a = await createTaxRate(ctx, { ...rate, name: "RaceA" });
    await archiveTaxRate(ctx, { id: a.id });
    const b = await createTaxRate(ctx, { ...rate, name: "RaceB" });
    const r = await settle([restoreTaxRate(ctx, { id: a.id }), updateTaxRate(ctx, { id: b.id, name: "RaceA" })]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBeLessThanOrEqual(1);
    for (const x of r) if (x.status === "rejected") expect(String(x.reason.message)).toMatch(/tax_rate_name_taken/);
  });
});
