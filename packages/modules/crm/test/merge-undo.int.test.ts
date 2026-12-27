import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, type RequestContext } from "@orbit/core";
import { createFieldDefinition } from "@orbit/core/custom-fields";
import {
  archiveCompany,
  bulkRestoreCompanies,
  bulkRestorePeople,
  createCompany,
  createPerson,
  getCompany,
  getCompanyMerge,
  getPerson,
  getPersonMerge,
  restoreCompany,
  restorePerson,
  setCompanyOwner,
  setPersonOwner,
  updateCompany,
  updatePerson,
} from "@orbit/module-directory/service";
import { createOrganization } from "@orbit/module-org/service";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDeal, createNote, createTask, getDeal, mergeCompanies, mergePeople, undoMerge, updateDeal } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
let m1: RequestContext;
let outsider: RequestContext;

const rows = (sql: string, params: unknown[] = []) => asTenant(env.owner, owner.tenantId, async (c) => (await c.query(sql, params)).rows);
const co = (name: string, extra: object = {}, ctx = owner) => createCompany(ctx, { name, ...extra });
const pe = (firstName: string, extra: object = {}, ctx = owner) => createPerson(ctx, { firstName, ...extra });
const note = (subjectType: "company" | "person", subjectId: string, ctx = owner) => createNote(ctx, { subjectType, subjectId, text: "n" });
const subject = async (id: string) => (await rows("select subject_id from activities where id = $1", [id]))[0]!.subject_id as string;
const company = (id: string) => getCompany(owner, { id });
const person = (id: string) => getPerson(owner, { id });
const mergeCo = async (keptId: string, mergedId: string) => {
  await mergeCompanies(owner, { keptId, mergedId });
  return { kind: "company" as const, keptId, mergedId };
};
const snapshot = async () =>
  JSON.stringify(
    await Promise.all(
      ["companies", "people", "deals", "activities", "record_merges", "audit_log", "outbox_events"].map((t) =>
        rows(`select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) as h from ${t} x`),
      ),
    ),
  );
async function refused(p: Promise<unknown>, type: abstract new (...a: never[]) => Error, message: string) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(type);
  expect((e as Error).message).toBe(message);
}

beforeAll(async () => {
  env = await startEnv(["mru-owner", "mru-m1", "mru-out"]);
  const t = await createOrganization({ userId: "mru-owner", name: "Undo A" });
  const tb = await createOrganization({ userId: "mru-out", name: "Undo B" });
  await addMember(env.owner, t.tenantId, "mru-m1");
  owner = mk("mru-owner", t.tenantId, "owner");
  m1 = mk("mru-m1", t.tenantId, "member");
  outsider = mk("mru-out", tb.tenantId, "owner");
  for (const label of ["Tier", "Region"]) await createFieldDefinition(owner, { objectType: "company", label, type: "text" });
  await createFieldDefinition(owner, { objectType: "company", label: "Active", type: "boolean" });
  await createFieldDefinition(owner, { objectType: "company", label: "Score", type: "number" });
  await createFieldDefinition(owner, { objectType: "company", label: "Budget", type: "money" });
  await createFieldDefinition(owner, { objectType: "company", label: "Tags", type: "multi_select", options: { options: [{ label: "One" }, { label: "Two" }] } });
});

afterAll(() => stopEnv(env));

describe("undoMerge", () => {
  it("restores the merged company, its links and the filled fields; links of the kept company stay", async () => {
    const kept = await co("Acme", { customFields: { tier: "gold" } });
    const merged = await co("Acme Inc", { domain: "acme.com", address: { city: "Oslo", line1: "1 St" }, customFields: { tier: "x", region: "north" } });
    const own = await pe("Own", { companyId: kept.id });
    const p = await pe("P", { companyId: merged.id }, m1);
    const d = await createDeal(owner, { name: "D", companyId: merged.id });
    const n = await note("company", merged.id);
    const t = await createTask(owner, { subjectType: "company", subjectId: merged.id, title: "t", dueDate: "2027-01-01" });
    const ref = await mergeCo(kept.id, merged.id);
    const later = await pe("Later", { companyId: kept.id });

    expect(await undoMerge(owner, ref)).toEqual({ keptId: kept.id, mergedId: merged.id, reverted: ["domain", "address", "customFields.region"], moved: { people: 1, deals: 1, activities: 2 } });

    expect(await company(kept.id)).toMatchObject({ domain: null, address: null, customFields: { tier: "gold" }, archivedAt: null });
    expect((await company(kept.id)).customFields).toEqual({ tier: "gold" });
    expect(await company(merged.id)).toMatchObject({ domain: "acme.com", customFields: { tier: "x", region: "north" }, archivedAt: null });
    expect(await person(p.id)).toMatchObject({ companyId: merged.id, ownerId: "mru-m1" });
    expect((await person(own.id)).companyId).toBe(kept.id);
    expect((await person(later.id)).companyId).toBe(kept.id);
    expect((await getDeal(owner, { id: d.id })).companyId).toBe(merged.id);
    expect(await subject(n.id)).toBe(merged.id);
    expect(await subject(t.id)).toBe(merged.id);

    const audit = async (id: string) => (await rows("select action, before, after from audit_log where entity_id = $1 order by created_at desc, id desc limit 1", [id]))[0]!;
    expect(await audit(kept.id)).toMatchObject({ action: "company.merge_undone", before: { domain: "acme.com", mergedFrom: merged.id }, after: { domain: null, mergedFrom: null } });
    expect(await audit(merged.id)).toMatchObject({ action: "company.merge_undone", before: { mergedInto: kept.id }, after: { archivedAt: null, mergedInto: null } });
    expect(await audit(p.id)).toEqual({ action: "person.updated", before: { companyId: kept.id }, after: { companyId: merged.id } });
    expect((await rows("select type, payload from outbox_events order by created_at desc, id desc limit 1"))[0]).toEqual({
      type: "directory.company.merge_undone",
      payload: { tenantId: owner.tenantId, keptId: kept.id, mergedId: merged.id },
    });
    // The pair can be merged again, and undone again.
    await mergeCo(kept.id, merged.id);
    await undoMerge(owner, ref);
    expect((await company(kept.id)).domain).toBeNull();
  });

  it("people: the same", async () => {
    const c = await co("Employer");
    const kept = await pe("Ann");
    const merged = await pe("Anna", { email: "a@undo.com", companyId: c.id });
    const d = await createDeal(owner, { name: "D", personId: merged.id });
    const n = await note("person", merged.id);
    await mergePeople(owner, { keptId: kept.id, mergedId: merged.id });
    await undoMerge(owner, { kind: "person", keptId: kept.id, mergedId: merged.id });
    expect(await person(kept.id)).toMatchObject({ email: null, companyId: null });
    expect(await person(merged.id)).toMatchObject({ email: "a@undo.com", companyId: c.id, archivedAt: null });
    expect((await getDeal(owner, { id: d.id })).personId).toBe(merged.id);
    expect(await subject(n.id)).toBe(merged.id);
  });

  it("leaves links that moved elsewhere and fields that were edited since", async () => {
    const third = await co("Third");
    const kept = await co("K");
    const merged = await co("M", { domain: "m.com", phone: "1", address: { city: "Oslo" }, customFields: { tier: "a", region: "b" } });
    const stays = await pe("Stays", { companyId: merged.id });
    const elsewhere = await pe("Elsewhere", { companyId: merged.id });
    const unlinked = await createDeal(owner, { name: "Unlinked", companyId: merged.id });
    const ref = await mergeCo(kept.id, merged.id);
    await updatePerson(owner, { id: elsewhere.id, companyId: third.id });
    await updateDeal(owner, { id: unlinked.id, companyId: null });
    await updateCompany(owner, { id: kept.id, phone: "2", address: { city: "Bergen" }, customFields: { tier: "edited" } });

    expect((await undoMerge(owner, ref)).reverted).toEqual(["domain", "customFields.region"]);
    expect(await company(kept.id)).toMatchObject({ domain: null, phone: "2", address: { city: "Bergen" } });
    expect((await company(kept.id)).customFields).toEqual({ tier: "edited" });
    expect((await person(stays.id)).companyId).toBe(merged.id);
    expect((await person(elsewhere.id)).companyId).toBe(third.id);
    expect((await getDeal(owner, { id: unlinked.id })).companyId).toBeNull();
  });

  it("is refused while the kept record has itself been merged; undoing in reverse order works", async () => {
    const [a, b, c] = [await co("A", { phone: "1" }), await co("B"), await co("C")];
    const p = await pe("P", { companyId: a.id });
    const first = await mergeCo(b.id, a.id);
    const second = await mergeCo(c.id, b.id);
    expect((await person(p.id)).companyId).toBe(c.id);
    const before = await snapshot();
    await refused(undoMerge(owner, first), ConflictError, "kept_record_merged");
    expect(await snapshot()).toBe(before);
    await undoMerge(owner, second);
    expect((await person(p.id)).companyId).toBe(b.id);
    await undoMerge(owner, first);
    expect((await person(p.id)).companyId).toBe(a.id);
    expect((await company(b.id)).phone).toBeNull();
  });

  it("a merge that was undone, or replaced by a newer merge of the same record, cannot be undone", async () => {
    const [k1, k2, m] = [await co("K1"), await co("K2"), await co("M")];
    const old = await mergeCo(k1.id, m.id);
    await undoMerge(owner, old);
    await refused(undoMerge(owner, old), ConflictError, "not_merged");
    await mergeCo(k2.id, m.id);
    const before = await snapshot();
    await refused(undoMerge(owner, old), ConflictError, "not_merged");
    // The kind belongs to the merge: company ids are unknown people.
    await refused(undoMerge(owner, { ...old, kind: "person" }), NotFoundError, "person");
    expect(await snapshot()).toBe(before);
  });

  it("asks for the same permissions, and answers the same for unknown, foreign and unreadable ids", async () => {
    const ref = await mergeCo((await co("K")).id, (await co("M", {}, m1)).id);
    await expect(undoMerge(m1, ref)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(undoMerge(m1, { ...ref, keptId: randomUUID() })).rejects.toBeInstanceOf(ForbiddenError);
    const noTasks = {
      ...owner,
      grants: ["directory.company.read", "directory.company.update", "directory.company.archive", "directory.person.update", "crm.deal.update", "crm.note.update"].map((permission) => ({ permission, scope: "all" as const })),
    };
    await refused(undoMerge(noTasks, ref), ForbiddenError, "Missing permission: crm.task.update with scope all");
    const ownReads: RequestContext = {
      ...noTasks,
      grants: [...noTasks.grants.slice(1), { permission: "crm.task.update", scope: "all" }, { permission: "directory.company.read", scope: "own" }],
    };
    await refused(undoMerge(ownReads, ref), NotFoundError, "company");
    await refused(undoMerge(outsider, ref), NotFoundError, "company");
    await refused(undoMerge(owner, { ...ref, mergedId: randomUUID() }), NotFoundError, "company");
  });

  it("changes nothing when it fails half way, here on a rule that a later record broke", async () => {
    const kept = await co("K");
    const merged = await co("M", { domain: "taken-place.com" });
    await pe("P", { companyId: merged.id });
    await createDeal(owner, { name: "D", companyId: merged.id });
    const ref = await mergeCo(kept.id, merged.id);
    await updateCompany(owner, { id: kept.id, domain: null });
    await co("Later", { domain: "taken-place.com" });
    const before = await snapshot();
    // No such rule exists today: companies and people have no unique columns.
    await env.owner.query("create unique index tmp_domain_uq on companies (tenant_id, domain) where archived_at is null and domain = 'taken-place.com'");
    try {
      await expect(undoMerge(owner, ref)).rejects.toMatchObject({ cause: { constraint: "tmp_domain_uq" } });
      expect(await snapshot()).toBe(before);
    } finally {
      await env.owner.query("drop index tmp_domain_uq");
    }
    await undoMerge(owner, ref);
    expect((await company(merged.id)).archivedAt).toBeNull();
  });
});

describe("undo after other changes to the kept record", () => {
  it("works while the kept record is archived, and leaves it archived", async () => {
    const [kept, merged] = [await co("K"), await co("M", { phone: "1" })];
    const p = await pe("P", { companyId: merged.id });
    const ref = await mergeCo(kept.id, merged.id);
    await archiveCompany(owner, { id: kept.id });
    await undoMerge(owner, ref);
    expect(await company(kept.id)).toMatchObject({ phone: null, archivedAt: expect.any(Date) });
    expect(await company(merged.id)).toMatchObject({ phone: "1", archivedAt: null });
    expect((await person(p.id)).companyId).toBe(merged.id);
  });

  it("keeps the new owners of the kept record and of a moved record", async () => {
    const [kept, merged] = [await co("K"), await co("M")];
    const p = await pe("P", { companyId: merged.id });
    const ref = await mergeCo(kept.id, merged.id);
    await setCompanyOwner(owner, { id: kept.id, ownerId: "mru-m1" });
    await setPersonOwner(owner, { id: p.id, ownerId: "mru-m1" });
    await undoMerge(owner, ref);
    expect((await company(kept.id)).ownerId).toBe("mru-m1");
    expect((await company(merged.id)).ownerId).toBe("mru-owner");
    expect(await person(p.id)).toMatchObject({ companyId: merged.id, ownerId: "mru-m1" });
  });
});

describe("custom fields that are not text", () => {
  const values = { active: false, score: 0, budget: { amount: "0", currency: "USD" }, tags: ["one", "two"] };
  const others = { active: true, score: 7, budget: { amount: "500", currency: "USD" }, tags: ["two"] };

  it("false, 0, money and several choices are values: not overwritten in the kept record", async () => {
    const [kept, merged] = [await co("K", { customFields: values }), await co("M", { customFields: others })];
    await mergeCo(kept.id, merged.id);
    expect((await company(kept.id)).customFields).toEqual(values);
  });

  it("they fill empty fields, and undo empties those again; one that was edited stays", async () => {
    const [kept, merged] = [await co("K"), await co("M", { customFields: values })];
    const ref = await mergeCo(kept.id, merged.id);
    expect((await company(kept.id)).customFields).toEqual(values);
    expect((await undoMerge(owner, ref)).reverted.sort()).toEqual(["customFields.active", "customFields.budget", "customFields.score", "customFields.tags"]);
    expect((await company(kept.id)).customFields).toEqual({});

    await mergeCo(kept.id, merged.id);
    await updateCompany(owner, { id: kept.id, customFields: { budget: { amount: "1", currency: "USD" }, tags: ["one"] } });
    await undoMerge(owner, ref);
    expect((await company(kept.id)).customFields).toEqual({ budget: { amount: "1", currency: "USD" }, tags: ["one"] });
  });
});

describe("a deal whose company and person are both merged", () => {
  it.each(["company", "person"] as const)("gets both back, %s undone first", async (first) => {
    const [ck, cm] = [await co("CK"), await co("CM")];
    const [pk, pm] = [await pe("PK"), await pe("PM", { companyId: cm.id })];
    const d = await createDeal(owner, { name: "Both", companyId: cm.id, personId: pm.id });
    const links = async () => {
      const deal = await getDeal(owner, { id: d.id });
      return [deal.companyId, deal.personId];
    };
    const companies = await mergeCo(ck.id, cm.id);
    await mergePeople(owner, { keptId: pk.id, mergedId: pm.id });
    const persons = { kind: "person" as const, keptId: pk.id, mergedId: pm.id };
    expect(await links()).toEqual([ck.id, pk.id]);
    await undoMerge(owner, first === "company" ? companies : persons);
    expect(await links()).toEqual(first === "company" ? [cm.id, pk.id] : [ck.id, pm.id]);
    await undoMerge(owner, first === "company" ? persons : companies);
    expect(await links()).toEqual([cm.id, pm.id]);
  });
});

describe("a person merge that filled the company, and a merge of that company", () => {
  /** P of company A merged into Q, who had no company; then A merged into B. Q is at B. */
  async function start() {
    const [a, b] = [await co("A"), await co("B")];
    const [p, q] = [await pe("P", { companyId: a.id }), await pe("Q")];
    await mergePeople(owner, { keptId: q.id, mergedId: p.id });
    const companies = await mergeCo(b.id, a.id);
    expect((await person(q.id)).companyId).toBe(b.id);
    return { a, b, p, q, companies, people: { kind: "person" as const, keptId: q.id, mergedId: p.id } };
  }
  const places = async (s: { p: { id: string }; q: { id: string } }) => [(await person(s.p.id)).companyId, (await person(s.q.id)).companyId];

  it("undone person first: Q ends without a company", async () => {
    const s = await start();
    expect((await undoMerge(owner, s.people)).reverted).toEqual(["companyId"]);
    expect(await places(s)).toEqual([s.b.id, null]);
    await undoMerge(owner, s.companies);
    expect(await places(s)).toEqual([s.a.id, null]);
  });

  it("undone company first: the same end", async () => {
    const s = await start();
    await undoMerge(owner, s.companies);
    expect(await places(s)).toEqual([s.a.id, s.a.id]);
    expect((await undoMerge(owner, s.people)).reverted).toEqual(["companyId"]);
    expect(await places(s)).toEqual([s.a.id, null]);
  });

  it.each([0, 1, 2])("a chain A into B into C: the person merge undone after %i of the company merges", async (before) => {
    const s = await start();
    const c = await co("C");
    const undos = [await mergeCo(c.id, s.b.id), s.companies].map((ref) => () => undoMerge(owner, ref));
    undos.splice(before, 0, async () => {
      const r = await undoMerge(owner, s.people);
      expect(r.reverted).toEqual(["companyId"]);
      return r;
    });
    for (const undo of undos) await undo();
    expect(await places(s)).toEqual([s.a.id, null]);
  });

  it("never reverts a company that a user set, not even the one the filled company went to", async () => {
    // Set to another company after the company merge.
    const s = await start();
    const other = await co("Other");
    await updatePerson(owner, { id: s.q.id, companyId: other.id });
    expect((await undoMerge(owner, s.people)).reverted).toEqual([]);
    expect((await person(s.q.id)).companyId).toBe(other.id);

    // Set to B before A was merged into B: the merge did not bring Q there.
    const [a, b] = [await co("A"), await co("B")];
    const [p, q] = [await pe("P", { companyId: a.id }), await pe("Q")];
    await mergePeople(owner, { keptId: q.id, mergedId: p.id });
    await updatePerson(owner, { id: q.id, companyId: b.id });
    await mergeCo(b.id, a.id);
    expect((await undoMerge(owner, { kind: "person", keptId: q.id, mergedId: p.id })).reverted).toEqual([]);
    expect((await person(q.id)).companyId).toBe(b.id);

    // Back in A after the undo of the company merge, then set to B: an undone merge explains nothing.
    const u = await start();
    await undoMerge(owner, u.companies);
    await updatePerson(owner, { id: u.q.id, companyId: u.b.id });
    expect((await undoMerge(owner, u.people)).reverted).toEqual([]);
    expect((await person(u.q.id)).companyId).toBe(u.b.id);

    // Moved to B with A, set to C by a user, and C then merged into B: the last way to B began at the user's choice.
    const t = await start();
    const c = await co("C");
    await updatePerson(owner, { id: t.q.id, companyId: c.id });
    await mergeCo(t.b.id, c.id);
    expect((await undoMerge(owner, t.people)).reverted).toEqual([]);
    expect((await person(t.q.id)).companyId).toBe(t.b.id);
  });

  it("is not misled by a company merge from before the person merge", async () => {
    const [x, a] = [await co("X"), await co("A")];
    const [p, q] = [await pe("P", { companyId: a.id }), await pe("Q", { companyId: x.id })];
    await mergeCo(a.id, x.id);
    await updatePerson(owner, { id: q.id, companyId: null });
    await mergePeople(owner, { keptId: q.id, mergedId: p.id });
    expect((await undoMerge(owner, { kind: "person", keptId: q.id, mergedId: p.id })).reverted).toEqual(["companyId"]);
    expect((await person(q.id)).companyId).toBeNull();
  });
});

describe("a record that a user moved away between two merges into the same record", () => {
  const orders = [["first merge", 0], ["second merge", 1]] as const;

  it.each(orders)("company: person, deal and filled person end where the user put them, %s undone first", async (_name, first) => {
    const [a, b, x] = [await co("A"), await co("B"), await co("X")];
    const [z, stays] = [await pe("Z", { companyId: a.id }), await pe("Stays", { companyId: a.id })];
    const [p, q] = [await pe("P", { companyId: a.id }), await pe("Q")];
    const d = await createDeal(owner, { name: "D", companyId: a.id });
    await mergePeople(owner, { keptId: q.id, mergedId: p.id });
    const refs = [await mergeCo(b.id, a.id)];
    for (const id of [z.id, q.id]) await updatePerson(owner, { id, companyId: x.id });
    await updateDeal(owner, { id: d.id, companyId: x.id });
    refs.push(await mergeCo(b.id, x.id));

    await undoMerge(owner, refs[first]!);
    const between = first === 0 ? b.id : x.id;
    expect((await person(z.id)).companyId).toBe(between);
    expect((await getDeal(owner, { id: d.id })).companyId).toBe(between);
    await undoMerge(owner, refs[1 - first]!);
    expect((await person(z.id)).companyId).toBe(x.id);
    expect((await getDeal(owner, { id: d.id })).companyId).toBe(x.id);
    expect((await person(stays.id)).companyId).toBe(a.id);
    expect((await undoMerge(owner, { kind: "person", keptId: q.id, mergedId: p.id })).reverted).toEqual([]);
    expect((await person(q.id)).companyId).toBe(x.id);
  });

  it("stays where the user put it when the later merge that moved it was undone", async () => {
    const [a, b, x] = [await co("A"), await co("B"), await co("X")];
    const z = await pe("Z", { companyId: a.id });
    const first = await mergeCo(b.id, a.id);
    await updatePerson(owner, { id: z.id, companyId: x.id });
    await undoMerge(owner, await mergeCo(b.id, x.id));
    await updatePerson(owner, { id: z.id, companyId: b.id });
    await undoMerge(owner, first);
    expect((await person(z.id)).companyId).toBe(b.id);
  });

  it.each(orders)("person: the same for a deal, %s undone first", async (_name, first) => {
    const [a, b, x] = [await pe("A"), await pe("B"), await pe("X")];
    const d = await createDeal(owner, { name: "D", personId: a.id });
    await mergePeople(owner, { keptId: b.id, mergedId: a.id });
    await updateDeal(owner, { id: d.id, personId: x.id });
    await mergePeople(owner, { keptId: b.id, mergedId: x.id });
    const refs = [a.id, x.id].map((mergedId) => ({ kind: "person" as const, keptId: b.id, mergedId }));
    await undoMerge(owner, refs[first]!);
    await undoMerge(owner, refs[1 - first]!);
    expect((await getDeal(owner, { id: d.id })).personId).toBe(x.id);
  });
});

describe("restore of a merged record", () => {
  it("is refused one by one and skipped in bulk; other archived records are still restored", async () => {
    const [kept, merged, archived] = [await co("K"), await co("M"), await co("Archived")];
    await archiveCompany(owner, { id: archived.id });
    const ref = await mergeCo(kept.id, merged.id);
    await refused(restoreCompany(owner, { id: merged.id }), ConflictError, "merged");
    expect(await bulkRestoreCompanies(owner, { ids: [merged.id, archived.id] })).toEqual({ changed: [archived.id], skipped: 1 });
    expect((await company(merged.id)).archivedAt).toBeInstanceOf(Date);
    // After undo it is an ordinary record again.
    await undoMerge(owner, ref);
    await archiveCompany(owner, { id: merged.id });
    expect((await restoreCompany(owner, { id: merged.id })).archivedAt).toBeNull();
  });

  it("people: the same", async () => {
    const [kept, merged] = [await pe("K"), await pe("M")];
    await mergePeople(owner, { keptId: kept.id, mergedId: merged.id });
    await refused(restorePerson(owner, { id: merged.id }), ConflictError, "merged");
    expect(await bulkRestorePeople(owner, { ids: [merged.id] })).toEqual({ changed: [], skipped: 1 });
  });
});

describe("where a merged record went", () => {
  it("names the kept record only to a caller who may read it", async () => {
    const kept = await co("Kept name");
    const merged = await co("M", {}, m1);
    expect(await getCompanyMerge(owner, { id: merged.id })).toBeNull();
    const ref = await mergeCo(kept.id, merged.id);
    expect(await getCompanyMerge(owner, { id: merged.id })).toEqual({ mergedAt: expect.any(Date), kept: { id: kept.id, name: "Kept name" } });
    expect(await getCompanyMerge(owner, { id: kept.id })).toBeNull();
    const ownReads = { ...m1, grants: [{ permission: "directory.company.read", scope: "own" as const }] };
    expect(await getCompanyMerge(ownReads, { id: merged.id })).toEqual({ mergedAt: expect.any(Date), kept: null });
    await refused(getCompanyMerge(ownReads, { id: kept.id }), NotFoundError, "company");
    await refused(getCompanyMerge(outsider, { id: merged.id }), NotFoundError, "company");
    await undoMerge(owner, ref);
    expect(await getCompanyMerge(owner, { id: merged.id })).toBeNull();
  });

  it("people: full name", async () => {
    const [kept, merged] = [await pe("Ann", { lastName: "Lee" }), await pe("M")];
    await mergePeople(owner, { keptId: kept.id, mergedId: merged.id });
    expect((await getPersonMerge(owner, { id: merged.id }))?.kept).toEqual({ id: kept.id, name: "Ann Lee" });
  });
});
