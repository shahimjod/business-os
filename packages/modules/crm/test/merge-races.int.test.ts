import { sql } from "drizzle-orm";
import { ConflictError, ValidationError, withTenant, type RequestContext } from "@orbit/core";
import {
  assertReadable,
  bulkRestoreCompanies,
  createCompany,
  createPerson,
  getCompany,
  getPerson,
  importPeople,
  mergeRecords,
  restoreCompany,
  updateCompany,
  updatePerson,
  type Company,
} from "@orbit/module-directory/service";
import { createOrganization, removeMember } from "@orbit/module-org/service";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDeal, createNote, createTask, getDeal, mergeCompanies, mergePeople, undoMerge, updateDeal } from "../src/service";
import { addMember, asTenant, mk, startEnv, stopEnv, type Env } from "./helpers";

let env: Env;
let owner: RequestContext;
/** Merges like an Admin: removeMember locks every owner membership, so with an owner the two would only queue. */
let admin: RequestContext;
let kept: Company;
let merged: Company;

const rows = (query: string, params: unknown[] = []) => asTenant(env.owner, owner.tenantId, async (c) => (await c.query(query, params)).rows);
const waiting = async (n: number) =>
  expect.poll(async () => (await env.owner.query("select 1 from pg_stat_activity where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0")).rowCount, { timeout: 5_000 }).toBe(n);
type Outcome = { ok: unknown } | { error: Error & { cause?: { code?: string } } };
const settle = (p: Promise<unknown>): Promise<Outcome> =>
  p.then(
    (ok) => ({ ok }),
    (error: Error) => ({ error }),
  );

/**
 * Runs `first` up to its last write (every service writes its events last) and holds it there with all its locks, starts `second`
 * and waits until it is blocked, then lets both finish.
 */
async function race(first: () => Promise<unknown>, second: () => Promise<unknown>): Promise<[Outcome, Outcome]> {
  const gate = await env.owner.connect();
  try {
    await gate.query("begin");
    await gate.query("lock table outbox_events in exclusive mode");
    const a = settle(first());
    await waiting(1);
    const b = settle(second());
    await waiting(2);
    // Blocked by the first transaction, not by the gate: it has not got past the record locks.
    const byGate = await gate.query("select 1 from pg_stat_activity where pg_backend_pid() = any(pg_blocking_pids(pid))");
    expect(byGate.rowCount).toBe(1);
    await gate.query("commit");
    return [await a, await b];
  } finally {
    await gate.query("rollback");
    gate.release();
  }
}

/** Records of any kind that point to the merged company. */
const onMerged = async (id = merged.id) =>
  (
    await rows(
      "select 'person' as k from people where company_id = $1 union all select 'deal' from deals where $1 in (company_id, person_id) union all select kind from activities where subject_id = $1",
      [id],
    )
  ).map((r) => r.k);
const merge = (ctx = owner) => mergeCompanies(ctx, { keptId: kept.id, mergedId: merged.id });

beforeAll(async () => {
  env = await startEnv(["mrr-owner", "mrr-admin", "mrr-a", "mrr-b"]);
  const t = await createOrganization({ userId: "mrr-owner", name: "Races" });
  for (const u of ["mrr-admin", "mrr-a", "mrr-b"]) await addMember(env.owner, t.tenantId, u);
  owner = mk("mrr-owner", t.tenantId, "owner");
  admin = { ...owner, userId: "mrr-admin" };
});
afterAll(() => stopEnv(env));

beforeEach(async () => {
  kept = await createCompany(owner, { name: "Kept" });
  merged = await createCompany(owner, { name: "Merged", domain: `m${Date.now()}.com` });
});

const links: Array<[string, () => Promise<() => Promise<unknown>>]> = [
  ["new person", async () => () => createPerson(owner, { firstName: "P", companyId: merged.id })],
  [
    "existing person",
    async () => {
      const p = await createPerson(owner, { firstName: "P" });
      return () => updatePerson(owner, { id: p.id, companyId: merged.id });
    },
  ],
  ["new deal", async () => () => createDeal(owner, { name: "D", companyId: merged.id })],
  [
    "existing deal",
    async () => {
      const d = await createDeal(owner, { name: "D" });
      return () => updateDeal(owner, { id: d.id, companyId: merged.id });
    },
  ],
  ["new note", async () => () => createNote(owner, { subjectType: "company", subjectId: merged.id, text: "n" })],
  ["new task", async () => () => createTask(owner, { subjectType: "company", subjectId: merged.id, title: "t", dueDate: "2027-01-01" })],
];

describe("a record linked at the same moment", () => {
  it.each(links)("%s first: the merge waits and moves it", async (_name, prepare) => {
    const link = await prepare();
    const [a, b] = await race(link, merge);
    expect(a).toHaveProperty("ok");
    expect(b).toMatchObject({ ok: { moved: expect.anything() } });
    const { people, deals, activities } = (b as { ok: { moved: Record<string, number> } }).ok.moved;
    expect(people! + deals! + activities!).toBe(1);
    expect(await onMerged()).toEqual([]);
    expect(await onMerged(kept.id)).toHaveLength(1);
  });

  it.each(links)("%s second: refused, never on the merged record", async (_name, prepare) => {
    const link = await prepare();
    const [a, b] = await race(merge, link);
    expect(a).toHaveProperty("ok");
    expect((b as { error: Error }).error).toBeInstanceOf(ValidationError);
    expect(await onMerged()).toEqual([]);
  });

  it("the same for a person: a new deal and a new note", async () => {
    for (const link of [
      (id: string) => createDeal(owner, { name: "D", personId: id }),
      (id: string) => createNote(owner, { subjectType: "person", subjectId: id, text: "n" }),
    ]) {
      const [k, m] = [await createPerson(owner, { firstName: "K" }), await createPerson(owner, { firstName: "M" })];
      const [, b] = await race(() => mergePeople(owner, { keptId: k.id, mergedId: m.id }), () => link(m.id));
      expect((b as { error: Error }).error).toBeInstanceOf(ValidationError);
      expect(await onMerged(m.id)).toEqual([]);
    }
  });

  it("an import row that matched the merged company is created without a link and reported", async () => {
    const row = { row: 2, firstName: "Imported", companyDomain: merged.domain! };
    const [a, b] = await race(merge, () => importPeople(owner, { rows: [row] }));
    expect(a).toHaveProperty("ok");
    expect(b).toMatchObject({ ok: { created: 1, unlinkedRows: [2] } });
    expect(await onMerged()).toEqual([]);
  });

  it("without a race: a merged record cannot be linked, an ordinary archived one still can", async () => {
    await merge();
    await expect(createPerson(owner, { firstName: "P", companyId: merged.id })).rejects.toBeInstanceOf(ValidationError);
    await expect(createNote(owner, { subjectType: "company", subjectId: merged.id, text: "n" })).rejects.toMatchObject({ issues: [{ path: ["subjectId"], message: "unknown record" }] });
    const old = await createCompany(owner, { name: "Old" });
    await rows("update companies set archived_at = now() where id = $1", [old.id]);
    expect((await createPerson(owner, { firstName: "P", companyId: old.id })).companyId).toBe(old.id);
  });
});

describe("other writes at the same moment", () => {
  it("two merges of one pair in opposite directions: one wins, the other is refused", async () => {
    const p = await createPerson(owner, { firstName: "P", companyId: merged.id });
    const [a, b] = await race(merge, () => mergeCompanies(owner, { keptId: merged.id, mergedId: kept.id }));
    expect(a).toHaveProperty("ok");
    expect((b as { error: Error }).error).toMatchObject({ code: "conflict", message: "merged" });
    expect((await getPerson(owner, { id: p.id })).companyId).toBe(kept.id);
  });

  it("the kept record merged into a third at the same moment takes the moved links along", async () => {
    const third = await createCompany(owner, { name: "Third" });
    const d = await createDeal(owner, { name: "D", companyId: merged.id });
    const [a, b] = await race(merge, () => mergeCompanies(owner, { keptId: third.id, mergedId: kept.id }));
    expect([a, b]).toEqual([{ ok: expect.anything() }, { ok: expect.anything() }]);
    expect((await getDeal(owner, { id: d.id })).companyId).toBe(third.id);
  });

  it("restore, alone and in bulk, and an edit of the merged record wait and are refused", async () => {
    const [, b] = await race(merge, () => restoreCompany(owner, { id: merged.id }));
    expect((b as { error: Error }).error).toMatchObject({ code: "conflict", message: "merged" });
    const pair = { kind: "company" as const, keptId: kept.id, mergedId: merged.id };
    await undoMerge(owner, pair);
    expect((await race(merge, () => bulkRestoreCompanies(owner, { ids: [merged.id] })))[1]).toEqual({ ok: { changed: [], skipped: 1 } });
    await undoMerge(owner, pair);
    expect(((await race(merge, () => updateCompany(owner, { id: merged.id, phone: "1" })))[1] as { error: Error }).error).toBeInstanceOf(ConflictError);
    expect((await getCompany(owner, { id: merged.id })).archivedAt).toBeInstanceOf(Date);
  });

  it("two undos: one wins; a note on the record that comes back is accepted", async () => {
    const pair = { kind: "company" as const, keptId: kept.id, mergedId: merged.id };
    await merge();
    const [a, b] = await race(() => undoMerge(owner, pair), () => undoMerge(owner, pair));
    expect(a).toHaveProperty("ok");
    expect((b as { error: Error }).error).toMatchObject({ code: "conflict", message: "not_merged" });
    await merge();
    const [, note] = await race(() => undoMerge(owner, pair), () => createNote(owner, { subjectType: "company", subjectId: merged.id, text: "n" }));
    expect(note).toHaveProperty("ok");
    expect(await onMerged()).toEqual(["note"]);
  });

  it.each(["merge", "removeMember"] as const)("removeMember of an owner of the records, %s first: links on the kept record, owners reassigned", async (first) => {
    const gone = first === "merge" ? "mrr-a" : "mrr-b";
    const ctx = { ...owner, userId: gone };
    merged = await createCompany(ctx, { name: "Of the leaver" });
    const p = await createPerson(ctx, { firstName: "P", companyId: merged.id });
    const d = await createDeal(ctx, { name: "D", companyId: merged.id });
    await createNote(ctx, { subjectType: "company", subjectId: merged.id, text: "n" });
    const remove = () => removeMember(owner, { userId: gone, reassignToUserId: "mrr-owner" });
    const out = await (first === "merge" ? race(() => merge(admin), remove) : race(remove, () => merge(admin)));
    for (const o of out) expect(o).not.toHaveProperty("error");
    expect(await onMerged()).toEqual([]);
    expect(await getPerson(owner, { id: p.id })).toMatchObject({ companyId: kept.id, ownerId: "mrr-owner" });
    expect(await getDeal(owner, { id: d.id })).toMatchObject({ companyId: kept.id, ownerId: "mrr-owner" });
    expect((await getCompany(owner, { id: merged.id })).ownerId).toBe("mrr-owner");
  });
});

describe("a person merge that fills a company, and a merge of that company", () => {
  const people = async () => {
    const [p, q] = [await createPerson(owner, { firstName: "P", companyId: merged.id }), await createPerson(owner, { firstName: "Q" })];
    return { p, q, mergeThem: () => mergePeople(owner, { keptId: q.id, mergedId: p.id }) };
  };

  it.each(["person", "company"] as const)("%s merge first: both succeed, nobody stays on the merged company, and undo restores all", async (first) => {
    const { p, q, mergeThem } = await people();
    const out = await (first === "person" ? race(mergeThem, merge) : race(merge, mergeThem));
    for (const o of out) expect(o).toHaveProperty("ok");
    expect(await onMerged()).toEqual([]);
    expect((await getPerson(owner, { id: q.id })).companyId).toBe(kept.id);
    await undoMerge(owner, { kind: "person", keptId: q.id, mergedId: p.id });
    await undoMerge(owner, { kind: "company", keptId: kept.id, mergedId: merged.id });
    expect((await getPerson(owner, { id: q.id })).companyId).toBeNull();
    expect((await getPerson(owner, { id: p.id })).companyId).toBe(merged.id);
  });

  it("each holding what the other needs: one side is stopped, the other one is complete", async () => {
    const { p, q } = await people();
    let merging: Promise<Outcome> | undefined;
    const none = () => undefined;
    const personMerge = await settle(
      withTenant(owner.tenantId, async (tx) => {
        await tx.execute(sql`select 1 from people where id in (${p.id}, ${q.id}) order by id for update`); // the person merge's first lock
        merging = settle(merge());
        await waiting(1);
        // The rest of it: filling Q's company takes the foreign key lock on the company that the other merge holds.
        await mergeRecords(tx, owner, { audit: none, auditMany: none, emit: none }, "person", { keptId: q.id, mergedId: p.id }, async () => ({ deals: [], activities: [] }));
      }),
    );
    const companyMerge = await merging!;
    const failed = [personMerge, companyMerge].filter((o) => "error" in o);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ error: { cause: { code: "40P01" } } });
    const companyWon = "ok" in companyMerge;
    const at = companyWon ? kept.id : merged.id;
    expect(!!(await getCompany(owner, { id: merged.id })).archivedAt).toBe(companyWon);
    expect(await getPerson(owner, { id: p.id })).toMatchObject({ companyId: at, archivedAt: companyWon ? null : expect.any(Date) });
    expect((await getPerson(owner, { id: q.id })).companyId).toBe(companyWon ? null : at);
  });
});

describe("the accepted deadlock", () => {
  // updatePerson and updateDeal lock their row before the company, the merge the other way round. Postgres stops one of the two.
  it.each(["people", "deals"] as const)("a row of %s on the merged company that is linked to the kept one: one side is stopped, nothing is half done", async (table) => {
    const { id } = await (table === "people" ? createPerson(owner, { firstName: "P", companyId: merged.id }) : createDeal(owner, { name: "D", companyId: merged.id }));
    const t = sql.identifier(table);
    let merging: Promise<Outcome> | undefined;
    const update = await settle(
      withTenant(owner.tenantId, async (tx) => {
        await tx.execute(sql`select 1 from ${t} where id = ${id} ${sql.raw(table === "people" ? "for no key update" : "for update")}`); // the service's first lock
        merging = settle(merge());
        await waiting(1);
        await assertReadable(tx, owner, "company", kept.id); // its second
        await tx.execute(sql`update ${t} set company_id = ${kept.id} where id = ${id}`);
      }),
    );
    const outcomes = [update, await merging!];
    const failed = outcomes.filter((o) => "error" in o);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ error: { cause: { code: "40P01" } } });
    const mergeWon = "ok" in outcomes[1]!;
    expect(!!(await getCompany(owner, { id: merged.id })).archivedAt).toBe(mergeWon);
    expect(await onMerged()).toEqual([]);
    expect(await onMerged(kept.id)).toHaveLength(1);
  });
});
