import { fileURLToPath } from "node:url";
import pg from "pg";
import { and, eq } from "drizzle-orm";
import { appDb, auditLog, fieldDefinitions, outboxEvents } from "@orbit/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConflictError, defaultRoleGrants, ForbiddenError, NotFoundError, ValidationError, withTenant, type RequestContext } from "../src";
import {
  archiveFieldDefinition,
  createFieldDefinition,
  CUSTOM_FIELD_CHANGED,
  listFieldDefinitions,
  reorderFieldDefinitions,
  restoreFieldDefinition,
  updateFieldDefinition,
} from "../src/custom-fields";
import { setAppDb } from "../src/testing";

process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));

const A = "0190f100-0000-7000-8000-00000000000a";
const B = "0190f100-0000-7000-8000-00000000000b";
const L = "0190f100-0000-7000-8000-00000000000c"; // limit tests

const mk = (tenantId: string, role: "owner" | "member" | "viewer"): RequestContext => ({
  userId: `cf-${role}`,
  tenantId,
  grants: defaultRoleGrants(role),
  teamUserIds: [],
  via: "ui",
});
const admin = mk(A, "owner");
const member = mk(A, "member");
const viewer = mk(A, "viewer");
const other = mk(B, "owner");
const limitAdmin = mk(L, "owner");

let owner: pg.Pool;

const rejects = async (p: Promise<unknown>, cls: new (...a: never[]) => Error, path?: string) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(cls);
  if (path) expect((e as ValidationError).issues.map((i) => i.path.join("."))).toContain(path);
};

beforeAll(async () => {
  owner = new pg.Pool({ connectionString: process.env.DATABASE_URL_TEST_OWNER });
  await owner.query(`insert into tenants (id, name, slug) values ('${A}', 'A', 'cf-core-a'), ('${B}', 'B', 'cf-core-b'), ('${L}', 'L', 'cf-core-l') on conflict do nothing`);
  setAppDb(appDb(process.env.DATABASE_URL_TEST_APP!));
});
afterAll(async () => {
  await owner.end();
});

describe("field definitions", () => {
  it("create generates key and position, audits and emits", async () => {
    const f = await createFieldDefinition(admin, { objectType: "company", label: "Account tier", type: "text", helpText: "Sales tier" });
    expect(f).toMatchObject({ key: "account_tier", position: 0, required: false, helpText: "Sales tier", options: null, archivedAt: null });
    const g = await createFieldDefinition(admin, { objectType: "company", label: "Account Tier!", type: "boolean", required: true });
    expect(g).toMatchObject({ key: "account_tier_2", position: 1, required: true });
    // same key is fine on another object type
    expect((await createFieldDefinition(admin, { objectType: "person", label: "Account tier", type: "text" })).key).toBe("account_tier");

    const audit = await withTenant(A, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityId, f.id)));
    expect(audit.map((a) => a.action)).toEqual(["field.created"]);
    const ev = await withTenant(A, (tx) => tx.select().from(outboxEvents).where(eq(outboxEvents.type, CUSTOM_FIELD_CHANGED)));
    expect(ev.map((e) => e.payload)).toContainEqual({ tenantId: A, fieldId: f.id, objectType: "company", action: "created" });
  });

  it("requires org.field.manage to write and the object's read permission to list", async () => {
    await rejects(createFieldDefinition(member, { objectType: "company", label: "X", type: "text" }), ForbiddenError);
    await rejects(createFieldDefinition(viewer, { objectType: "company", label: "X", type: "text" }), ForbiddenError);
    expect((await listFieldDefinitions(viewer, { objectType: "company" })).length).toBeGreaterThan(0);
    const companyOnly: RequestContext = { ...viewer, grants: [{ permission: "directory.company.read", scope: "all" }] };
    await rejects(listFieldDefinitions(companyOnly, { objectType: "person" }), ForbiddenError);
    await rejects(listFieldDefinitions(admin, { objectType: "invoice" }), ValidationError, "objectType");
    await rejects(listFieldDefinitions(companyOnly, { objectType: "deal" }), ForbiddenError);
  });

  it("isolates tenants", async () => {
    const [f] = await listFieldDefinitions(admin, { objectType: "company" });
    expect(await listFieldDefinitions(other, { objectType: "company" })).toEqual([]);
    await rejects(updateFieldDefinition(other, { id: f!.id, label: "hacked" }), NotFoundError);
    await rejects(archiveFieldDefinition(other, { id: f!.id }), NotFoundError);
  });

  it("update changes label, help text, required and position; key, type and object type are immutable", async () => {
    const f = await createFieldDefinition(admin, { objectType: "company", label: "Contract end", type: "date" });
    const u = await updateFieldDefinition(admin, { id: f.id, label: "Contract end date", helpText: null, required: true, position: 7 });
    expect(u).toMatchObject({ key: "contract_end", type: "date", label: "Contract end date", required: true, position: 7 });
    expect(u.updatedAt.getTime()).toBeGreaterThanOrEqual(f.updatedAt.getTime());
    for (const bad of [{ type: "text" }, { key: "x" }, { objectType: "person" }]) {
      await rejects(updateFieldDefinition(admin, { id: f.id, ...bad }), ValidationError);
    }
    const [row] = await withTenant(A, (tx) => tx.select().from(fieldDefinitions).where(eq(fieldDefinitions.id, f.id)));
    expect(row).toMatchObject({ key: "contract_end", type: "date", objectType: "company" });
    const audit = await withTenant(A, (tx) => tx.select().from(auditLog).where(and(eq(auditLog.entityId, f.id), eq(auditLog.action, "field.updated"))));
    expect(audit).toHaveLength(1);
  });

  it("select options: values generated and immutable, labels editable, options added and archived but never removed", async () => {
    const f = await createFieldDefinition(admin, {
      objectType: "company",
      label: "Tier",
      type: "select",
      options: { options: [{ label: "Gold" }, { label: "Silver" }, { label: "Gold!" }] },
    });
    expect(f.options).toEqual({ options: [{ value: "gold", label: "Gold" }, { value: "silver", label: "Silver" }, { value: "gold_2", label: "Gold!" }] });
    const u = await updateFieldDefinition(admin, {
      id: f.id,
      options: { options: [{ value: "gold", label: "Gold+" }, { value: "silver", label: "Silver", archived: true }, { value: "gold_2", label: "Old" }, { label: "Bronze" }] },
    });
    expect(u.options).toEqual({
      options: [
        { value: "gold", label: "Gold+" },
        { value: "silver", label: "Silver", archived: true },
        { value: "gold_2", label: "Old" },
        { value: "bronze", label: "Bronze" },
      ],
    });
    await rejects(updateFieldDefinition(admin, { id: f.id, options: { options: [{ value: "gold", label: "G" }] } }), ValidationError, "options.options");
    await rejects(
      updateFieldDefinition(admin, { id: f.id, options: { options: [...u.options!.options!, { value: "nope", label: "N" }] } }),
      ValidationError,
      "options.options.4.value",
    );
    await rejects(createFieldDefinition(admin, { objectType: "company", label: "S", type: "select" }), ValidationError, "options");
    await rejects(
      createFieldDefinition(admin, { objectType: "company", label: "S", type: "select", options: { options: Array.from({ length: 101 }, (_, i) => ({ label: `o${i}` })) } }),
      ValidationError,
      "options.options",
    );
  });

  it("options must match the type", async () => {
    await rejects(createFieldDefinition(admin, { objectType: "company", label: "T", type: "text", options: { min: 1 } }), ValidationError, "options");
    await rejects(
      createFieldDefinition(admin, { objectType: "company", label: "N", type: "number", options: { options: [{ label: "a" }] } }),
      ValidationError,
      "options",
    );
    await rejects(createFieldDefinition(admin, { objectType: "company", label: "N", type: "number", options: { min: 5, max: 1 } }), ValidationError, "options");
    const n = await createFieldDefinition(admin, { objectType: "company", label: "Seats", type: "number", options: { min: 0 } });
    expect(n.options).toEqual({ min: 0 });
  });

  it("archive hides the field, restore brings it back; both audited and conflict when repeated", async () => {
    const f = await createFieldDefinition(admin, { objectType: "person", label: "Nickname", type: "text" });
    const a = await archiveFieldDefinition(admin, { id: f.id });
    expect(a.archivedAt).toBeInstanceOf(Date);
    await rejects(archiveFieldDefinition(admin, { id: f.id }), ConflictError);
    await rejects(updateFieldDefinition(admin, { id: f.id, label: "x" }), ConflictError);
    expect((await listFieldDefinitions(admin, { objectType: "person" })).map((d) => d.id)).not.toContain(f.id);
    expect((await listFieldDefinitions(admin, { objectType: "person", includeArchived: true })).map((d) => d.id)).toContain(f.id);
    const r = await restoreFieldDefinition(admin, { id: f.id });
    expect(r.archivedAt).toBeNull();
    await rejects(restoreFieldDefinition(admin, { id: f.id }), ConflictError);
    const audit = await withTenant(A, (tx) => tx.select().from(auditLog).where(eq(auditLog.entityId, f.id)).orderBy(auditLog.createdAt));
    expect(audit.map((x) => x.action)).toEqual(["field.created", "field.archived", "field.restored"]);
  });

  it("reorder sets positions from the id order of all active fields", async () => {
    const active = await listFieldDefinitions(admin, { objectType: "company" });
    const ids = active.map((d) => d.id).reverse();
    await reorderFieldDefinitions(admin, { objectType: "company", ids });
    expect((await listFieldDefinitions(admin, { objectType: "company" })).map((d) => [d.id, d.position])).toEqual(ids.map((id, i) => [id, i]));
    await rejects(reorderFieldDefinitions(admin, { objectType: "company", ids: ids.slice(1) }), ValidationError, "ids");
    await rejects(reorderFieldDefinitions(other, { objectType: "company", ids }), ValidationError, "ids");
    await rejects(reorderFieldDefinitions(member, { objectType: "company", ids }), ForbiddenError);
  });

  it("allows at most 100 active fields per object type", async () => {
    await withTenant(L, (tx) =>
      tx.insert(fieldDefinitions).values(Array.from({ length: 99 }, (_, i) => ({ tenantId: L, objectType: "company", key: `f${i}`, label: `F${i}`, type: "text" as const }))),
    );
    const last = await createFieldDefinition(limitAdmin, { objectType: "company", label: "Hundredth", type: "text" });
    await rejects(createFieldDefinition(limitAdmin, { objectType: "company", label: "Too many", type: "text" }), ConflictError);
    await createFieldDefinition(limitAdmin, { objectType: "person", label: "Other type", type: "text" });
    await archiveFieldDefinition(limitAdmin, { id: last.id });
    const again = await createFieldDefinition(limitAdmin, { objectType: "company", label: "Replacement", type: "text" });
    await rejects(restoreFieldDefinition(limitAdmin, { id: last.id }), ConflictError);
    expect(again.key).toBe("replacement");
  });

  it("serializes concurrent creates: the limit holds and same-label keys get suffixes", async () => {
    // L/company is at 100 active (99 seeded + Replacement); archive one to leave exactly one slot.
    const [first] = await listFieldDefinitions(limitAdmin, { objectType: "company" });
    await archiveFieldDefinition(limitAdmin, { id: first!.id });
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => createFieldDefinition(limitAdmin, { objectType: "company", label: "Race", type: "text" })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected").every((r) => (r as PromiseRejectedResult).reason instanceof ConflictError)).toBe(true);
    const same = await Promise.all([1, 2, 3].map((n) => createFieldDefinition(admin, { objectType: "person", label: `Same label${"!".repeat(n - 1)}`, type: "text" })));
    expect(same.map((d) => d.key).sort()).toEqual(["same_label", "same_label_2", "same_label_3"]);
  });

  it("allows at most 500 definitions per object type, archived included", async () => {
    const now = new Date();
    await withTenant(L, (tx) =>
      tx.insert(fieldDefinitions).values(
        Array.from({ length: 499 }, (_, i) => ({ tenantId: L, objectType: "person", key: `a${i}`, label: `A${i}`, type: "text" as const, archivedAt: now })),
      ),
    );
    // person already has "Other type" (active): 500 total now
    await rejects(createFieldDefinition(limitAdmin, { objectType: "person", label: "One more", type: "text" }), ConflictError);
    const [archived] = (await listFieldDefinitions(limitAdmin, { objectType: "person", includeArchived: true })).filter((d) => d.archivedAt);
    expect((await restoreFieldDefinition(limitAdmin, { id: archived!.id })).archivedAt).toBeNull(); // restore does not change the total
  });
});

describe("NUL characters in a definition", () => {
  it("are rejected in the label, help text and option labels", async () => {
    const base = { objectType: "person", label: "Nul check", type: "text" } as const;
    await rejects(createFieldDefinition(admin, { ...base, label: "a\u0000b" }), ValidationError, "label");
    await rejects(createFieldDefinition(admin, { ...base, helpText: "a\u0000b" }), ValidationError, "helpText");
    await rejects(createFieldDefinition(admin, { ...base, type: "select", options: { options: [{ label: "a\u0000b" }] } }), ValidationError, "options.options.0.label");
  });
});

describe("edit based on an old version", () => {
  const stamp = (d: { updatedAt: Date }) => d.updatedAt.toISOString(); // as the browser gets it

  it("is refused and brings no archived option back", async () => {
    const f = await createFieldDefinition(admin, { objectType: "person", label: "Region", type: "select", options: { options: [{ label: "North" }, { label: "South" }] } });
    const [north, south] = f.options!.options!;
    // A fresh row has a microsecond database timestamp; it must still count as current.
    await updateFieldDefinition(admin, { id: f.id, expectedUpdatedAt: stamp(f), options: { options: [north!, { ...south!, archived: true }] } });

    await rejects(updateFieldDefinition(admin, { id: f.id, expectedUpdatedAt: stamp(f), options: { options: [{ ...north!, label: "Northern" }, south!] } }), ConflictError);
    const [now] = (await listFieldDefinitions(admin, { objectType: "person" })).filter((d) => d.id === f.id);
    expect(now!.options!.options).toEqual([north, { ...south, archived: true }]);
  });

  it("lets only one of two concurrent edits of the same version through", async () => {
    const f = await createFieldDefinition(admin, { objectType: "person", label: "Segment", type: "text" });
    const results = await Promise.allSettled(["Segment A", "Segment B"].map((label) => updateFieldDefinition(admin, { id: f.id, expectedUpdatedAt: stamp(f), label })));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ message: "field_changed" });
  });
});

describe("duplicate labels", () => {
  const person = { objectType: "person", type: "text" } as const;
  const taken = (p: Promise<unknown>, message: string) => expect(p.catch((e: unknown) => Promise.reject(e instanceof ConflictError ? e.message : e))).rejects.toBe(message);

  it("refuses a field label that an active field of the record type has", async () => {
    const f = await createFieldDefinition(admin, { ...person, label: "Call sign" });
    await taken(createFieldDefinition(admin, { ...person, label: " call SIGN " }), "label_taken");
    await createFieldDefinition(admin, { objectType: "company", type: "text", label: "Call sign" });
    const g = await createFieldDefinition(admin, { ...person, label: "Alias" });
    await taken(updateFieldDefinition(admin, { id: g.id, label: "CALL SIGN" }), "label_taken");
    expect((await updateFieldDefinition(admin, { id: f.id, label: "Call Sign" })).label).toBe("Call Sign"); // its own, in another case

    // An archived field frees its label; restoring it must not make two.
    await archiveFieldDefinition(admin, { id: f.id });
    const h = await createFieldDefinition(admin, { ...person, label: "Call sign" });
    await taken(restoreFieldDefinition(admin, { id: f.id }), "label_taken");
    await archiveFieldDefinition(admin, { id: h.id });
    await restoreFieldDefinition(admin, { id: f.id });
  });

  it("creates only one of two concurrent fields with one label", async () => {
    const results = await Promise.allSettled(["Twin", "twin"].map((label) => createFieldDefinition(admin, { ...person, label })));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("refuses an option label that an active option of the field has", async () => {
    const make = (...labels: string[]) => ({ ...person, type: "select" as const, label: "Colour", options: { options: labels.map((label) => ({ label })) } });
    await taken(createFieldDefinition(admin, make("Red", " red ")), "option_label_taken");
    const f = await createFieldDefinition(admin, make("Red", "Blue"));
    const [red, blue] = f.options!.options!;
    const save = (...options: { value?: string; label: string; archived?: boolean }[]) => updateFieldDefinition(admin, { id: f.id, options: { options } });
    await taken(save(red!, { ...blue!, label: "RED" }), "option_label_taken");
    await taken(save(red!, blue!, { label: "blue" }), "option_label_taken");
    await save({ ...red!, archived: true }, blue!, { label: "Red" }); // an archived option frees its label
    const [, , second] = (await listFieldDefinitions(admin, { objectType: "person" })).find((d) => d.id === f.id)!.options!.options!;
    await taken(save(red!, blue!, second!), "option_label_taken"); // restoring would make two
  });

  it("leaves existing duplicates editable while the label stays", async () => {
    const f = await createFieldDefinition(admin, { ...person, type: "select", label: "Old pair", options: { options: [{ label: "One" }, { label: "Two" }] } });
    const g = await createFieldDefinition(admin, { ...person, label: "Old pair 2" });
    const options = f.options!.options!.map((o) => ({ ...o, label: "Same" }));
    await withTenant(A, async (tx) => {
      await tx.update(fieldDefinitions).set({ label: "Old pair", options: null }).where(eq(fieldDefinitions.id, g.id));
      await tx.update(fieldDefinitions).set({ options: { options } }).where(eq(fieldDefinitions.id, f.id));
    });
    await updateFieldDefinition(admin, { id: g.id, label: "Old pair", required: true });
    await updateFieldDefinition(admin, { id: f.id, helpText: "still editable", options: { options: [...options, { label: "Three" }] } });
  });
});
