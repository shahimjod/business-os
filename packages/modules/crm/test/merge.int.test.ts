import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, type RequestContext, type Scope } from "@orbit/core";
import { archiveFieldDefinition, createFieldDefinition } from "@orbit/core/custom-fields";
import {
  archiveCompany,
  archivePerson,
  createCompany,
  createPerson,
  getCompany,
  getPerson,
  listCompanies,
  type Company,
} from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { archiveDeal, archiveNote, canMerge, createDeal, createNote, createTask, getDeal, mergeCompanies, mergePeople } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let viewer: RequestContext;
let outsider: RequestContext;
let oldField: string;

const rows = (sql: string, params: unknown[] = [], tenantId = owner.tenantId) => asTenant(env.owner, tenantId, async (c) => (await c.query(sql, params)).rows);
const co = (name: string, extra: object = {}, ctx = owner) => createCompany(ctx, { name, ...extra });
const pe = (firstName: string, extra: object = {}, ctx = owner) => createPerson(ctx, { firstName, ...extra });
const note = (subjectType: "company" | "person", subjectId: string, ctx = owner) => createNote(ctx, { subjectType, subjectId, text: "n" });
const task = (subjectType: "company" | "person", subjectId: string, ctx = owner) =>
  createTask(ctx, { subjectType, subjectId, title: "t", dueDate: "2027-01-01" });
const subjects = async (ids: string[]) => (await rows("select id, subject_id, owner_id from activities where id = any($1) order by id", [ids])).map((r) => [r.subject_id, r.owner_id]);

/** Everything a merge can write, to prove that a refused one wrote nothing. */
const snapshot = async (tenantId = owner.tenantId) =>
  JSON.stringify(
    await Promise.all(
      ["companies", "people", "deals", "activities", "record_merges", "audit_log", "outbox_events"].map((t) =>
        rows(`select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) as h from ${t} x`, [], tenantId),
      ),
    ),
  );
async function refused(p: Promise<unknown>, type: abstract new (...a: never[]) => Error, message?: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(type);
  if (message) expect((e as Error).message).toBe(message);
}

beforeAll(async () => {
  env = await startEnv(["mrg-owner", "mrg-m1", "mrg-viewer", "mrg-out"]);
  const t = await createOrganization({ userId: "mrg-owner", name: "Merge A" });
  const tb = await createOrganization({ userId: "mrg-out", name: "Merge B" });
  for (const u of ["mrg-m1", "mrg-viewer"]) await addMember(env.owner, t.tenantId, u);
  owner = mk("mrg-owner", t.tenantId, "owner");
  m1 = mk("mrg-m1", t.tenantId, "member");
  viewer = mk("mrg-viewer", t.tenantId, "viewer");
  outsider = mk("mrg-out", tb.tenantId, "owner");
  for (const label of ["Tier", "Region", "Old field", "Constructor"]) {
    const f = await createFieldDefinition(owner, { objectType: "company", label, type: "text" });
    if (label === "Old field") oldField = f.id;
  }
  for (const label of ["Big A", "Big B"]) await createFieldDefinition(owner, { objectType: "company", label, type: "long_text" });
});

afterAll(() => stopEnv(env));

describe("fields", () => {
  it("the kept record wins; its empty fields are filled, custom fields and archived definitions included", async () => {
    const kept = await co("Acme", { phone: "111", customFields: { tier: "gold" } });
    const merged = await co("Acme Inc", {
      domain: "acme.com",
      phone: "222",
      industry: "Retail",
      address: { city: "Oslo" },
      customFields: { tier: "silver", region: "north", old_field: "kept by archive", constructor: "own key" },
    });
    await archiveFieldDefinition(owner, { id: oldField });
    const r = await mergeCompanies(owner, { keptId: kept.id, mergedId: merged.id });
    expect(r.filled.sort()).toEqual(["address", "customFields.constructor", "customFields.old_field", "customFields.region", "domain", "industry"]);
    expect(await getCompany(owner, { id: kept.id })).toMatchObject({
      name: "Acme",
      domain: "acme.com",
      phone: "111",
      industry: "Retail",
      website: null,
      address: { city: "Oslo" },
      customFields: { tier: "gold", region: "north", old_field: "kept by archive", constructor: "own key" },
      ownerId: "mrg-owner",
      archivedAt: null,
    });
    // The other record keeps its own values and is archived.
    const after = await getCompany(owner, { id: merged.id });
    expect(after).toMatchObject({ name: "Acme Inc", domain: "acme.com", phone: "222", customFields: merged.customFields });
    expect(after.archivedAt).toBeInstanceOf(Date);
    expect((await listCompanies(owner, { archived: true })).items.map((c) => c.id)).toContain(merged.id);
  });

  it("people: fills last name, email, phone, job title and company", async () => {
    const c = await co("Employer");
    const kept = await pe("Ann", { phone: "1" });
    const merged = await pe("Anna", { lastName: "Lee", email: "ann@lee.com", phone: "2", jobTitle: "CTO", companyId: c.id }, m1);
    const r = await mergePeople(owner, { keptId: kept.id, mergedId: merged.id });
    expect(r.filled.sort()).toEqual(["companyId", "email", "jobTitle", "lastName"]);
    expect(await getPerson(owner, { id: kept.id })).toMatchObject({
      firstName: "Ann", lastName: "Lee", email: "ann@lee.com", phone: "1", jobTitle: "CTO", companyId: c.id, ownerId: "mrg-owner",
    });
  });

  it("refuses when the custom fields of both records together are over the size limit", async () => {
    const kept = await co("Big one", { customFields: { big_a: "a".repeat(9_000) } });
    const merged = await co("Big two", { customFields: { big_b: "b".repeat(9_000) } });
    const before = await snapshot();
    await refused(mergeCompanies(owner, { keptId: kept.id, mergedId: merged.id }), ConflictError, "custom_fields_too_long");
    expect(await snapshot()).toBe(before);
  });
});

describe("linked records", () => {
  it("company: moves people, deals, notes and tasks of every owner, archived ones included; owners stay", async () => {
    const kept = await co("K");
    const merged = await co("M", {}, m1);
    const mine = await pe("Mine", { companyId: merged.id }, m1);
    const gone = await pe("Gone", { companyId: merged.id });
    await archivePerson(owner, { id: gone.id });
    const elsewhere = await pe("Elsewhere", { companyId: (await co("Third")).id });
    const deal = await createDeal(m1, { name: "D", companyId: merged.id, amount: 500n });
    const oldDeal = await createDeal(owner, { name: "Old", companyId: merged.id });
    await archiveDeal(owner, { id: oldDeal.id });
    const n = await note("company", merged.id, m1);
    const oldNote = await note("company", merged.id);
    await archiveNote(owner, { id: oldNote.id });
    const t = await task("company", merged.id, m1);
    const onPerson = await note("person", mine.id);

    const r = await mergeCompanies(owner, { keptId: kept.id, mergedId: merged.id });
    expect(r).toEqual({ keptId: kept.id, mergedId: merged.id, filled: [], moved: { people: 2, deals: 2, activities: 3 } });

    expect(await getPerson(owner, { id: mine.id })).toMatchObject({ companyId: kept.id, ownerId: "mrg-m1" });
    expect(await getPerson(owner, { id: gone.id })).toMatchObject({ companyId: kept.id, archivedAt: expect.any(Date) });
    expect((await getPerson(owner, { id: elsewhere.id })).companyId).toBe(elsewhere.companyId);
    expect(await getDeal(owner, { id: deal.id })).toMatchObject({ companyId: kept.id, ownerId: "mrg-m1", amount: 500n, stageId: deal.stageId });
    expect((await getDeal(owner, { id: oldDeal.id })).companyId).toBe(kept.id);
    expect(await subjects([n.id, oldNote.id, t.id])).toEqual([[kept.id, "mrg-m1"], [kept.id, "mrg-owner"], [kept.id, "mrg-m1"]]);
    expect(await subjects([onPerson.id])).toEqual([[mine.id, "mrg-owner"]]);
    // The merged company still belongs to its owner.
    expect((await getCompany(owner, { id: merged.id })).ownerId).toBe("mrg-m1");
  });

  it("person: moves deals, notes and tasks", async () => {
    const kept = await pe("K");
    const merged = await pe("M");
    const deal = await createDeal(m1, { name: "D", personId: merged.id });
    const n = await note("person", merged.id);
    const t = await task("person", merged.id);
    const r = await mergePeople(owner, { keptId: kept.id, mergedId: merged.id });
    expect(r.moved).toEqual({ people: 0, deals: 1, activities: 2 });
    expect((await getDeal(owner, { id: deal.id })).personId).toBe(kept.id);
    expect(await subjects([n.id, t.id])).toEqual([[kept.id, "mrg-owner"], [kept.id, "mrg-owner"]]);
  });
});

describe("audit and events", () => {
  it("writes `merged` on both records, one row of ids per moved record, and one event with ids only", async () => {
    const kept = await co("Kept audit");
    const merged = await co("Merged audit", { phone: "5" });
    const p = await pe("P", { companyId: merged.id, email: "secret@p.com" });
    const d = await createDeal(owner, { name: "D", companyId: merged.id });
    const n = await note("company", merged.id);
    const t = await task("company", merged.id);
    const events = Number((await rows("select count(*) as n from outbox_events"))[0]!.n);
    await mergeCompanies(owner, { keptId: kept.id, mergedId: merged.id });

    const last = async (id: string) =>
      (await rows("select action, entity_type, actor_user_id, before, after from audit_log where entity_id = $1 order by created_at desc, id desc limit 1", [id]))[0]!;
    const k = await last(kept.id);
    expect(k).toMatchObject({ action: "company.merged", entity_type: "company", actor_user_id: "mrg-owner", before: { phone: null }, after: { phone: "5", mergedFrom: merged.id } });
    const m = await last(merged.id);
    expect(m).toMatchObject({ action: "company.merged", before: { archivedAt: null }, after: { archivedAt: expect.any(String), mergedInto: kept.id } });
    expect(await last(p.id)).toMatchObject({ action: "person.updated", entity_type: "person", before: { companyId: merged.id }, after: { companyId: kept.id } });
    expect(Object.keys((await last(p.id)).after)).toEqual(["companyId"]);
    expect(await last(d.id)).toMatchObject({ action: "deal.updated", entity_type: "deal", before: { companyId: merged.id }, after: { companyId: kept.id } });
    expect(await last(n.id)).toMatchObject({ action: "note.updated", entity_type: "note", before: { subjectId: merged.id }, after: { subjectId: kept.id } });
    expect(await last(t.id)).toMatchObject({ action: "task.updated", entity_type: "task", before: { subjectId: merged.id }, after: { subjectId: kept.id } });

    const added = await rows("select type, payload from outbox_events order by created_at desc, id desc limit 1");
    expect(added[0]).toEqual({ type: "directory.company.merged", payload: { tenantId: owner.tenantId, keptId: kept.id, mergedId: merged.id } });
    expect(Number((await rows("select count(*) as n from outbox_events"))[0]!.n)).toBe(events + 1);
  });
});

describe("who may merge", () => {
  const PERMISSIONS = {
    company: ["directory.company.update", "directory.company.archive", "directory.person.update", "crm.deal.update", "crm.note.update", "crm.task.update"],
    person: ["directory.person.update", "directory.person.archive", "crm.deal.update", "crm.note.update", "crm.task.update"],
  };
  const custom = (kind: "company" | "person", weak?: string, scope?: Scope): RequestContext => ({
    ...owner,
    grants: [
      { permission: `directory.${kind}.read`, scope: "all" },
      ...PERMISSIONS[kind].flatMap((permission) => (permission !== weak ? [{ permission, scope: "all" as const }] : scope ? [{ permission, scope }] : [])),
    ],
  });

  it.each(["company", "person"] as const)("%s: needs scope all on every permission the merge uses", async (kind) => {
    const make = () => (kind === "company" ? co("X") : pe("X"));
    const merge = kind === "company" ? mergeCompanies : mergePeople;
    const ids = { keptId: (await make()).id, mergedId: (await make()).id };
    const unknown = { keptId: randomUUID(), mergedId: randomUUID() };
    const before = await snapshot();
    for (const p of PERMISSIONS[kind]) {
      for (const scope of [undefined, "own", "team"] as const) {
        const ctx = custom(kind, p, scope);
        expect(canMerge(ctx, kind), `${p} ${scope}`).toBe(false);
        // The same answer for real and unknown ids: a refused caller learns nothing about the records.
        const messages = await Promise.all([ids, unknown].map((input) => merge(ctx, input).then(() => "merged", (e: unknown) => (e instanceof ForbiddenError ? e.message : String(e)))));
        expect(messages[0], `${p} ${scope}`).toMatch(/^Missing permission: /);
        expect(messages[1]).toBe(messages[0]);
      }
    }
    for (const ctx of [m1, viewer]) await refused(merge(ctx, ids), ForbiddenError);
    expect(await snapshot()).toBe(before);
    expect(canMerge(custom(kind), kind)).toBe(true);
    await merge(custom(kind), ids);
  });

  it("refuses a caller who is no longer an active member", async () => {
    const ids = { keptId: (await co("X")).id, mergedId: (await co("Y")).id };
    await refused(mergeCompanies({ ...owner, userId: "mrg-out" }, ids), ForbiddenError);
  });
});

describe("refusals change nothing", () => {
  it("another tenant's id, a missing id and an unreadable id give the same answer", async () => {
    const mine = await co("Mine");
    const theirs = await co("Theirs", {}, outsider);
    const unreadable = await co("Unreadable", {}, m1);
    const ownReads: RequestContext = {
      ...owner,
      grants: [
        { permission: "directory.company.read", scope: "own" },
        ...["directory.company.update", "directory.company.archive", "directory.person.update", "crm.deal.update", "crm.note.update", "crm.task.update"].map((permission) => ({ permission, scope: "all" as const })),
      ],
    };
    const before = await snapshot();
    for (const id of [theirs.id, randomUUID(), unreadable.id]) {
      await refused(mergeCompanies(ownReads, { keptId: mine.id, mergedId: id }), NotFoundError, "company");
      await refused(mergeCompanies(ownReads, { keptId: id, mergedId: mine.id }), NotFoundError, "company");
    }
    expect(await snapshot()).toBe(before);
    expect((await getCompany(outsider, { id: theirs.id })).archivedAt).toBeNull();
  });

  it("the same id twice, in any case", async () => {
    const c = await co("Same");
    for (const mergedId of [c.id, c.id.toUpperCase()]) await refused(mergeCompanies(owner, { keptId: c.id, mergedId }), ValidationError);
  });

  it("archived and already merged records", async () => {
    const [a, b, c, gone] = (await Promise.all(["A", "B", "C", "Gone"].map((n) => co(n)))) as [Company, Company, Company, Company];
    await archiveCompany(owner, { id: gone.id });
    await mergeCompanies(owner, { keptId: a.id, mergedId: b.id });
    const before = await snapshot();
    await refused(mergeCompanies(owner, { keptId: a.id, mergedId: gone.id }), ConflictError, "archived");
    await refused(mergeCompanies(owner, { keptId: gone.id, mergedId: a.id }), ConflictError, "archived");
    await refused(mergeCompanies(owner, { keptId: c.id, mergedId: b.id }), ConflictError, "merged");
    await refused(mergeCompanies(owner, { keptId: b.id, mergedId: c.id }), ConflictError, "merged");
    expect(await snapshot()).toBe(before);
  });

  it("a failure at the last step leaves nothing changed", async () => {
    const kept = await co("Kept");
    const merged = await co("Merged", { phone: "1" });
    await pe("P", { companyId: merged.id });
    await createDeal(owner, { name: "D", companyId: merged.id });
    await note("company", merged.id);
    const before = await snapshot();
    // The event is the last write of the mutation.
    await env.owner.query("alter table outbox_events add constraint tmp_no_merge check (type <> 'directory.company.merged') not valid");
    try {
      await expect(mergeCompanies(owner, { keptId: kept.id, mergedId: merged.id })).rejects.toMatchObject({ cause: { constraint: "tmp_no_merge" } });
    } finally {
      await env.owner.query("alter table outbox_events drop constraint tmp_no_merge");
    }
    expect(await snapshot()).toBe(before);
  });
});
